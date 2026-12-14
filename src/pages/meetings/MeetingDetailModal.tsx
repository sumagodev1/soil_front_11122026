import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, Link2, Pencil, XCircle } from 'lucide-react';
import { meetingsApi, type MeetingDetail, type ReminderKind, type ReminderStatus } from '@/api/meetings.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { MeetingFormModal } from './MeetingFormModal';
import { MeetingParticipation } from './MeetingParticipation';
import {
  formatDuration,
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
  formatMeetingNumber,
  MEETING_APP_LABEL,
  MeetingStatusBadge,
  MeetingTypeBadge,
  ZoomModeBadge,
} from './meetingParts';

/** Props are binding (FE-1 opens this modal from the Meetings page, FE-2 from the farmer record). */
export interface MeetingDetailModalProps {
  /** The meeting to show; null = closed. The modal resets when the id changes. */
  meetingId: string | null;
  onClose(): void;
  /** Called after the meeting changed here (edited, cancelled) so the caller reloads its list. */
  onChanged?(): void;
}

const REMINDER_LABEL: Record<ReminderKind, string> = { DAY_OF: 'Day-of reminder', BEFORE_START: 'Before-start reminder' };
const REMINDER_STATUS: Record<ReminderStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Pending', tone: 'amber' },
  SENT: { label: 'Sent', tone: 'green' },
  SKIPPED: { label: 'Skipped', tone: 'gray' },
};
const REASON_MAX = 500;
const REASON_MIN = 3;

/** Why the cancel reason is not acceptable (DISTRIBUTOR: required 3–500; FARMER: optional ≤ 500), or null. */
function cancelReasonError(app: MeetingDetail['app'], reason: string): string | null {
  const r = reason.trim();
  if (app === 'DISTRIBUTOR' && (r.length < REASON_MIN || r.length > REASON_MAX))
    return `Enter the reason for cancelling (${REASON_MIN}–${REASON_MAX} characters).`;
  if (r.length > REASON_MAX) return `The reason can be at most ${REASON_MAX} characters.`;
  return null;
}

async function copyText(text: string, done: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(done);
  } catch {
    toast.error('Could not copy. Select the text and copy it.');
  }
}

/** A value with a copy button. */
function CopyValue({ value, label, children }: { value: string; label: string; children?: ReactNode }) {
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">
      <span className="font-mono break-all">{children ?? value}</span>
      <button
        type="button"
        className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
        aria-label={`Copy ${label}`}
        title={`Copy ${label}`}
        onClick={() => void copyText(value, `${label[0]!.toUpperCase()}${label.slice(1)} copied.`)}
      >
        <Copy className="size-3.5" />
      </button>
    </span>
  );
}

/**
 * Meeting details (Admin Panel §10.1, DA27–DA28): summary, Zoom ID / passcode / join link, audience, reminders,
 * Edit (opens MeetingFormModal), Cancel with reason, Copy Meeting Link (One-to-One), participation with CSV export.
 * GET /meetings/:id (meetings:view); Edit / Cancel need meetings:edit and a meeting that has not started.
 */
