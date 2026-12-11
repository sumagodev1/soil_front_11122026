import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { officerTasksApi, type AdminOfficerTaskDetail } from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime, timeAgo } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { OfficerTaskFormModal } from './OfficerTaskFormModal';
import { ACTOR_LABEL, CompletionSummary, OfficerStatusBadges, TASK_EVENT_LABEL, TaskFileList } from './officerTaskParts';
import { CANCEL_REASON_MAX, NO_OFFICER_TASK_ACCESS, OFFICER_TASK_STATUS_LABEL, OPEN_OFFICER_STATUSES, TaskSourceBadge } from './taskParts';

/**
 * Officer task detail (A08 Open): info, attachments, history, completion report (+ link to its review), Edit / Cancel /
 * Send Reminder. STUB with FIXED props (step 18a contract); owner FE-2. Resets and reloads whenever `taskId` changes.
 */
export interface OfficerTaskDetailModalProps {
  taskId: string | null;
  onClose(): void;
  onChanged?(): void;
}

/**
 * One Officer task (GET /officer-tasks/:id, officer_tasks:view): header, description, attachments, status history,
 * the completion report (summary; "Open report" goes to Officer Task Reports with officer_task_reports:list + view),
 * and — with officer_tasks:edit — Edit / Cancel (admin-assigned open tasks) and Send Reminder (open tasks).
 * A 403 closes the dialog with a "no access" toast.
 */
