import { useEffect, useState, type FormEvent } from 'react';
import { criticalFarmersApi, type CriticalFarmerDetail, type PriorityFarmerOption } from '@/api/officerOps.api';
import type { FarmerPriority } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { lengthError, PriorityFarmerLookup, ticketLabel } from './criticalFarmerParts';
import { ADMIN_REMARKS_MAX, PRIORITY_LABEL, PRIORITY_REASON_MAX, PRIORITY_REASON_MIN } from './visitParts';

/**
 * Mark Priority / Change Priority: farmer lookup (farmer-options), priority, reason (10–500), Complaint / Query Reference (ticket-options), Admin Remarks.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface CriticalFarmerFormModalProps {
  open: boolean;
  /** null = Mark Priority (POST, farmer lookup); a record = Change Priority (PATCH). */
  current: CriticalFarmerDetail | null;
  /** Mark Priority from a farmer record: preselects the farmer (lookup hidden). */
  farmerId?: string | null;
  onClose(): void;
  onSaved(detail: CriticalFarmerDetail): void;
}

type Errors = Partial<Record<'farmerId' | 'priority' | 'reason' | 'ticketId' | 'adminRemarks', string>>;

/**
 * Mark Priority (critical_farmers:create): choose a farmer (unless preset), High Priority or Critical, a reason
 * (10–500), an optional Complaint / Query Reference (one of the farmer's tickets) and Admin Remarks (≤ 500, shown to
 * the Officer); the farmer's Officer is notified. Change Priority (critical_farmers:edit) also allows Normal (reason
 * optional), keeps the record's values as defaults and sends expectedUpdatedAt (a stale record → 409 with Reload).
 */
