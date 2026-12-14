import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Paperclip } from 'lucide-react';
import { filesApi, uploadFile } from '@/api/notifications.api';
import { distributorQueriesApi, type DistributorQueryDetail, type QueryMessage, type QueryStatus } from '@/api/support.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime, timeAgo } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { NO_QUERY_ACCESS, useDetail } from './ticketParts';

export const QUERY_STATUSES: QueryStatus[] = ['OPEN', 'REPLIED', 'CLOSED'];
export const QUERY_STATUS_LABEL: Record<QueryStatus, string> = { OPEN: 'Open', REPLIED: 'Replied', CLOSED: 'Closed' };
const QUERY_STATUS_TONE: Record<QueryStatus, BadgeTone> = { OPEN: 'red', REPLIED: 'blue', CLOSED: 'gray' };
export function QueryStatusBadge({ status }: { status: QueryStatus }) {
  return <Badge tone={QUERY_STATUS_TONE[status] ?? 'gray'}>{QUERY_STATUS_LABEL[status] ?? status}</Badge>;
}

export const REPLY_MIN = 10;
export const REPLY_MAX = 1000;
const CLOSE_REASON_MAX = 500;
/**
 * QUERY_ATTACHMENT: JPG / PNG / PDF. The size limit is a setting (uploads.photoMaxMb) checked by the
 * server when the upload starts; its message is shown at the attachment field.
 */
const ATTACHMENT_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];

/** Checks an attachment's type before it is uploaded; returns the message to show, or null. */
export function attachmentError(file: File): string | null {
  const okType = ATTACHMENT_TYPES.includes(file.type) || /\.(jpe?g|png|pdf)$/i.test(file.name);
  return okType ? null : 'Attachment: JPG, PNG or PDF only';
}

/** A file of the query or of a message: opens it in a new tab through a short-lived link. */
function AttachmentLink({ file }: { file: { key: string; fileName: string } }) {
  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 text-sm text-brand-700 underline-offset-2 hover:underline focus-visible:underline"
      aria-label={`Open attachment ${file.fileName}`}
      onClick={() => filesApi.open(file.key).catch(() => toast.error('Could not open the attachment'))}
    >
      <Paperclip className="size-3.5" aria-hidden /> {file.fileName}
    </button>
  );
}

