import { useEffect, useState, type FormEvent } from 'react';
import { farmerManagementApi, type FarmerDetail } from '@/api/farmerManagement.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { failure, FailureAlert, type Failure } from './farmerParts';

const REASON_MIN = 5;
const REASON_MAX = 500;

/**
 * Reassign Officer / Distributor (Admin Panel §6.1). Lists only active officers and distributors
 * that cover the farmer's village; sends the record's updatedAt so a change made meanwhile answers 409.
 */
export function ReassignFarmerModal({
  farmer,
  onClose,
  onDone,
  onReload,
}: {
  farmer: FarmerDetail | null;
  onClose: () => void;
  onDone: (updated: FarmerDetail) => void;
  /** Reloads the farmer after a 409. */
  onReload: () => Promise<void> | void;
}) {
  const open = !!farmer;
  const options = useAsync(() => farmerManagementApi.assignmentOptions(farmer!.id), [farmer?.id], open);
  const [officerId, setOfficerId] = useState('');
  const [distributorId, setDistributorId] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ choice?: string; reason?: string }>({});
  const [error, setError] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setOfficerId('');
    setDistributorId('');
    setReason('');
    setErrors({});
    setError(null);
  }, [open, farmer?.id]);

  if (!farmer) return null;
  const opts = options.data;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!farmer) return;
    const fe: typeof errors = {};
    const newOfficer = officerId && officerId !== farmer.officerId ? officerId : undefined;
    const newDistributor = distributorId && distributorId !== farmer.distributorId ? distributorId : undefined;
    if (!newOfficer && !newDistributor) fe.choice = 'Choose a new officer or distributor';
    const r = reason.trim();
    if (r.length < REASON_MIN) fe.reason = `Reason: at least ${REASON_MIN} characters`;
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await farmerManagementApi.reassign(farmer.id, {
        ...(newOfficer ? { officerId: newOfficer } : {}),
        ...(newDistributor ? { distributorId: newDistributor } : {}),
        reason: r,
        expectedUpdatedAt: farmer.updatedAt,
      });
      toast.success(`${farmer.name}: reassigned`);
      onDone(updated);
      onClose();
    } catch (err) {
      setError(failure(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={`Reassign ${farmer.name}`}
      description="Access moves to the new Officer / Distributor at once and the change is kept in the history."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="reassign-form" loading={saving} disabled={!opts}>
            Reassign
          </Button>
        </>
      }
    >
      <form id="reassign-form" onSubmit={onSubmit} noValidate className="space-y-4">
        <FailureAlert
          error={error}
          onReload={async () => {
            setError(null);
            await onReload();
          }}
        />
        {options.error && <Alert tone="error">{options.error}</Alert>}
        {!opts && !options.error && <Spinner />}
        {opts && (
          <>
            <p className="text-sm text-slate-600">
              Village: <strong>{opts.village.path || opts.village.name}</strong>. Only active officers and distributors covering it are
              listed.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Select
                  searchable
                  label="Officer"
                  placeholder={farmer.officer ? `Keep ${farmer.officer.name}` : 'Keep without officer'}
                  value={officerId}
                  onChange={(e) => setOfficerId(e.target.value)}
                  options={opts.officers.map((o) => ({
                    value: o.id,
                    label: `${o.name} (${o.code})${o.anyDistrict ? ' · all districts' : ''}${o.id === farmer.officerId ? ' (current)' : ''}`,
                  }))}
                />
                {opts.officers.length === 0 && <p className="mt-1 text-xs text-amber-700">No active officer covers this village.</p>}
              </div>
              <div>
                <Select
                  searchable
                  label="Distributor"
                  placeholder={farmer.distributor ? `Keep ${farmer.distributor.businessName}` : 'Keep without distributor'}
                  value={distributorId}
                  onChange={(e) => setDistributorId(e.target.value)}
                  options={opts.distributors.map((d) => ({
                    value: d.id,
                    label: `${d.businessName} (${d.code}) · ${d.tier.name}${d.id === farmer.distributorId ? ' (current)' : ''}`,
                  }))}
                />
                {opts.distributors.length === 0 && (
                  <p className="mt-1 text-xs text-amber-700">No active distributor that can add farmers covers this village.</p>
                )}
              </div>
            </div>
            {errors.choice && <p className="text-sm text-red-600">{errors.choice}</p>}
            <TextArea
              label="Reason"
              required
              rows={3}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              error={errors.reason}
              hint={`${REASON_MIN}–${REASON_MAX} characters. Kept in the assignment history.`}
            />
          </>
        )}
      </form>
    </Modal>
  );
}