export function CriticalFarmerFormModal({ open, current, farmerId, onClose, onSaved }: CriticalFarmerFormModalProps) {
  const changing = !!current;
  const [farmer, setFarmer] = useState<PriorityFarmerOption | null>(null);
  const [priority, setPriority] = useState<FarmerPriority | ''>('');
  const [reason, setReason] = useState('');
  const [ticketId, setTicketId] = useState('');
  const [adminRemarks, setAdminRemarks] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  // A fresh form whenever it opens (or another record is given).
  useEffect(() => {
    if (!open) return;
    setFarmer(null);
    setPriority(current ? current.priority : '');
    setReason(current?.reason ?? '');
    setTicketId(current?.ticket?.id ?? '');
    setAdminRemarks(current?.adminRemarks ?? '');
    setErrors({});
    setServer(null);
  }, [open, current]);

  const targetId = current?.farmerId ?? farmerId ?? farmer?.id ?? null;
  const tickets = useAsync(() => criticalFarmersApi.ticketOptions({ farmerId: targetId! }), [targetId], open && !!targetId);
  const ticketOptions = [
    ...(tickets.data ?? []).map((t) => ({ value: t.id, label: ticketLabel(t) })),
    // The linked ticket stays selectable even when it is no longer among the latest 50.
    ...(current?.ticket && !tickets.data?.some((t) => t.id === current.ticket!.id)
      ? [{ value: current.ticket.id, label: ticketLabel(current.ticket) }]
      : []),
  ];

  const reasonRequired = priority !== 'NORMAL';
  const priorities: FarmerPriority[] = changing ? ['CRITICAL', 'HIGH', 'NORMAL'] : ['CRITICAL', 'HIGH'];

  function validate(): Errors {
    const e: Errors = {};
    if (!targetId) e.farmerId = 'Choose a farmer';
    if (!priority) e.priority = 'Choose High Priority or Critical';
    const r = lengthError('Reason', reason, reasonRequired ? PRIORITY_REASON_MIN : 0, PRIORITY_REASON_MAX);
    if (r) e.reason = r;
    const a = lengthError('Admin remarks', adminRemarks, 0, ADMIN_REMARKS_MAX);
    if (a) e.adminRemarks = a;
    return e;
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    setServer(null);
    if (Object.keys(found).length || !targetId || !priority) return;
    setSaving(true);
    try {
      const text = reason.trim();
      const remarks = adminRemarks.trim();
      let saved: CriticalFarmerDetail;
      if (current) {
        saved = await criticalFarmersApi.update(current.farmerId, {
          priority,
          reason: text || null,
          ticketId: ticketId || null,
          adminRemarks: remarks || null,
          expectedUpdatedAt: current.updatedAt,
        });
        toast.success(
          priority !== 'NORMAL' && priority !== current.priority && saved.officer
            ? 'Priority updated. The Officer is notified.'
            : 'Priority updated.',
        );
      } else {
        saved = await criticalFarmersApi.mark({
          farmerId: targetId,
          priority: priority as Exclude<FarmerPriority, 'NORMAL'>,
          reason: text,
          ticketId: ticketId || null,
          adminRemarks: remarks || null,
        });
        toast.success(
          saved.officer ? 'Priority marked. The Officer is notified.' : 'Priority marked. No Officer is assigned to this farmer.',
        );
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      const f = failure(err);
      const fieldErrors: Errors = {};
      for (const k of ['farmerId', 'priority', 'reason', 'ticketId', 'adminRemarks'] as const) {
        const m = f.fields[`body.${k}`];
        if (m) fieldErrors[k] = m;
      }
      setErrors(fieldErrors);
      setServer(Object.keys(fieldErrors).length ? null : f);
    } finally {
      setSaving(false);
    }
  }

  const statusHint =
    current && priority && priority !== current.priority
      ? priority === 'NORMAL'
        ? 'Changing to Normal marks the follow-up Resolved.'
        : current.priority === 'NORMAL' || current.followUpStatus === 'RESOLVED'
          ? 'The follow-up returns to Pending and the Officer is notified.'
          : 'The follow-up status stays the same; the Officer is notified.'
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={changing ? 'Change priority' : 'Mark priority'}
      description={
        current ? `${current.farmer.name} · ${current.farmer.code}` : 'Mark a farmer High Priority or Critical for Officer follow-up.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="critical-farmer-form" loading={saving}>
            {changing ? 'Save' : 'Mark priority'}
          </Button>
        </>
      }
    >
      <form id="critical-farmer-form" className="space-y-4" onSubmit={submit} noValidate>
        {!current && !farmerId && (
          <PriorityFarmerLookup
            search={(text) => criticalFarmersApi.farmerOptions({ search: text })}
            value={farmer}
            onChange={(f) => {
              setFarmer(f);
              setTicketId('');
            }}
            error={errors.farmerId}
          />
        )}
        <Select
          label="Priority"
          required
          placeholder={changing ? undefined : 'Choose a priority'}
          options={priorities.map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))}
          value={priority}
          error={errors.priority}
          onChange={(e) => setPriority(e.target.value as FarmerPriority)}
        />
        {statusHint && <Alert tone="info">{statusHint}</Alert>}
        <TextArea
          label={reasonRequired ? 'Reason' : 'Reason (optional)'}
          required={reasonRequired}
          rows={3}
          maxLength={PRIORITY_REASON_MAX}
          value={reason}
          error={errors.reason}
          hint={`${reasonRequired ? `${PRIORITY_REASON_MIN}–${PRIORITY_REASON_MAX}` : `Up to ${PRIORITY_REASON_MAX}`} characters (${reason.trim().length}). Shown to the Officer.`}
          onChange={(e) => setReason(e.target.value)}
        />
        <Select
          searchable
          label="Complaint / query reference (optional)"
          placeholder={!targetId ? 'Choose a farmer first' : tickets.loading ? 'Loading…' : 'None'}
          disabled={!targetId}
          options={ticketOptions}
          value={ticketId}
          error={errors.ticketId ?? (tickets.error ? `Could not load the farmer's tickets: ${tickets.error}` : undefined)}
          onChange={(e) => setTicketId(e.target.value)}
        />
        <TextArea
          label="Admin remarks (optional)"
          rows={2}
          maxLength={ADMIN_REMARKS_MAX}
          value={adminRemarks}
          error={errors.adminRemarks}
          hint={`${adminRemarks.length}/${ADMIN_REMARKS_MAX} characters. Shown to the Officer.`}
          onChange={(e) => setAdminRemarks(e.target.value)}
        />
        <FailureAlert error={server} onReload={onClose} />
      </form>
    </Modal>
  );
}
