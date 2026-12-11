import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { assignedVisitsApi, type AssignedVisit } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { OfficerVisitDetailModal } from './OfficerVisitDetailModal';
import { counter } from './officerVisitParts';
import { AssignedStatusBadge, CANCEL_REASON_MAX, EnquiryStatusBadge, NO_ASSIGNED_VISIT_ACCESS, OPEN_ASSIGNED_STATUSES } from './visitParts';

/**
 * Assigned visit (GET /assigned-visits/:id, officer_visits:view): target, due date, instructions, status, completing visit (opens OfficerVisitDetailModal), Cancel (officer_visits:edit, reason ≤ 300). A 403 closes with NO_ASSIGNED_VISIT_ACCESS.
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface AssignedVisitDetailModalProps {
  assignedVisitId: string | null;
  onClose(): void;
  onChanged?(): void;
}

/** One admin-assigned visit; resets whenever `assignedVisitId` changes. */
export function AssignedVisitDetailModal({ assignedVisitId, onClose, onChanged }: AssignedVisitDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<AssignedVisit>(assignedVisitId, assignedVisitsApi.get);
  const a = detail.data && detail.data.id === assignedVisitId ? detail.data : null;
  const loadError = detail.error;
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [visitId, setVisitId] = useState<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_ASSIGNED_VISIT_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setConfirming(false);
    setReason('');
    setVisitId(null);
  }, [assignedVisitId]);

  const reload = () => void detail.reload();
  const canCancel = can('officer_visits:edit') && !!a && OPEN_ASSIGNED_STATUSES.includes(a.status);
  const canViewVisit = can('officer_visits:view');

  async function cancelVisit() {
    if (!a) return;
    const text = reason.trim();
    if (text.length > CANCEL_REASON_MAX) throw new Error(`Reason can be at most ${CANCEL_REASON_MAX} characters.`);
    const next = await assignedVisitsApi.cancel(a.id, text ? { reason: text } : {});
    detail.setData(next);
    setReason('');
    toast.success('Assigned visit cancelled. The officer is notified.');
    onChanged?.();
  }

  const target = a?.farmer ? a.farmer.name : a?.enquiry ? a.enquiry.personName : '—';

  return (
    <>
      <Modal
        open={!!assignedVisitId && !confirming && !visitId}
        onClose={onClose}
        size="lg"
        title={a ? `Assigned visit: ${target}` : 'Assigned visit'}
        description={a ? `${a.officer.name} (${a.officer.code}) · due ${formatDay(a.dueDate)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        }
      >
        {loadError?.status === 403 ? null : loadError && !a ? (
          <Alert tone="error">
            {loadError.message}
            <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
              Retry
            </Button>
          </Alert>
        ) : !a ? (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner /> Loading assigned visit…
          </p>
        ) : (
          <div className="space-y-4">
            {loadError && (
              <Alert tone="error">
                Could not refresh the assigned visit: {loadError.message}
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                  Retry
                </Button>
              </Alert>
            )}
            <Section title="Assigned visit">
              <div className="mb-3">
                <AssignedStatusBadge status={a.status} />
              </div>
              <Fields>
                <Field label="Officer">
                  <span className="font-medium">{a.officer.name}</span>{' '}
                  <span className="font-mono text-xs text-slate-500">{a.officer.code}</span>
                  {a.officer.designation ? ` · ${a.officer.designation.name}` : ''}
                  {a.officer.status !== 'ACTIVE' ? ` · ${a.officer.status.toLowerCase()}` : ''}
                </Field>
                {a.farmer && (
                  <Field label="Farmer">
                    {can('farmers:view') ? (
                      <Link to={`/profiles/farmers/${a.farmer.id}`} className="text-brand-700 underline" onClick={onClose}>
                        {a.farmer.name}
                      </Link>
                    ) : (
                      a.farmer.name
                    )}{' '}
                    <span className="font-mono text-xs text-slate-500">{a.farmer.code}</span>
                    <span className="block text-xs text-slate-500">{a.farmer.villagePath}</span>
                  </Field>
                )}
                {a.enquiry && (
                  <Field label="Farmer enquiry">
                    {a.enquiry.personName} <EnquiryStatusBadge status={a.enquiry.status} />
                    <span className="block text-xs text-slate-500">
                      {[a.enquiry.village, a.enquiry.areaPath].filter(Boolean).join(', ')}
                    </span>
                  </Field>
                )}
                <Field label="Due date">{formatDay(a.dueDate)}</Field>
                <Field label="Assigned">
                  {formatDateTime(a.assignedAt)}
                  {a.assignedBy ? ` · ${a.assignedBy.name}` : ''}
                </Field>
                {a.notCompletedAt && <Field label="Not completed since">{formatDateTime(a.notCompletedAt)}</Field>}
                {a.completedAt && <Field label="Completed">{formatDateTime(a.completedAt)}</Field>}
                {a.cancelledAt && (
                  <Field label="Cancelled">
                    {formatDateTime(a.cancelledAt)}
                    {a.cancelledBy ? ` · ${a.cancelledBy.name}` : ''}
                    {a.cancelReason ? ` · ${a.cancelReason}` : ''}
                  </Field>
                )}
              </Fields>
            </Section>

            <Section title="Instructions">
              <p className="text-sm whitespace-pre-line text-slate-800">{a.instructions}</p>
            </Section>

            <Section title="Visit">
              {a.completedVisitId ? (
                canViewVisit ? (
                  <Button variant="secondary" onClick={() => setVisitId(a.completedVisitId)}>
                    View completing visit
                  </Button>
                ) : (
                  <p className="text-sm text-slate-700">The officer recorded the visit.</p>
                )
              ) : (
                <p className="text-sm text-slate-500">
                  {a.status === 'CANCELLED' ? 'The assigned visit was cancelled.' : 'The officer has not recorded this visit yet.'}
                </p>
              )}
            </Section>

            {canCancel && (
              <div className="flex justify-end">
                <Button variant="danger" onClick={() => setConfirming(true)}>
                  Cancel assigned visit
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Cancel assigned visit?"
        confirmLabel="Cancel visit"
        message={
          <div className="space-y-3">
            <p>The officer is notified and can no longer complete this visit.</p>
            <TextArea
              label="Reason (optional)"
              rows={2}
              maxLength={CANCEL_REASON_MAX}
              value={reason}
              hint={counter(reason, CANCEL_REASON_MAX)}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        }
        onConfirm={cancelVisit}
      />
      <OfficerVisitDetailModal visitId={visitId} onClose={() => setVisitId(null)} onChanged={onChanged} />
    </>
  );
}
