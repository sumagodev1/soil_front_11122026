import { useEffect, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { farmerManagementApi, type BulkAssignInput } from '@/api/farmerManagement.api';
import { distributorsApi, officersApi } from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select, type Option } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';

export interface AssignTarget {
  id: string;
  name: string;
  code: string;
}

/** At most this many farmers per request (POST /farmers/assign-bulk). */
export const BULK_ASSIGN_MAX = 100;

/** One farmer and why the server refused it (details `body.farmerIds.<i>` of a 422). */
interface FarmerProblem {
  id: string;
  label: string;
  message: string;
}

/** Maps the 422 details of POST /farmers/assign-bulk to the farmers they are about. */
function farmerProblems(details: unknown, farmers: AssignTarget[]): FarmerProblem[] {
  if (!Array.isArray(details)) return [];
  const out: FarmerProblem[] = [];
  for (const d of details as { field?: string; path?: string; message?: string }[]) {
    const m = /^body\.farmerIds\.(\d+)$/.exec(d.field ?? d.path ?? '');
    if (!m) continue;
    const f = farmers[Number(m[1])];
    out.push({
      id: f?.id ?? m[1]!,
      label: f ? `${f.name} (${f.code})` : `Farmer ${Number(m[1]) + 1}`,
      message: d.message ?? 'Cannot assign',
    });
  }
  return out;
}

/**
 * Assigns an Officer and/or a Distributor to one or more farmers (Unassigned queue, §6.2).
 * One farmer: the choices come from GET /farmers/:id/assignment-options (only those covering the
 * village). Several farmers: every active officer and every distributor at a tier that may add
 * farmers; the server checks each farmer's village and the whole request is refused if one fails.
 * Those lists need officers:list / distributors:list: a list the user cannot read is never fetched
 * (its picker stays empty with a hint).
 */