/** The conversation, oldest first: the distributor's messages and the admins' replies. */
function QueryThread({ messages }: { messages: QueryMessage[] }) {
  if (!messages.length) return <p className="text-sm text-slate-500">No replies yet.</p>;
  return (
    <ol className="space-y-3" aria-label="Messages">
      {messages.map((m) => {
        const admin = m.senderKind === 'ADMIN';
        return (
          <li key={m.id} className={admin ? 'border-l-2 border-brand-300 pl-3' : 'border-l-2 border-slate-200 pl-3'}>
            <p className="text-xs font-medium text-slate-600">{admin ? `Admin${m.author ? ` · ${m.author.name}` : ''}` : 'Distributor'}</p>
            <p className="mt-0.5 text-sm whitespace-pre-line text-slate-800">{m.body}</p>
            {m.attachment && (
              <p className="mt-1">
                <AttachmentLink file={m.attachment} />
              </p>
            )}
            <p className="mt-0.5 text-xs text-slate-500" title={formatDateTime(m.createdAt)}>
              {formatDateTime(m.createdAt)} ({timeAgo(m.createdAt)})
            </p>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One distributor query (Admin Panel DA30): the distributor, the question and its attachment, the
 * thread, Reply (distributor_queries:create; 10–1000 characters, optional JPG / PNG / PDF within the
 * server's size limit; → Replied, the distributor is notified) and Close with an optional reason
 * (distributor_queries:edit). A closed query is read-only. Loads GET /distributor-queries/:id
 * (distributor_queries:view); a 403 closes the dialog with a "no access" toast.
 */
export function QueryDetailModal({
  queryId,
  onClose,
  onChanged,
}: {
  /** null = closed. */
  queryId: string | null;
  onClose: () => void;
  /** After a reply or close: the list reloads. */
  onChanged?: () => void;
}) {
  const { can } = useCan();
  const detail = useDetail<DistributorQueryDetail>(queryId, distributorQueriesApi.get);
  // A previous query's data is never shown for another id.
  const q = detail.data && detail.data.id === queryId ? detail.data : null;
  const loadError = detail.error;

  // No access (403): no error dialog; the dialog closes with a toast.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_QUERY_ACCESS);
    onCloseRef.current();
  }, [loadError]);
  const closed = q?.status === 'CLOSED';
  const canReply = can('distributor_queries:create') && !closed;
  const canClose = can('distributor_queries:edit') && !closed;

  const [body, setBody] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [replyError, setReplyError] = useState<{ body?: string; file?: string }>({});
  const [replyServer, setReplyServer] = useState<Failure | null>(null);
  const [replyBusy, setReplyBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  /** The close step: null = not started; otherwise the optional reason being typed. */
  const [closing, setClosing] = useState<string | null>(null);
  const [closeError, setCloseError] = useState<Failure | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);

  useEffect(() => {
    setBody('');
    setFile(null);
    setReplyError({});
    setReplyServer(null);
    setClosing(null);
    setCloseError(null);
  }, [queryId]);

  const reload = () => void detail.reload();
  const busy = replyBusy || closeBusy;

  function chooseFile(f: File | null) {
    setReplyServer(null);
    if (!f) return setFile(null);
    const err = attachmentError(f);
    setReplyError((e) => ({ ...e, file: err ?? undefined }));
    setFile(err ? null : f);
    if (err && fileInput.current) fileInput.current.value = '';
  }
  function removeFile() {
    setFile(null);
    setReplyError((e) => ({ ...e, file: undefined }));
    if (fileInput.current) fileInput.current.value = '';
  }

  async function sendReply(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    const bodyErr =
      text.length < REPLY_MIN
        ? `Reply: at least ${REPLY_MIN} characters`
        : text.length > REPLY_MAX
          ? `Reply: at most ${REPLY_MAX} characters`
          : undefined;
    setReplyError((x) => ({ ...x, body: bodyErr }));
    setReplyServer(null);
    if (bodyErr) return;
    setReplyBusy(true);
    try {
      let attachmentFileKey: string | undefined;
      if (file) {
        try {
          attachmentFileKey = await uploadFile('QUERY_ATTACHMENT', file);
        } catch (err) {
          // The server refused the file (e.g. over its size limit, 413 / 422): its message, at the field.
          setReplyError((x) => ({ ...x, file: failure(err).message }));
          return;
        }
      }
      await distributorQueriesApi.reply(queryId!, { body: text, ...(attachmentFileKey ? { attachmentFileKey } : {}) });
      toast.success('Reply sent to the distributor');
      setBody('');
      removeFile();
      await detail.reload();
      onChanged?.();
    } catch (err) {
      const f = failure(err);
      setReplyServer(f);
      setReplyError({ body: f.fields['body.body'], file: f.fields['body.attachmentFileKey'] });
    } finally {
      setReplyBusy(false);
    }
  }

  async function confirmClose(e: FormEvent) {
    e.preventDefault();
    if (closing === null) return;
    setCloseBusy(true);
    setCloseError(null);
    try {
      await distributorQueriesApi.close(queryId!, closing.trim() || undefined);
      toast.success('Query closed');
      setClosing(null);
      await detail.reload();
      onChanged?.();
    } catch (err) {
      setCloseError(failure(err));
    } finally {
      setCloseBusy(false);
    }
  }

  const length = body.length;

  return (
    <Modal
      open={!!queryId}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={q ? `${q.queryNo} · ${q.subject}` : 'Distributor query'}
      description={q ? `Raised ${formatDateTime(q.createdAt)} (${timeAgo(q.createdAt)})` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !q ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !q ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading query…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            // A reload that failed: the query below may be out of date.
            <Alert tone="error">
              Could not refresh the query: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}
          <Section title="Query">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <QueryStatusBadge status={q.status} />
              <Badge tone="brand">{q.category.name}</Badge>
            </div>
            <Fields>
              <Field label="Distributor">
                <span className="font-medium">{q.distributor.businessName}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{q.distributor.code}</span>
                {can('distributors:list') && (
                  <>
                    {' · '}
                    <Link
                      to={`/profiles/distributors?search=${encodeURIComponent(q.distributor.code)}`}
                      className="text-sm text-brand-700 underline-offset-2 hover:underline"
                    >
                      Open distributor
                    </Link>
                  </>
                )}
              </Field>
              <Field label="Role">{q.distributor.tier}</Field>
              <Field label="Mobile">{q.distributor.mobile}</Field>
              <Field label="Last message">
                {q.lastMessageBy === 'ADMIN' ? 'Admin' : 'Distributor'} · {timeAgo(q.lastMessageAt)}
              </Field>
              {q.closedAt && (
                <Field label="Closed on">
                  {formatDateTime(q.closedAt)}
                  {q.closedBy ? ` by ${q.closedBy.name}` : ''}
                  {q.closeReason ? ` · ${q.closeReason}` : ''}
                </Field>
              )}
            </Fields>
          </Section>

          <Section title="Description">
            <p className="text-sm whitespace-pre-line text-slate-800">{q.description}</p>
            {q.attachment && (
              <p className="mt-2">
                <AttachmentLink file={q.attachment} />
              </p>
            )}
          </Section>

          <Section title="Conversation">
            <QueryThread messages={q.messages} />
            {closed && (
              <div className="mt-4">
                <Alert tone="info">A closed query cannot receive new messages.</Alert>
              </div>
            )}
            {canReply && (
              <form className="mt-4 space-y-2" onSubmit={sendReply} noValidate>
                <TextArea
                  label="Reply to the distributor"
                  required
                  rows={4}
                  maxLength={REPLY_MAX}
                  value={body}
                  error={replyError.body}
                  hint={`${length}/${REPLY_MAX} characters (at least ${REPLY_MIN}). The distributor is notified.`}
                  onChange={(e) => setBody(e.target.value)}
                />
                <div>
                  <label htmlFor="query-reply-attachment" className="text-sm font-medium text-slate-700">
                    Attachment (JPG, PNG or PDF, optional)
                  </label>
                  <input
                    id="query-reply-attachment"
                    ref={fileInput}
                    type="file"
                    accept={ATTACHMENT_TYPES.join(',')}
                    className="mt-1 block w-full text-sm"
                    aria-invalid={replyError.file ? true : undefined}
                    aria-describedby={replyError.file ? 'query-reply-attachment-error' : undefined}
                    onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
                  />
                  {replyError.file && (
                    <p id="query-reply-attachment-error" role="alert" className="mt-1 text-xs text-red-600">
                      {replyError.file}
                    </p>
                  )}
                  {file && (
                    <p className="mt-1 text-xs text-slate-500">
                      {file.name}{' '}
                      <button type="button" className="underline" onClick={removeFile} disabled={replyBusy}>
                        Remove
                      </button>
                    </p>
                  )}
                </div>
                <FailureAlert error={replyServer} onReload={reload} />
                <div className="flex justify-end">
                  <Button type="submit" loading={replyBusy} disabled={closeBusy}>
                    Send reply
                  </Button>
                </div>
              </form>
            )}
          </Section>

          {canClose && (
            <Section title="Close query">
              {closing === null ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-600">Close the query once the distributor's question is answered.</p>
                  <Button type="button" variant="secondary" onClick={() => setClosing('')} disabled={replyBusy}>
                    Close query
                  </Button>
                </div>
              ) : (
                <form className="space-y-2" onSubmit={confirmClose} noValidate>
                  <TextArea
                    label="Reason for closing (optional)"
                    rows={2}
                    maxLength={CLOSE_REASON_MAX}
                    value={closing}
                    data-autofocus
                    hint={`Up to ${CLOSE_REASON_MAX} characters. The distributor is notified.`}
                    onChange={(e) => setClosing(e.target.value)}
                  />
                  <FailureAlert
                    error={closeError}
                    onReload={() => {
                      setClosing(null);
                      setCloseError(null);
                      reload();
                    }}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={closeBusy}
                      onClick={() => {
                        setClosing(null);
                        setCloseError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" loading={closeBusy}>
                      Confirm close
                    </Button>
                  </div>
                </form>
              )}
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}
