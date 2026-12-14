import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { supportTicketsApi, type SupportTicketDetail, type TicketMessage, type TicketStatus } from '@/api/support.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { Field, Fields, ImageThumb, Section, useFileUrl } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, formatDay, type Failure } from '@/pages/profiles/farmer/farmerParts';
import {
  AUTHOR_LABEL,
  EVENT_LABEL,
  MESSAGE_MAX,
  MESSAGE_MIN,
  messageError,
  NEEDS_NOTE,
  NEXT_STATUSES,
  NO_TICKET_ACCESS,
  NOTE_MAX,
  NOTE_MIN,
  noteError,
  RepeatedBadge,
  REQUEST_TYPE_LABEL,
  ROUTE_LABEL,
  statusLabel,
  TICKET_STATUS_LABEL,
  TicketStatusBadge,
  useDetail,
} from './ticketParts';

type Target = Exclude<TicketStatus, 'OPEN'>;
const ACTION_LABEL: Record<Target, string> = { IN_PROGRESS: 'Mark in progress', RESOLVED: 'Resolve', CLOSED: 'Close ticket' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** " · Open → In progress" for status events; " · <name>" for an assignment or unassignment (never a raw id). */
function historyDetail(event: string, from: string | null, to: string | null) {
  if (event === 'STATUS_CHANGED' || event === 'REOPENED' || event === 'AUTO_CLOSED')
    return from || to ? ` · ${statusLabel(from)} → ${statusLabel(to)}` : '';
  if (event === 'ASSIGNED' && to && !UUID_RE.test(to)) return ` · ${to}`;
  if (event === 'UNASSIGNED' && from && !UUID_RE.test(from)) return ` · ${from} removed`;
  return '';
}

/** The farmer's voice note, played through a short-lived file URL. */
function VoiceNote({ fileKey }: { fileKey: string }) {
  const { url, failed } = useFileUrl(fileKey);
  if (failed) return <span className="text-sm text-red-600">Cannot load the voice note.</span>;
  if (!url) return <span className="text-sm text-slate-500">Loading voice note…</span>;
  return <audio controls src={url} aria-label="Voice note" className="w-full max-w-sm" />;
}

function Thread({ messages }: { messages: TicketMessage[] }) {
  if (!messages.length) return <p className="text-sm text-slate-500">No messages yet.</p>;
  return (
    <ol className="space-y-3" aria-label="Messages">
      {messages.map((m) => {
        const team = m.authorKind === 'ADMIN' || m.authorKind === 'OFFICER';
        return (
          <li
            key={m.id}
            className={cn(
              'rounded-lg border px-3 py-2',
              m.internal
                ? 'border-amber-300 bg-amber-50'
                : m.authorKind === 'FARMER'
                  ? 'border-slate-200 bg-white'
                  : m.authorKind === 'SYSTEM'
                    ? 'border-slate-200 bg-slate-50'
                    : 'border-brand-100 bg-brand-50',
            )}
          >
            {m.internal && <p className="mb-1 text-xs font-semibold text-amber-800">Internal note – not shown to the farmer</p>}
            <p className="text-sm whitespace-pre-line text-slate-800">{m.body}</p>
            {m.photoKeys.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {m.photoKeys.map((k, i) => (
                  <ImageThumb key={k} fileKey={k} alt={`Message photo ${i + 1}`} className="size-20" />
                ))}
              </div>
            )}
            <p className="mt-1 text-xs text-slate-500">
              {AUTHOR_LABEL[m.authorKind] ?? m.authorKind}
              {team && m.author ? ` · ${m.author.name}` : ''} · {formatDateTime(m.createdAt)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One support ticket (Admin Panel §6.5): header, farmer, crop / plantation, the problem with photos and
 * voice note, earlier complaints of the same type (repeated), the thread with internal notes, Reply /
 * Internal note (support_tickets:create), Assign and status changes (support_tickets:edit) and the history.
 * Loads GET /support-tickets/:id (support_tickets:view); a 403 closes the dialog with a "no access" toast.
 * The Assign list is GET /support-tickets/assignees?ticketId= (only people who can open this ticket).
 * `hideFarmerLink` drops the farmer-record link (opened from that record).
 */
export function TicketDetailModal({
  ticketId,
  onClose,
  onChanged,
  hideFarmerLink = false,
}: {
  /** null = closed. */
  ticketId: string | null;
  onClose(): void;
  /** After a message, an assignment or a status change: the list reloads. */
  onChanged?(): void;
  hideFarmerLink?: boolean;
}) {
  const { can } = useCan();
  const open = !!ticketId;
  const detail = useDetail<SupportTicketDetail>(ticketId, supportTicketsApi.get);
  const canEdit = can('support_tickets:edit');
  // Who can be assigned depends on the ticket (who can open it): loaded per ticket, never reused for another.
  const assignees = useAsync(
    async () => ({ ticketId, rows: ticketId ? await supportTicketsApi.assignees(ticketId) : [] }),
    [ticketId],
    open && canEdit,
  );
  const assigneeRows = assignees.data && assignees.data.ticketId === ticketId ? assignees.data.rows : null;
  // A previous ticket's data is never shown for another id.
  const t = detail.data && detail.data.id === ticketId ? detail.data : null;
  const loadError = detail.error;

  // No access (403): no error dialog; the dialog closes with a toast.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_TICKET_ACCESS);
    onCloseRef.current();
  }, [loadError]);
  const closed = t?.status === 'CLOSED';
  const canMessage = can('support_tickets:create');

  const [mode, setMode] = useState<'reply' | 'internal'>('reply');
  const [body, setBody] = useState('');
  const [bodyError, setBodyError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<Failure | null>(null);
  const [sending, setSending] = useState(false);

  const [assignError, setAssignError] = useState<Failure | null>(null);
  /** The server's reason the chosen person cannot be assigned (422 body.assigneeId). */
  const [assigneeError, setAssigneeError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);

  /** The status change being prepared (one that needs a note), or null. */
  const [target, setTarget] = useState<Target | null>(null);
  const [note, setNote] = useState('');
  const [noteErr, setNoteErr] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<Failure | null>(null);
  const [statusBusy, setStatusBusy] = useState(false);

  useEffect(() => {
    setMode('reply');
    setBody('');
    setBodyError(null);
    setSendError(null);
    setAssignError(null);
    setAssigneeError(null);
    setTarget(null);
    setNote('');
    setNoteErr(null);
    setStatusError(null);
  }, [ticketId]);

  const reload = () => void detail.reload();
  const busy = sending || assigning || statusBusy;

  /** Why a message of the current mode cannot be sent (shown instead of the composer), or null. */
  const blocked = !t
    ? null
    : closed
      ? 'A closed ticket cannot receive new messages.'
      : mode === 'reply' && t.status === 'RESOLVED'
        ? 'Move the ticket back to In Progress to reply.'
        : null;

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!t || blocked) return;
    const err = messageError(body);
    setBodyError(err);
    setSendError(null);
    if (err) return;
    setSending(true);
    try {
      await supportTicketsApi.addMessage(t.id, { body: body.trim(), ...(mode === 'internal' ? { internal: true } : {}) });
      toast.success(mode === 'internal' ? 'Internal note added' : 'Reply sent');
      setBody('');
      await detail.reload();
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      setSendError(f);
      if (f.fields['body.body']) setBodyError(f.fields['body.body']);
    } finally {
      setSending(false);
    }
  }

  async function assign(assigneeId: string) {
    if (!t) return;
    setAssigning(true);
    setAssignError(null);
    setAssigneeError(null);
    try {
      const next = await supportTicketsApi.assign(t.id, { assigneeId: assigneeId || null, expectedUpdatedAt: t.updatedAt });
      detail.setData(next);
      toast.success(assigneeId ? 'Ticket assigned' : 'Ticket unassigned');
      void assignees.reload();
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      const why = f.fields['body.assigneeId'];
      if (why) {
        // e.g. "This person cannot open this ticket": shown at the field; the list is refreshed.
        setAssigneeError(why);
        void assignees.reload();
      } else setAssignError(f);
    } finally {
      setAssigning(false);
    }
  }

  async function changeStatus(status: Target, withNote?: string) {
    if (!t) return;
    setStatusBusy(true);
    setStatusError(null);
    try {
      const next = await supportTicketsApi.setStatus(t.id, {
        status,
        ...(withNote ? { note: withNote } : {}),
        expectedUpdatedAt: t.updatedAt,
      });
      detail.setData(next);
      toast.success(`Ticket ${TICKET_STATUS_LABEL[status].toLowerCase()}`);
      setTarget(null);
      setNote('');
      setNoteErr(null);
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      setStatusError(f);
      if (f.fields['body.note']) setNoteErr(f.fields['body.note']);
    } finally {
      setStatusBusy(false);
    }
  }

  function startStatus(status: Target) {
    setStatusError(null);
    if (NEEDS_NOTE(status)) {
      setTarget(status);
      setNote('');
      setNoteErr(null);
    } else void changeStatus(status);
  }

  function confirmStatus(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    const err = noteError(note);
    setNoteErr(err);
    if (!err) void changeStatus(target, note.trim());
  }

  const reloadAll = () => {
    setAssignError(null);
    setAssigneeError(null);
    setStatusError(null);
    setTarget(null);
    reload();
  };

  const assigneeOptions = [
    ...(assigneeRows ?? []).map((a) => ({ value: a.id, label: `${a.name} (${a.openTickets} open)` })),
    ...(t?.assignee && !assigneeRows?.some((a) => a.id === t.assignee!.id) ? [{ value: t.assignee.id, label: t.assignee.name }] : []),
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={t ? `${t.ticketNo} · ${t.subject}` : 'Ticket'}
      description={t ? `Raised ${formatDateTime(t.createdAt)} (${timeAgo(t.createdAt)})` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !t ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !t ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading ticket…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            // A reload that failed: the ticket below may be out of date.
            <Alert tone="error">
              Could not refresh the ticket: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}
          <Section title="Ticket">
            <div className="mb-3 flex flex-wrap gap-1">
              <TicketStatusBadge status={t.status} />
              {t.isRepeated && <RepeatedBadge count={t.repeatCount} />}
            </div>
            <Fields>
              <Field label="Ticket ID">
                <span className="font-mono">{t.ticketNo}</span>
              </Field>
              <Field label="Request">
                {REQUEST_TYPE_LABEL[t.requestType] ?? t.requestType} · {t.type.name}
              </Field>
              <Field label="Route">{ROUTE_LABEL[t.route] ?? t.route}</Field>
              {t.route === 'OFFICER' && <Field label="Officer">{t.officer ? `${t.officer.name} (${t.officer.code})` : 'No officer'}</Field>}
              <Field label="Assignee">{t.assignee ? t.assignee.name : 'Unassigned'}</Field>
              <Field label="Last update">{formatDateTime(t.lastMessageAt)}</Field>
              {t.resolvedAt && <Field label="Resolved">{formatDateTime(t.resolvedAt)}</Field>}
              {t.closedAt && <Field label="Closed">{formatDateTime(t.closedAt)}</Field>}
            </Fields>
          </Section>

          <Section title="Farmer">
            <Fields>
              <Field label="Farmer">
                <span className="font-medium">{t.farmer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{t.farmer.code}</span>
                {can('farmers:view') && !hideFarmerLink && (
                  <>
                    {' · '}
                    <Link to={`/profiles/farmers/${t.farmer.id}`} className="text-brand-700 underline" onClick={onClose}>
                      Open farmer record
                    </Link>
                  </>
                )}
              </Field>
              <Field label="Mobile">{t.farmer.mobile}</Field>
              <Field label="Village">{t.farmer.villagePath}</Field>
              <Field label="Crop">{t.crop?.name ?? null}</Field>
              <Field label="Plantation">
                {t.plantation ? `${t.plantation.farmName} · planted ${formatDay(t.plantation.plantationDate)}` : null}
              </Field>
            </Fields>
          </Section>

          <Section title="Problem">
            <p className="text-sm font-medium text-slate-900">{t.subject}</p>
            <p className="mt-1 text-sm whitespace-pre-line text-slate-700">{t.description}</p>
            {t.photoKeys.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {t.photoKeys.map((k, i) => (
                  <ImageThumb key={k} fileKey={k} alt={`Ticket photo ${i + 1}`} />
                ))}
              </div>
            )}
            {t.voiceKey && (
              <div className="mt-3">
                <VoiceNote fileKey={t.voiceKey} />
              </div>
            )}
          </Section>

          {t.earlierTickets.length > 0 && (
            <Section title={`Earlier ${t.type.name} complaints`}>
              <ul className="divide-y divide-slate-100" aria-label="Earlier tickets">
                {t.earlierTickets.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                    <span className="font-mono">{e.ticketNo}</span>
                    <span className="flex items-center gap-2">
                      <TicketStatusBadge status={e.status} />
                      <span className="text-slate-500">{formatDateTime(e.createdAt)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Conversation">
            <Thread messages={t.messages} />
            {canMessage && (
              <form className="mt-4 space-y-2" onSubmit={send} noValidate>
                <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Message type">
                  {(['reply', 'internal'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={mode === m}
                      onClick={() => {
                        setMode(m);
                        setBodyError(null);
                        setSendError(null);
                      }}
                      className={cn(
                        'rounded-lg px-3 py-1.5 text-sm',
                        mode === m ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
                      )}
                    >
                      {m === 'reply' ? 'Reply to farmer' : 'Internal note'}
                    </button>
                  ))}
                </div>
                {blocked ? (
                  <Alert tone="info">{blocked}</Alert>
                ) : (
                  <>
                    <TextArea
                      label={mode === 'reply' ? 'Reply' : 'Internal note'}
                      required
                      rows={3}
                      maxLength={MESSAGE_MAX}
                      value={body}
                      error={bodyError ?? undefined}
                      hint={`${body.trim().length}/${MESSAGE_MAX} characters (at least ${MESSAGE_MIN}). ${
                        mode === 'reply'
                          ? t.status === 'OPEN'
                            ? 'Sent to the farmer; the ticket moves to In progress.'
                            : 'Sent to the farmer.'
                          : 'Visible to the team only.'
                      }`}
                      onChange={(e) => setBody(e.target.value)}
                    />
                    <FailureAlert error={sendError} onReload={reload} />
                    <div className="flex justify-end">
                      <Button type="submit" loading={sending}>
                        {mode === 'reply' ? 'Send reply' : 'Add note'}
                      </Button>
                    </div>
                  </>
                )}
              </form>
            )}
          </Section>

          {canEdit && (
            <Section title="Assignment and status">
              <div className="space-y-3">
                <Select
                  searchable
                  label="Assigned to"
                  className="max-w-sm"
                  placeholder="Unassigned"
                  options={assigneeOptions}
                  value={t.assignee?.id ?? ''}
                  error={assigneeError ?? undefined}
                  disabled={closed || assigning}
                  onChange={(e) => void assign(e.target.value)}
                />
                {closed && <p className="text-xs text-slate-500">A closed ticket cannot be reassigned.</p>}
                <FailureAlert error={assignError} onReload={reloadAll} />

                {NEXT_STATUSES[t.status].length > 0 && target === null && (
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Change status">
                    {NEXT_STATUSES[t.status].map((s) => (
                      <Button
                        key={s}
                        type="button"
                        variant={s === 'CLOSED' ? 'secondary' : 'primary'}
                        loading={statusBusy}
                        onClick={() => startStatus(s)}
                      >
                        {ACTION_LABEL[s]}
                      </Button>
                    ))}
                  </div>
                )}
                {target && (
                  <form className="space-y-2" onSubmit={confirmStatus} noValidate>
                    <TextArea
                      label={target === 'RESOLVED' ? 'Resolution note' : 'Reason for closing'}
                      required
                      rows={3}
                      maxLength={NOTE_MAX}
                      value={note}
                      data-autofocus
                      error={noteErr ?? undefined}
                      hint={`${NOTE_MIN}–${NOTE_MAX} characters. Shown to the farmer as a team message.`}
                      onChange={(e) => setNote(e.target.value)}
                    />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={statusBusy}
                        onClick={() => {
                          setTarget(null);
                          setStatusError(null);
                        }}
                      >
                        Cancel
                      </Button>
                      <Button type="submit" loading={statusBusy}>
                        {target === 'RESOLVED' ? 'Confirm resolve' : 'Confirm close'}
                      </Button>
                    </div>
                  </form>
                )}
                <FailureAlert error={statusError} onReload={reloadAll} />
              </div>
            </Section>
          )}

          <Section title="History">
            {t.history.length === 0 ? (
              <p className="text-sm text-slate-500">No history yet.</p>
            ) : (
              <ol className="space-y-2" aria-label="History">
                {t.history.map((h) => (
                  <li key={h.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                    <p className="text-slate-800">
                      <span className="font-medium">{EVENT_LABEL[h.event] ?? h.event}</span>
                      {historyDetail(h.event, h.from, h.to)}
                    </p>
                    {h.note && <p className="text-slate-600">{h.note}</p>}
                    <p className="text-xs text-slate-500">
                      {formatDateTime(h.at)}
                      {h.by ? ` · ${h.by.name}` : ''}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Section>
        </div>
      )}
    </Modal>
  );
}