export function BulkAssignModal({
  farmers,
  onClose,
  onDone,
}: {
  farmers: AssignTarget[] | null;
  onClose: () => void;
  /** Called after a successful assignment with the ids sent. */
  onDone: (farmerIds: string[]) => void;
}) {
  const open = !!farmers && farmers.length > 0;
  const single = open && farmers.length === 1 ? farmers[0]! : null;
  const several = open && !single;

  const { can } = useCan();
  const canListOfficers = can('officers:list');
  const canListDistributors = can('distributors:list');
  const options = useAsync(() => farmerManagementApi.assignmentOptions(single!.id), [single?.id], !!single);
  const officers = useAsync(() => officersApi.options(), [several, canListOfficers], several && canListOfficers);
  const distributors = useAsync(() => distributorsApi.options(), [several, canListDistributors], several && canListDistributors);
  /** Several farmers without the list permission: say why the picker is empty. */
  const officerHint = several && !canListOfficers ? 'Choosing an officer for several farmers needs officers:list.' : undefined;
  const distributorHint =
    several && !canListDistributors ? 'Choosing a distributor for several farmers needs distributors:list.' : undefined;

  const [officerId, setOfficerId] = useState('');
  const [distributorId, setDistributorId] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [problems, setProblems] = useState<FarmerProblem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!farmers) return;
    setOfficerId('');
    setDistributorId('');
    setReason('');
    setErrors({});
    setError(null);
    setProblems([]);
  }, [farmers]);

  let officerOptions: Option[];
  let distributorOptions: Option[];
  if (single) {
    officerOptions = (options.data?.officers ?? []).map((o) => ({
      value: o.id,
      label: `${o.name} (${o.code})${o.anyDistrict ? ' · any district' : o.districts.length ? ` · ${o.districts.join(', ')}` : ''}`,
    }));
    distributorOptions = (options.data?.distributors ?? []).map((d) => ({ value: d.id, label: `${d.businessName} (${d.tier.name})` }));
  } else {
    officerOptions = (officers.data ?? []).map((o) => ({
      value: o.id,
      label: `${o.name} (${o.code})${o.designation ? ` · ${o.designation}` : ''}`,
    }));
    distributorOptions = (distributors.data ?? [])
      .filter((d) => d.tier.canAddFarmers)
      .map((d) => ({ value: d.id, label: `${d.businessName} (${d.tier.name})` }));
  }
  const loading = single ? options.loading : officers.loading || distributors.loading;
  const loadError = single ? options.error : officers.error || distributors.error;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!farmers) return;
    const fe: Record<string, string> = {};
    if (!officerId && !distributorId) fe.choice = 'Choose an officer, a distributor or both';
    if (reason.trim().length < 5) fe.reason = 'Reason: at least 5 characters';
    if (farmers.length > BULK_ASSIGN_MAX) fe.choice = `Choose at most ${BULK_ASSIGN_MAX} farmers at a time`;
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    setProblems([]);
    const body: BulkAssignInput = {
      farmerIds: farmers.map((f) => f.id),
      ...(officerId ? { officerId } : {}),
      ...(distributorId ? { distributorId } : {}),
      reason: reason.trim(),
    };
    try {
      const res = await farmerManagementApi.bulkAssign(body);
      const done = single ? `${single.name} assigned` : `${res.updated} farmer${res.updated === 1 ? '' : 's'} assigned`;
      toast.success(res.skipped ? `${done}; ${res.skipped} already had this assignment` : done);
      onDone(body.farmerIds);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const list = apiErr.status === 422 ? farmerProblems(apiErr.details, farmers) : [];
      setProblems(list);
      setError(list.length ? 'Nothing was changed. Fix or deselect these farmers and try again:' : apiErr.message);
      const fields = apiErr.fieldErrors;
      if (fields['body.reason']) setErrors((x) => ({ ...x, reason: fields['body.reason']! }));
    } finally {
      setSaving(false);
    }
  }

  const count = farmers?.length ?? 0;
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={single ? `Assign ${single.name}` : `Assign ${count} farmers`}
      description={
        single
          ? 'Only active officers for the district and distributors covering the village are listed.'
          : 'Every farmer must be in the chosen officer’s districts and the distributor’s areas. If one is not, nothing is changed.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="bulk-assign-form" loading={saving} disabled={loading}>
            Assign
          </Button>
        </>
      }
    >
      <form id="bulk-assign-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && (
          <Alert tone="error">
            {error}
            {problems.length > 0 && (
              <ul className="mt-1 list-disc pl-5">
                {problems.map((p) => (
                  <li key={p.id}>
                    <strong>{p.label}</strong>: {p.message}
                  </li>
                ))}
              </ul>
            )}
          </Alert>
        )}
        {loadError && <Alert tone="error">{loadError}</Alert>}
        {single ? (
          options.data && (
            <p className="text-sm text-slate-600">
              {single.code} · Village: <span className="font-medium text-slate-800">{options.data.village.path}</span>
            </p>
          )
        ) : (
          <div>
            <p className="mb-1 text-sm font-medium text-slate-700">Farmers ({count})</p>
            <p className="max-h-24 overflow-y-auto rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {farmers?.map((f) => f.name).join(', ')}
            </p>
          </div>
        )}
        {loading ? (
          <div className="flex justify-center py-4">
            <Spinner className="size-5" />
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Select
                searchable
                label="Officer"
                placeholder={officerOptions.length || officerHint ? 'Keep current officer' : 'No officer available'}
                options={officerOptions}
                value={officerId}
                onChange={(e) => setOfficerId(e.target.value)}
              />
              {officerHint && <p className="mt-1 text-xs text-slate-500">{officerHint}</p>}
            </div>
            <div>
              <Select
                searchable
                label="Distributor"
                placeholder={distributorOptions.length || distributorHint ? 'Keep current distributor' : 'No distributor available'}
                options={distributorOptions}
                value={distributorId}
                onChange={(e) => setDistributorId(e.target.value)}
              />
              {distributorHint && <p className="mt-1 text-xs text-slate-500">{distributorHint}</p>}
            </div>
          </div>
        )}
        {errors.choice && <p className="text-xs text-red-600">{errors.choice}</p>}
        <TextArea
          label="Reason"
          required
          rows={3}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={errors.reason}
          hint="Saved in the farmer’s assignment history."
        />
      </form>
    </Modal>
  );
}
