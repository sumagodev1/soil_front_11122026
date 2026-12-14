import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL } from '@/api/locations.api';
import {
  distributorsApi,
  type AreaRef,
  type ChangeParentPreview,
  type Distributor,
  type DistributorAreas,
  type EligibleParent,
} from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDate } from '@/lib/format';
import { AreaListPicker } from './ProfileParts';

/** Today in India (YYYY-MM-DD): effective dates may not be later. */
export const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);

// ── Change Parent (Admin Panel §8.4) ────────────────────────────────────────
/**
 * Step 1 choose the new parent and see what moves; step 2 give every direct subordinate a replacement
 * parent, the effective date and the reason. Only the chosen Distributor moves.
 */
export function ChangeParentModal({
  distributor,
  onClose,
  onDone,
}: {
  distributor: Distributor | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const open = !!distributor;
  const parents = useAsync(() => distributorsApi.eligibleParents(distributor!.tierId, distributor!.id), [distributor?.id], open);
  const [newParentId, setNewParentId] = useState('');
  const [preview, setPreview] = useState<ChangeParentPreview | null>(null);
  const [subChoices, setSubChoices] = useState<Record<string, EligibleParent[]>>({});
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [effectiveFrom, setEffectiveFrom] = useState(todayIst());
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setNewParentId('');
    setPreview(null);
    setSubChoices({});
    setReplacements({});
    setEffectiveFrom(todayIst());
    setReason('');
    setError(null);
  }, [distributor]);

  async function next() {
    if (!newParentId) return setError('Choose the new parent');
    setBusy(true);
    setError(null);
    try {
      const p = await distributorsApi.previewChangeParent(distributor!.id, newParentId);
      const choices: Record<string, EligibleParent[]> = {};
      for (const s of p.subordinates) {
        // Not the moving Distributor: it is leaving them.
        choices[s.id] = (await distributorsApi.eligibleParents(s.tier.id, s.id)).filter((x) => x.id !== distributor!.id);
      }
      setSubChoices(choices);
      setPreview(p);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!preview) return next();
    const missing = preview.subordinates.filter((s) => !replacements[s.id]);
    if (missing.length) return setError(`Choose a new parent for ${missing.map((s) => s.businessName).join(', ')}`);
    if (reason.trim().length < 5) return setError('Reason: at least 5 characters');
    if (effectiveFrom > todayIst()) return setError('The effective date cannot be in the future');
    setBusy(true);
    setError(null);
    try {
      const r = await distributorsApi.changeParent(distributor!.id, {
        newParentId,
        effectiveFrom,
        reason: reason.trim(),
        replacements: preview.subordinates.map((s) => ({ subordinateId: s.id, newParentId: replacements[s.id]! })),
      });
      toast.success(`${distributor!.businessName} moved (${r.moved} change(s) recorded)`);
      onDone();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={distributor ? `Change parent: ${distributor.businessName}` : ''}
      footer={
        <>
          {preview && (
            <Button variant="secondary" onClick={() => setPreview(null)} disabled={busy}>
              Back
            </Button>
          )}
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="change-parent-form" loading={busy}>
            {preview ? 'Change parent' : 'Next'}
          </Button>
        </>
      }
    >
      <form id="change-parent-form" onSubmit={submit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!preview ? (
          <>
            <p className="text-sm text-slate-600">
              Now under <strong>{distributor?.parent?.businessName ?? 'SCT Main Company'}</strong>. Areas, farmers, orders, invoices and
              payments do not change.
            </p>
            <Select
              searchable
              label="New parent distributor"
              required
              placeholder={parents.loading ? 'Loading…' : parents.data?.length ? 'Choose the new parent' : 'No eligible parent'}
              options={(parents.data ?? [])
                .filter((p) => p.id !== distributor?.parentId)
                .map((p) => ({ value: p.id, label: `${p.businessName} (${p.code}) · ${p.path}` }))}
              value={newParentId}
              onChange={(e) => setNewParentId(e.target.value)}
            />
          </>
        ) : (
          <>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="text-slate-500">Current: {preview.currentPath}</p>
              <p className="mt-1 flex items-center gap-1 font-medium text-slate-900">
                <ArrowRight className="size-4" /> New: {preview.newPath}
              </p>
            </div>
            <Alert tone="warning">{preview.notice}</Alert>
            {preview.subordinates.length > 0 && (
              <fieldset className="space-y-3">
                <legend className="mb-1 text-sm font-medium text-slate-700">
                  New parent for each direct subordinate ({preview.subordinates.length})
                </legend>
                {preview.subordinates.map((s) => (
                  <Select
                    searchable
                    key={s.id}
                    label={`${s.businessName} (${s.code}, ${s.tier.name})`}
                    required
                    placeholder={subChoices[s.id]?.length ? 'Choose the replacement parent' : 'No eligible parent'}
                    options={(subChoices[s.id] ?? []).map((p) => ({ value: p.id, label: `${p.businessName} (${p.code})` }))}
                    value={replacements[s.id] ?? ''}
                    onChange={(e) => setReplacements((r) => ({ ...r, [s.id]: e.target.value }))}
                  />
                ))}
              </fieldset>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Effective from"
                required
                type="date"
                max={todayIst()}
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>
            <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </>
        )}
      </form>
    </Modal>
  );
}

// ── Area assignment (Admin Panel §8.5) ──────────────────────────────────────
export function AreasModal({
  distributor,
  canEdit,
  onClose,
  onChanged,
}: {
  distributor: Distributor | null;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const open = !!distributor;
  const [data, setData] = useState<DistributorAreas | null>(null);
  const [adding, setAdding] = useState<AreaRef[]>([]);
  const [assignedFrom, setAssignedFrom] = useState(todayIst());
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setData(null);
    setAdding([]);
    setRemoving(null);
    setError(null);
    setAssignedFrom(todayIst());
    if (distributor)
      distributorsApi
        .areas(distributor.id)
        .then(setData)
        .catch((e) => setError(toApiError(e).message));
  }, [distributor]);

  async function run(fn: () => Promise<DistributorAreas>, msg: string) {
    setBusy(true);
    setError(null);
    try {
      setData(await fn());
      toast.success(msg);
      onChanged();
      return true;
    } catch (err) {
      setError(toApiError(err).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const level = distributor?.tier.areaLevel;
  return (
    <Modal open={open} onClose={onClose} busy={busy} size="lg" title={distributor ? `Areas: ${distributor.businessName}` : ''}>
      <div className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}
        <section>
          <h3 className="mb-2 text-sm font-semibold text-slate-800">Assigned now</h3>
          {!data ? (
            <p className="text-sm text-slate-500">Loading…</p>
          ) : (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {data.areas.map((a) => (
                <li key={a.location.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <div className="flex-1">
                    <p className="font-medium text-slate-900">{a.location.name}</p>
                    <p className="text-xs text-slate-500">
                      {a.location.parentName ? `${a.location.parentName} · ` : ''}From {formatDate(a.assignedFrom)}
                      {a.assignedBy ? ` · by ${a.assignedBy}` : ''}
                    </p>
                  </div>
                  {canEdit && (
                    <Button
                      variant="secondary"
                      aria-label={`Remove ${a.location.name}`}
                      disabled={data.areas.length === 1}
                      title={data.areas.length === 1 ? 'Add the new area first' : undefined}
                      onClick={() => {
                        setReason('');
                        setRemoving({ id: a.location.id, name: a.location.name });
                      }}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {removing && (
          <form
            className="space-y-3 rounded-lg border border-red-200 bg-red-50/50 p-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (reason.trim().length < 3) return setError('Give a reason for removing the area');
              if (await run(() => distributorsApi.removeArea(distributor!.id, removing.id, reason.trim()), `${removing.name} removed`))
                setRemoving(null);
            }}
          >
            <p className="text-sm text-slate-700">
              Remove <strong>{removing.name}</strong>? Farmers and past records are not changed.
            </p>
            <TextArea label="Reason" required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRemoving(null)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="danger" loading={busy}>
                Remove area
              </Button>
            </div>
          </form>
        )}

        {canEdit && level && (
          <form
            className="space-y-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (!adding.length) return setError('Choose the areas to add');
              if (
                await run(
                  () =>
                    distributorsApi.addAreas(
                      distributor!.id,
                      adding.map((a) => a.id),
                      assignedFrom,
                    ),
                  'Areas assigned',
                )
              )
                setAdding([]);
            }}
          >
            <AreaListPicker
              label={`Add areas (${LEVEL_LABEL[level]})`}
              required
              level={level}
              value={adding}
              onChange={setAdding}
              hint="An area may be shared with other Distributors."
            />
            <div className="flex items-end gap-3">
              <TextField
                className="w-48"
                label="Assigned from"
                type="date"
                max={todayIst()}
                value={assignedFrom}
                onChange={(e) => setAssignedFrom(e.target.value)}
              />
              <Button type="submit" loading={busy} disabled={!adding.length}>
                Add areas
              </Button>
            </div>
          </form>
        )}

        {data && data.history.length > 0 && (
          <section>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">History</h3>
            <ul className="max-h-56 space-y-1.5 overflow-y-auto text-sm">
              {data.history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center gap-2">
                  <Badge tone={h.action === 'ADDED' ? 'green' : 'red'}>{h.action === 'ADDED' ? 'Added' : 'Removed'}</Badge>
                  <span className="font-medium text-slate-800">{h.location.name}</span>
                  <span className="text-slate-500">
                    {formatDate(h.effectiveDate)}
                    {h.changedBy ? ` · ${h.changedBy}` : ''}
                    {h.reason ? ` · ${h.reason}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Modal>
  );
}
