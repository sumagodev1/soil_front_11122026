import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { criticalFarmersApi, type CriticalFarmerDetail, type PriorityEvent } from '@/api/officerOps.api';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { CriticalFarmerFormModal } from './CriticalFarmerFormModal';
import { EVENT_LABEL, lengthError, PriorityChip, TicketRefView } from './criticalFarmerParts';
import { DetailBody, useCloseOnForbidden } from './farmVisitParts';
import { OfficerVisitDetailModal } from './OfficerVisitDetailModal';
import {
  ADMIN_REMARKS_MAX,
  FOLLOW_UP_STATUS_LABEL,
  FOLLOW_UP_TYPE_LABEL,
  FollowUpStatusBadge,
  NO_CRITICAL_FARMER_ACCESS,
  NO_OFFICER,
  PRIORITY_LABEL,
  REQUIRED_REMARKS_MAX,
  REQUIRED_REMARKS_MIN,
} from './visitParts';

/**
 * Critical farmer (GET /critical-farmers/:farmerId, critical_farmers:view): priority, reason, linked ticket, Officer, follow-ups (VISIT rows open OfficerVisitDetailModal), View History; Change Priority (edit, opens CriticalFarmerFormModal), Mark Resolved / Return to Pending (approve). A 403 closes with NO_CRITICAL_FARMER_ACCESS.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface CriticalFarmerDetailModalProps {
  farmerId: string | null;
  onClose(): void;
  onChanged?(): void;
}

type Review = 'resolve' | 'return';

/** "High Priority → Critical · Pending → Resolved". */
function eventChange(e: PriorityEvent): string {
  const parts: string[] = [];
  if (e.fromPriority !== e.toPriority && (e.fromPriority || e.toPriority))
    parts.push(`${e.fromPriority ? PRIORITY_LABEL[e.fromPriority] : '—'} → ${e.toPriority ? PRIORITY_LABEL[e.toPriority] : '—'}`);
  if (e.fromStatus !== e.toStatus && (e.fromStatus || e.toStatus))
    parts.push(`${e.fromStatus ? FOLLOW_UP_STATUS_LABEL[e.fromStatus] : '—'} → ${e.toStatus ? FOLLOW_UP_STATUS_LABEL[e.toStatus] : '—'}`);
  return parts.join(' · ');
}

const BY_KIND: Record<'ADMIN' | 'OFFICER' | 'SYSTEM', string> = { ADMIN: 'Admin', OFFICER: 'Officer', SYSTEM: 'System' };

/**
 * One farmer's priority record (A13): farmer, priority, reason, Complaint / Query Reference (opens the ticket with
 * support_tickets:list + view), the responsible Officer (the farmer's current Officer), Admin Remarks, the follow-ups
 * (newest first; a visit follow-up opens the Officer visit with officer_visits:view) and View History (oldest first).
 * Change Priority (critical_farmers:edit); Mark Resolved (remarks optional ≤ 500) and Return to Pending (remarks 10–500)
 * with critical_farmers:approve.
 */