export function MeetingDetailModal({ meetingId, onClose, onChanged }: MeetingDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<MeetingDetail>(meetingId, meetingsApi.get);
  // A previous meeting's data is never shown for another id.
  const m = detail.data && detail.data.id === meetingId ? detail.data : null;
  const loadError = detail.error;

  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonErr, setReasonErr] = useState<string | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [cancelError, setCancelError] = useState<Failure | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState<Failure | null>(null);
  /** The share text when the clipboard refused it (shown for manual copying). */
  const [shareText, setShareText] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setCancelling(false);
    setReason('');
    setReasonErr(null);
    setCancelError(null);
    setLinkError(null);
    setShareText(null);
  }, [meetingId]);

  const canEdit = can('meetings:edit') && !!m?.canChange;
  const canCopyLink = !!m && m.type === 'ONE_TO_ONE' && m.status !== 'CANCELLED' && m.status !== 'COMPLETED';
  const busy = cancelBusy || linkBusy;
  const who = m?.app === 'DISTRIBUTOR' ? 'distributors' : 'farmers';

  const reload = () => {
    setCancelError(null);
    setLinkError(null);
    void detail.reload();
  };

  async function cancelMeeting(e: FormEvent) {
    e.preventDefault();
    if (!m) return;
    const err = cancelReasonError(m.app, reason);
    setReasonErr(err);
    setCancelError(null);
    if (err) return;
    setCancelBusy(true);
    try {
      const r = reason.trim();
      const next = await meetingsApi.cancel(m.id, { ...(r ? { reason: r } : {}), expectedUpdatedAt: m.updatedAt });
      detail.setData(next);
      setCancelling(false);
      setReason('');
      toast.success('Meeting cancelled.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.reason']) setReasonErr(f.fields['body.reason']);
      else setCancelError(f);
    } finally {
      setCancelBusy(false);
    }
  }

  async function copyLink() {
    if (!m) return;
    setLinkBusy(true);
    setLinkError(null);
    setShareText(null);
    try {
      const link = await meetingsApi.link(m.id);
      try {
        await navigator.clipboard.writeText(link.shareText);
        toast.success('Meeting link copied.');
      } catch {
        setShareText(link.shareText);
      }
    } catch (ex) {
      setLinkError(failure(ex));
    } finally {
      setLinkBusy(false);
    }
  }

  const refs = m?.audienceRefs;
  const refParts = refs
    ? [
        { label: 'Areas', names: refs.locations.map((l) => l.name) },
        { label: 'Roles', names: refs.tiers.map((t) => t.name) },
        { label: 'Crops', names: refs.crops.map((c) => c.name) },
      ].filter((p) => p.names.length > 0)
    : [];

  return (
    <>
      <Modal
        open={!!meetingId && !editing}
        onClose={onClose}
        busy={busy}
        size="xl"
        title={m ? m.title : 'Meeting'}
        description={m ? `${MEETING_APP_LABEL[m.app]} · ${formatIstDateTime(m.startAt)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Done
          </Button>
        }
      >
        {loadError && !m ? (
          <Alert tone="error">
            {loadError.message}
            <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
              Retry
            </Button>
          </Alert>
        ) : !m ? (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner /> Loading meeting…
          </p>
        ) : (
          <div className="space-y-4">
            {loadError && (
              <Alert tone="error">
                Could not refresh the meeting: {loadError.message}
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                  Retry
                </Button>
              </Alert>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <MeetingStatusBadge status={m.status} isToday={m.isToday} />
              <MeetingTypeBadge type={m.type} />
              <ZoomModeBadge mode={m.zoomMode} />
            </div>

            {(canEdit || canCopyLink) && !cancelling && (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Meeting actions">
                {canEdit && (
                  <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                    <Pencil className="size-4" /> Edit
                  </Button>
                )}
                {canCopyLink && (
                  <Button variant="secondary" loading={linkBusy} onClick={() => void copyLink()}>
                    <Link2 className="size-4" /> Copy Meeting Link
                  </Button>
                )}
                {canEdit && (
                  <Button
                    variant="danger"
                    disabled={busy}
                    onClick={() => {
                      setCancelling(true);
                      setReason('');
                      setReasonErr(null);
                      setCancelError(null);
                    }}
                  >
                    <XCircle className="size-4" /> Cancel meeting
                  </Button>
                )}
              </div>
            )}
            <FailureAlert error={linkError} onReload={reload} />
            {shareText !== null && (
              <div className="space-y-1">
                <TextArea label="Meeting link (copy this text)" rows={6} readOnly value={shareText} onFocus={(e) => e.target.select()} />
                <p className="text-xs text-slate-500">The browser did not allow copying. Select the text above and copy it.</p>
              </div>
            )}

            {cancelling && (
              <form className="space-y-2 rounded-xl border border-red-200 bg-red-50/40 p-4" onSubmit={cancelMeeting} noValidate>
                <TextArea
                  label={m.app === 'DISTRIBUTOR' ? 'Reason for cancelling' : 'Reason for cancelling (optional)'}
                  required={m.app === 'DISTRIBUTOR'}
                  rows={3}
                  maxLength={REASON_MAX}
                  value={reason}
                  data-autofocus
                  error={reasonErr ?? undefined}
                  hint={`${reason.trim().length}/${REASON_MAX} characters${m.app === 'DISTRIBUTOR' ? ` (at least ${REASON_MIN})` : ''}. The audience is notified and the Zoom meeting is deleted.`}
                  onChange={(e) => setReason(e.target.value)}
                />
                <FailureAlert error={cancelError} onReload={reload} />
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={cancelBusy}
                    onClick={() => {
                      setCancelling(false);
                      setCancelError(null);
                      setReasonErr(null);
                    }}
                  >
                    Keep meeting
                  </Button>
                  <Button type="submit" variant="danger" loading={cancelBusy}>
                    Confirm cancel
                  </Button>
                </div>
              </form>
            )}

            {m.status === 'CANCELLED' && (
              <Section title="Cancelled" className="border-red-200 bg-red-50/40">
                <Fields>
                  <Field label="Reason">{m.cancelReason}</Field>
                  <Field label="Cancelled by">{m.cancelledBy?.name ?? null}</Field>
                  <Field label="Cancelled at">{m.cancelledAt ? formatDateTime(m.cancelledAt) : null}</Field>
                </Fields>
              </Section>
            )}

            <Section title="Meeting">
              <Fields>
                <Field label="Date">{formatIstDate(m.startAt)}</Field>
                <Field label="Time">
                  {formatIstTime(m.startAt)} – {formatIstTime(m.endAt)} IST
                </Field>
                <Field label="Duration">{formatDuration(m.durationMinutes)}</Field>
                <Field label="Host / speaker">{m.hostName}</Field>
                <Field label="Agenda">{m.agenda ? <span className="whitespace-pre-line">{m.agenda}</span> : null}</Field>
                <Field label="Created">
                  {formatDateTime(m.createdAt)}
                  {m.createdBy ? ` · ${m.createdBy.name}` : ''}
                </Field>
                <Field label="Last updated by">{m.updatedBy?.name ?? null}</Field>
              </Fields>
            </Section>

            <Section title="Audience">
              <Fields>
                <Field label="Audience">{m.audienceLabel}</Field>
                {refParts.map((p) => (
                  <Field key={p.label} label={p.label}>
                    {p.names.join(', ')}
                  </Field>
                ))}
                <Field label="Target count">
                  {m.targetCount} {who}
                </Field>
                <Field label="Joins">
                  {m.joinedCount} joined · {m.joinCount} join {m.joinCount === 1 ? 'tap' : 'taps'}
                </Field>
              </Fields>
              {refs && refs.profiles.length > 0 && (
                <ul
                  className="mt-3 max-h-48 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100 text-sm"
                  aria-label="Selected people"
                >
                  {refs.profiles.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-baseline gap-x-2 px-3 py-1.5">
                      <span className="font-medium text-slate-900">{p.name}</span>
                      <span className="font-mono text-xs text-slate-500">{p.code}</span>
                      <span className="text-xs text-slate-500 tabular-nums">{p.mobile}</span>
                      {p.tier && <span className="text-xs text-slate-500">{p.tier}</span>}
                      {p.place && <span className="text-xs text-slate-500">{p.place}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Zoom">
              {m.status === 'CANCELLED' ? (
                <p className="text-sm text-slate-500">The Zoom meeting was deleted when this meeting was cancelled.</p>
              ) : (
                <>
                  {m.zoomMode !== 'ZOOM' && (
                    <div className="mb-3">
                      <Alert tone="warning">
                        Created while Zoom was not configured: these join details do not open a real Zoom meeting.
                      </Alert>
                    </div>
                  )}
                  <Fields>
                    <Field label="Meeting ID">
                      <CopyValue value={m.zoomMeetingId} label="meeting ID">
                        {formatMeetingNumber(m.zoomMeetingId)}
                      </CopyValue>
                    </Field>
                    <Field label="Passcode">
                      <CopyValue value={m.passcode} label="passcode" />
                    </Field>
                    <Field label="Join link">
                      <CopyValue value={m.joinUrl} label="join link" />
                    </Field>
                  </Fields>
                </>
              )}
            </Section>

            <Section title="Reminders">
              {m.reminders.length === 0 ? (
                <p className="text-sm text-slate-500">No reminders.</p>
              ) : (
                <ul className="divide-y divide-slate-100" aria-label="Reminders">
                  {m.reminders.map((r) => (
                    <li key={r.kind} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                      <span className="text-slate-800">{REMINDER_LABEL[r.kind] ?? r.kind}</span>
                      <span className="flex flex-wrap items-center gap-2 text-slate-600">
                        {r.status === 'SENT' && r.sentAt ? `Sent ${formatIstDateTime(r.sentAt)}` : formatIstDateTime(r.sendAt)}
                        <Badge tone={REMINDER_STATUS[r.status]?.tone ?? 'gray'}>{REMINDER_STATUS[r.status]?.label ?? r.status}</Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title="Participation">
              <MeetingParticipation
                key={m.id}
                meetingId={m.id}
                app={m.app}
                targetCount={m.targetCount}
                joinedCount={m.joinedCount}
                date={m.date}
              />
            </Section>
          </div>
        )}
      </Modal>

      {m && (
        <MeetingFormModal
          open={editing}
          app={m.app}
          meeting={m}
          onClose={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            detail.setData(saved);
            onChanged?.();
          }}
        />
      )}
    </>
  );
}