export function OfficerTaskDetailModal({ taskId, onClose, onChanged }: OfficerTaskDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<AdminOfficerTaskDetail>(taskId, officerTasksApi.get);
  const t = detail.data && detail.data.id === taskId ? detail.data : null;
  const loadError = detail.error;
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<'cancel' | 'remind' | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_OFFICER_TASK_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setEditing(false);
    setCancelling(false);
    setReason('');
    setReasonError(null);
    setActionError(null);
  }, [taskId]);

  const reload = () => void detail.reload();
  const canEdit = can('officer_tasks:edit');
  const isOpen = !!t && OPEN_OFFICER_STATUSES.includes(t.status);
  const adminTask = t?.source === 'ADMIN_ASSIGNED';
  const canChange = canEdit && isOpen && adminTask;
  const canRemind = canEdit && isOpen;
  const canOpenReport = can('officer_task_reports:list') && can('officer_task_reports:view');

  async function cancelTask(e: FormEvent) {
    e.preventDefault();
    if (!t) return;
    const text = reason.trim();
    if (text.length > CANCEL_REASON_MAX) {
      setReasonError(`Reason can be at most ${CANCEL_REASON_MAX} characters.`);
      return;
    }
    setReasonError(null);
    setActionError(null);
    setBusy('cancel');
    try {
      const next = await officerTasksApi.cancel(t.id, text ? { reason: text } : {});
      detail.setData(next);
      setCancelling(false);
      setReason('');
      toast.success('Task cancelled. The officer is notified.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.reason']) setReasonError(f.fields['body.reason']);
      else setActionError(f);
    } finally {
      setBusy(null);
    }
  }

  async function remind() {
    if (!t) return;
    setActionError(null);
    setBusy('remind');
    try {
      const next = await officerTasksApi.remind(t.id);
      detail.setData(next);
      toast.success('Reminder sent to the officer.');
      onChanged?.();
    } catch (ex) {
      setActionError(failure(ex));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Modal
        open={!!taskId && !editing}
        onClose={onClose}
        busy={!!busy}
        size="xl"
        title={t ? t.title : 'Officer task'}
        description={t ? `${t.officer.name} (${t.officer.code}) · created ${formatDateTime(t.createdAt)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose} disabled={!!busy}>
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
            <Spinner /> Loading task…
          </p>
        ) : (
          <div className="space-y-4">
            {loadError && (
              <Alert tone="error">
                Could not refresh the task: {loadError.message}
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                  Retry
                </Button>
              </Alert>
            )}
            <Section title="Task">
              <div className="mb-3 flex flex-wrap items-center gap-1">
                <OfficerStatusBadges status={t.status} isLate={t.isLate} />
                <TaskSourceBadge source={t.source} />
              </div>
              <Fields>
                <Field label="Officer">
                  <span className="font-medium">{t.officer.name}</span>{' '}
                  <span className="font-mono text-xs text-slate-500">{t.officer.code}</span>
                  {t.officer.designation ? ` · ${t.officer.designation.name}` : ''}
                  {t.officer.status !== 'ACTIVE' ? ` · ${t.officer.status.toLowerCase()}` : ''}
                </Field>
                <Field label="Priority">{t.priority.name}</Field>
                <Field label="Category">{t.category.name}</Field>
                <Field label="Start">{formatDateTime(t.startAt)}</Field>
                <Field label="End">{formatDateTime(t.endAt)}</Field>
                {t.startedAt && <Field label="Started">{formatDateTime(t.startedAt)}</Field>}
                {t.completedAt && <Field label="Completed">{formatDateTime(t.completedAt)}</Field>}
                {t.cancelledAt && (
                  <Field label="Cancelled">
                    {formatDateTime(t.cancelledAt)}
                    {t.cancelReason ? ` · ${t.cancelReason}` : ''}
                  </Field>
                )}
                <Field label="Created by">
                  {t.createdBy ? `${t.createdBy.name} (${t.createdBy.kind === 'ADMIN' ? 'Admin' : 'Officer'})` : null}
                </Field>
                {t.source === 'ADMIN_ASSIGNED' && (
                  <Field label="Assigned together">
                    {t.batchSize === 1 ? (
                      '1 officer'
                    ) : (
                      <>
                        {t.batchSize} officers
                        {t.batchId && (
                          <>
                            {' · '}
                            <Link
                              to={`/field/officer-tasks?batchId=${encodeURIComponent(t.batchId)}`}
                              className="text-brand-700 underline"
                              onClick={onClose}
                            >
                              Show all copies
                            </Link>
                          </>
                        )}
                      </>
                    )}
                  </Field>
                )}
                {t.lastRemindedAt && (
                  <Field label="Last reminder">{`${formatDateTime(t.lastRemindedAt)} (${timeAgo(t.lastRemindedAt)})`}</Field>
                )}
              </Fields>
            </Section>

            <Section title="Description">
              <p className="text-sm whitespace-pre-line text-slate-800">{t.description}</p>
            </Section>

            <Section title="Attachments">
              <TaskFileList files={t.attachments} label="Attachments" empty="No attachments." />
            </Section>

            {t.source === 'OFFICER_CREATED' ? (
              <Alert tone="info">Officer-created tasks are view-only.</Alert>
            ) : (
              canEdit &&
              (isOpen ? (
                <Section title="Actions">
                  {!cancelling ? (
                    <div className="flex flex-wrap gap-2">
                      {canChange && (
                        <Button variant="secondary" onClick={() => setEditing(true)} disabled={!!busy}>
                          Edit
                        </Button>
                      )}
                      {canRemind && (
                        <Button variant="secondary" loading={busy === 'remind'} disabled={!!busy} onClick={() => void remind()}>
                          Send Reminder
                        </Button>
                      )}
                      {canChange && (
                        <Button
                          variant="danger"
                          disabled={!!busy}
                          onClick={() => {
                            setCancelling(true);
                            setActionError(null);
                          }}
                        >
                          Cancel task
                        </Button>
                      )}
                    </div>
                  ) : (
                    <form className="space-y-2" onSubmit={cancelTask} noValidate>
                      <TextArea
                        label="Reason (optional)"
                        rows={2}
                        maxLength={CANCEL_REASON_MAX}
                        value={reason}
                        data-autofocus
                        error={reasonError ?? undefined}
                        hint={`${reason.trim().length} / ${CANCEL_REASON_MAX}. The officer is notified.`}
                        onChange={(e) => setReason(e.target.value)}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={busy === 'cancel'}
                          onClick={() => {
                            setCancelling(false);
                            setReasonError(null);
                          }}
                        >
                          Keep task
                        </Button>
                        <Button type="submit" variant="danger" loading={busy === 'cancel'}>
                          Confirm cancel
                        </Button>
                      </div>
                    </form>
                  )}
                  <div className="mt-2">
                    <FailureAlert error={actionError} onReload={reload} />
                  </div>
                </Section>
              ) : null)
            )}
            {t.source === 'OFFICER_CREATED' && canRemind && (
              <div className="space-y-2">
                <Button variant="secondary" loading={busy === 'remind'} disabled={!!busy} onClick={() => void remind()}>
                  Send Reminder
                </Button>
                <FailureAlert error={actionError} onReload={reload} />
              </div>
            )}

            <Section title="Completion report">
              {t.completion ? (
                <div className="space-y-3">
                  <CompletionSummary completion={t.completion} full={!canOpenReport} />
                  {canOpenReport && (
                    <Link
                      to={`/field/officer-task-reports?open=${encodeURIComponent(t.id)}`}
                      className="inline-block text-sm font-medium text-brand-700 underline"
                      onClick={onClose}
                    >
                      Open report
                    </Link>
                  )}
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  {t.status === 'CANCELLED' ? 'The task was cancelled.' : 'The officer has not completed this task yet.'}
                </p>
              )}
            </Section>

            <Section title="History">
              {t.history.length === 0 ? (
                <p className="text-sm text-slate-500">No history yet.</p>
              ) : (
                <ol className="space-y-2" aria-label="History">
                  {t.history.map((h) => (
                    <li key={h.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                      <p className="text-slate-800">
                        <span className="font-medium">{TASK_EVENT_LABEL[h.event] ?? h.event}</span>
                        {` · ${OFFICER_TASK_STATUS_LABEL[h.status] ?? h.status}`}
                      </p>
                      {h.note && <p className="text-slate-600">{h.note}</p>}
                      <p className="text-xs text-slate-500">
                        {formatDateTime(h.at)}
                        {h.by ? ` · ${h.by.name} (${ACTOR_LABEL[h.by.kind] ?? h.by.kind})` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </Section>
          </div>
        )}
      </Modal>
      {t && (
        <OfficerTaskFormModal
          open={editing}
          task={t}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            reload();
            onChanged?.();
          }}
        />
      )}
    </>
  );
}