export function CriticalFarmerDetailModal({ farmerId, onClose, onChanged }: CriticalFarmerDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<CriticalFarmerDetail>(farmerId, criticalFarmersApi.get);
  const c = detail.data && detail.data.farmerId === farmerId ? detail.data : null;
  useCloseOnForbidden(detail.error, NO_CRITICAL_FARMER_ACCESS, onClose);

  const [editing, setEditing] = useState(false);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [review, setReview] = useState<Review | null>(null);
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setEditing(false);
    setVisitId(null);
    setShowHistory(false);
    setReview(null);
    setRemarks('');
    setRemarksError(null);
    setServer(null);
  }, [farmerId]);

  const canApprove = can('critical_farmers:approve');
  const marked = !!c && c.priority !== 'NORMAL';
  const canResolve = canApprove && marked && (c.followUpStatus === 'PENDING' || c.followUpStatus === 'FOLLOW_UP_DONE');
  const canReturn = canApprove && marked && (c.followUpStatus === 'FOLLOW_UP_DONE' || c.followUpStatus === 'RESOLVED');

  function startReview(kind: Review) {
    setReview(kind);
    setRemarks('');
    setRemarksError(null);
    setServer(null);
  }

  async function submitReview(e: FormEvent) {
    e.preventDefault();
    if (!c || !review) return;
    const err = lengthError(
      'Remarks',
      remarks,
      review === 'return' ? REQUIRED_REMARKS_MIN : 0,
      review === 'return' ? REQUIRED_REMARKS_MAX : ADMIN_REMARKS_MAX,
    );
    setRemarksError(err);
    setServer(null);
    if (err) return;
    setSaving(true);
    try {
      const text = remarks.trim();
      const next =
        review === 'resolve'
          ? await criticalFarmersApi.resolve(c.farmerId, { ...(text ? { remarks: text } : {}), expectedUpdatedAt: c.updatedAt })
          : await criticalFarmersApi.returnToPending(c.farmerId, { remarks: text, expectedUpdatedAt: c.updatedAt });
      detail.setData(next);
      toast.success(review === 'resolve' ? 'Follow-up marked resolved.' : 'Returned to pending. The Officer is notified.');
      setReview(null);
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.remarks']) setRemarksError(f.fields['body.remarks']);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Modal
        open={!!farmerId && !editing && !visitId}
        onClose={onClose}
        busy={saving}
        size="xl"
        title={c ? c.farmer.name : 'Critical farmer'}
        description={c ? `${c.farmer.code} · ${c.farmer.villagePath}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Done
          </Button>
        }
      >
        <DetailBody error={detail.error} ready={!!c} loadingLabel="Loading farmer…" onRetry={() => void detail.reload()}>
          {() =>
            c && (
              <>
                <Section title="Priority">
                  <div className="mb-3 flex flex-wrap items-center gap-2">
                    <PriorityChip priority={c.priority} />
                    <FollowUpStatusBadge status={c.followUpStatus} />
                  </div>
                  <Fields>
                    <Field label="Farmer">
                      <span>
                        {can('farmers:view') ? (
                          <Link to={`/profiles/farmers/${c.farmer.id}`} className="font-medium text-brand-700 underline">
                            {c.farmer.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{c.farmer.name}</span>
                        )}{' '}
                        <span className="font-mono text-xs text-slate-500">{c.farmer.code}</span>
                        <span className="block text-xs text-slate-500">
                          {c.farmer.mobile} · {c.farmer.villagePath}
                        </span>
                      </span>
                    </Field>
                    <Field label="Reason">{c.reason ? <span className="whitespace-pre-line">{c.reason}</span> : null}</Field>
                    <Field label="Complaint / query">{c.ticket ? <TicketRefView ticket={c.ticket} /> : null}</Field>
                    <Field label="Officer">
                      {c.officer ? (
                        <span>
                          {c.officer.name} <span className="font-mono text-xs text-slate-500">{c.officer.code}</span>
                          {c.officer.designation && <span className="block text-xs text-slate-500">{c.officer.designation.name}</span>}
                        </span>
                      ) : (
                        <span className="text-amber-700">{NO_OFFICER}</span>
                      )}
                    </Field>
                    <Field label="Admin remarks">
                      {c.adminRemarks ? <span className="whitespace-pre-line">{c.adminRemarks}</span> : null}
                    </Field>
                    <Field label="Marked">
                      {formatDateTime(c.markedAt)}
                      {c.markedBy ? ` by ${c.markedBy.name}` : ''}
                    </Field>
                    <Field label="Last activity">{formatDateTime(c.lastActivityAt)}</Field>
                  </Fields>
                </Section>

                {(can('critical_farmers:edit') || canResolve || canReturn) && !review && (
                  <div className="flex flex-wrap gap-2" aria-label="Priority actions">
                    {can('critical_farmers:edit') && (
                      <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
                        Change priority
                      </Button>
                    )}
                    {canResolve && (
                      <Button type="button" variant="secondary" onClick={() => startReview('resolve')}>
                        Mark resolved
                      </Button>
                    )}
                    {canReturn && (
                      <Button type="button" variant="secondary" onClick={() => startReview('return')}>
                        Return to pending
                      </Button>
                    )}
                  </div>
                )}

                {review && (
                  <Section title={review === 'resolve' ? 'Mark resolved' : 'Return to pending'}>
                    <form className="space-y-2" onSubmit={submitReview} noValidate>
                      <TextArea
                        label={review === 'resolve' ? 'Remarks (optional)' : 'Remarks'}
                        required={review !== 'resolve'}
                        rows={3}
                        maxLength={review === 'resolve' ? ADMIN_REMARKS_MAX : REQUIRED_REMARKS_MAX}
                        value={remarks}
                        data-autofocus
                        error={remarksError ?? undefined}
                        hint={
                          review === 'resolve'
                            ? `Up to ${ADMIN_REMARKS_MAX} characters. Added to the latest follow-up.`
                            : `${REQUIRED_REMARKS_MIN}–${REQUIRED_REMARKS_MAX} characters. The Officer is notified to follow up again.`
                        }
                        onChange={(e) => setRemarks(e.target.value)}
                      />
                      <FailureAlert
                        error={server}
                        onReload={() => {
                          setReview(null);
                          void detail.reload();
                        }}
                      />
                      <div className="flex justify-end gap-2">
                        <Button type="button" variant="ghost" disabled={saving} onClick={() => setReview(null)}>
                          Cancel
                        </Button>
                        <Button type="submit" loading={saving}>
                          {review === 'resolve' ? 'Mark resolved' : 'Return to pending'}
                        </Button>
                      </div>
                    </form>
                  </Section>
                )}

                <Section title="Follow-ups">
                  {c.followUps.length ? (
                    <ol className="space-y-3" aria-label="Follow-ups">
                      {c.followUps.map((u) => (
                        <li key={u.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                          <p className="flex flex-wrap items-center gap-2 text-slate-900">
                            <span className="font-medium">{FOLLOW_UP_TYPE_LABEL[u.type] ?? u.type}</span>
                            <span className="text-xs text-slate-500">
                              {formatDateTime(u.at)} · {u.officer.name} ({u.officer.code})
                            </span>
                          </p>
                          {u.details && <p className="whitespace-pre-line text-slate-700">{u.details}</p>}
                          {u.visitId &&
                            (can('officer_visits:view') ? (
                              <Button
                                type="button"
                                variant="ghost"
                                className="px-2 py-0.5 text-brand-700"
                                onClick={() => setVisitId(u.visitId)}
                              >
                                View visit
                              </Button>
                            ) : (
                              <p className="text-xs text-slate-500">Recorded as an Officer visit.</p>
                            ))}
                          {u.adminRemarks && <p className="mt-1 text-xs text-slate-600">Admin remarks: {u.adminRemarks}</p>}
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-sm text-slate-500">No follow-ups yet.</p>
                  )}
                </Section>

                <section aria-label="History" className="rounded-xl border border-slate-200 p-4">
                  <Button
                    type="button"
                    variant="ghost"
                    className="px-2 py-1"
                    aria-expanded={showHistory}
                    onClick={() => setShowHistory((s) => !s)}
                  >
                    {showHistory ? 'Hide history' : 'View history'} ({c.history.length})
                  </Button>
                  {showHistory && (
                    <ol className="mt-3 space-y-2" aria-label="Priority history">
                      {c.history.map((h) => (
                        <li key={h.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                          <p className="text-slate-900">
                            <span className="font-medium">{EVENT_LABEL[h.event] ?? h.event}</span>
                            {eventChange(h) && <span className="text-slate-600"> · {eventChange(h)}</span>}
                          </p>
                          {h.note && <p className="whitespace-pre-line text-slate-700">{h.note}</p>}
                          <p className="text-xs text-slate-500">
                            {formatDateTime(h.at)}
                            {h.by ? ` · ${h.by.name} (${BY_KIND[h.by.kind] ?? h.by.kind})` : ''}
                          </p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              </>
            )
          }
        </DetailBody>
      </Modal>
      <CriticalFarmerFormModal
        open={editing && !!c}
        current={c}
        // Also after a 409 (Reload): show the record as it is now.
        onClose={() => {
          setEditing(false);
          void detail.reload();
        }}
        onSaved={(next) => {
          detail.setData(next);
          onChanged?.();
        }}
      />
      <OfficerVisitDetailModal visitId={visitId} onClose={() => setVisitId(null)} />
    </>
  );
}
