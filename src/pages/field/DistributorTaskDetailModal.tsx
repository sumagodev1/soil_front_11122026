import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft, Camera, CameraOff } from 'lucide-react';
import {
  distributorTasksApi,
  type AdminDistributorTaskDetail,
  type DistributorTaskAssignee,
  type DistributorTaskAssigneeDetail,
} from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, Stat, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useDetail } from '@/pages/support/ticketParts';
import { DistributorTaskFormModal } from './DistributorTaskFormModal';
import { LivePhotoView, openCopies, plural } from './distributorTaskParts';
import {
  CANCEL_REASON_MAX,
  DISTRIBUTOR_TASK_STATUS_LABEL,
  DISTRIBUTOR_TASK_STATUSES,
  DistributorTaskStateBadge,
  DistributorTaskStatusBadge,
  LateBadge,
  NO_DISTRIBUTOR_TASK_ACCESS,
  REVIEW_MAX,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUSES,
  ReviewStatusBadge,
} from './taskParts';

/**
 * Distributor task detail + Task Reports Review (DA22 Open → DA23). STUB with FIXED props (step 18a contract); owner FE-1.
 * `taskId` = the admin task (batch) id; null = closed. `distributorId` (from `?distributor=` of the bell link) opens that
 * Distributor's report directly. Resets and reloads whenever `taskId` changes.
 */
export interface DistributorTaskDetailModalProps {
  taskId: string | null;
  distributorId?: string | null;
  onClose(): void;
  onChanged?(): void;
}

const isOpenCopy = (a: Pick<DistributorTaskAssignee, 'status'>) => a.status === 'PENDING' || a.status === 'OVERDUE';

/** A cancel being confirmed: every open copy (no ids) or one distributor's copy. */
interface CancelStep {
  distributorIds?: string[];
  count: number;
  /** "12 distributors" or the business name. */
  who: string;
}

/**
 * One admin task (DA22 Open → DA23): its details and copy counts; Edit (form), Cancel (all open copies, optional
 * reason) and Send Reminder with distributor_tasks:edit while copies are open; the Distributors table (status,
 * review status, search; per-row Cancel for an open copy; View Report); Export rows (distributor_tasks:export).
 * View Report shows the Distributor's completion report (remarks, live photo with location / accuracy / time and
 * a map link, farm visit, submitted at) and Mark Reviewed (distributor_tasks:approve) with optional remarks.
 * A 403 closes the dialog with a "no access" toast.
 */
export function DistributorTaskDetailModal({ taskId, distributorId, onClose, onChanged }: DistributorTaskDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<AdminDistributorTaskDetail>(taskId, distributorTasksApi.get);
  // A previous task's data is never shown for another id.
  const t = detail.data && detail.data.id === taskId ? detail.data : null;
  const loadError = detail.error;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_DISTRIBUTOR_TASK_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  const [reportFor, setReportFor] = useState<string | null>(distributorId ?? null);
  const [editing, setEditing] = useState(false);
  const [cancelStep, setCancelStep] = useState<CancelStep | null>(null);
  const [reason, setReason] = useState('');
  const [cancelError, setCancelError] = useState<Failure | null>(null);
  const [cancelBusy, setCancelBusy] = useState(false);
  const [reminding, setReminding] = useState(false);
  /** Bumped after a change so the Distributors table reloads. */
  const [version, setVersion] = useState(0);

  useEffect(() => {
    setReportFor(distributorId ?? null);
    setEditing(false);
    setCancelStep(null);
    setReason('');
    setCancelError(null);
  }, [taskId, distributorId]);

  const canEdit = can('distributor_tasks:edit');
  const open = t ? openCopies(t.counts) : 0;
  const changed = () => {
    void detail.reload();
    setVersion((v) => v + 1);
    onChanged?.();
  };

  function startCancel(step: CancelStep) {
    setCancelStep(step);
    setReason('');
    setCancelError(null);
  }

  async function confirmCancel(e: FormEvent) {
    e.preventDefault();
    if (!cancelStep || !taskId) return;
    setCancelBusy(true);
    setCancelError(null);
    try {
      const text = reason.trim();
      const r = await distributorTasksApi.cancel(taskId, {
        ...(cancelStep.distributorIds ? { distributorIds: cancelStep.distributorIds } : {}),
        ...(text ? { reason: text } : {}),
      });
      toast.success(`Task cancelled for ${plural(r.affected, 'distributor')}. They are notified.`);
      setCancelStep(null);
      changed();
    } catch (err) {
      setCancelError(failure(err));
    } finally {
      setCancelBusy(false);
    }
  }

  async function remind() {
    if (!taskId) return;
    setReminding(true);
    try {
      const r = await distributorTasksApi.remind(taskId);
      toast.success(`Reminder sent to ${plural(r.affected, 'distributor')}.`);
      changed();
    } catch (err) {
      toast.error(failure(err).message);
    } finally {
      setReminding(false);
    }
  }

  const busy = cancelBusy || reminding;

  return (
    <>
      <Modal
        open={!!taskId && !editing}
        onClose={onClose}
        busy={busy}
        size="2xl"
        title={t ? t.title : 'Distributor task'}
        description={t ? `${t.taskType.name} · due ${formatDateTime(t.dueAt)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Done
          </Button>
        }
      >
        {loadError?.status === 403 ? null : loadError && !t ? (
          <Alert tone="error">
            {loadError.message}
            <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void detail.reload()}>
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
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void detail.reload()}>
                  Retry
                </Button>
              </Alert>
            )}
            <Section title="Task">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <DistributorTaskStateBadge state={t.state} />
                <Badge tone="brand">{t.taskType.name}</Badge>
                {t.photoRequired && (
                  <Badge tone="blue">
                    <Camera className="size-3" aria-hidden /> Photo required
                  </Badge>
                )}
              </div>
              <Fields>
                <Field label="Village">{t.village ? <span title={t.village.path}>{t.village.path || t.village.name}</span> : null}</Field>
                <Field label="Due">{formatDateTime(t.dueAt)}</Field>
                <Field label="Photo required">{t.photoRequired ? 'Yes' : 'No'}</Field>
                <Field label="Assigned to">{t.audienceLabel}</Field>
                <Field label="Created">
                  {formatDateTime(t.createdAt)}
                  {t.createdBy ? ` by ${t.createdBy.name}` : ''}
                </Field>
                {t.updatedBy && (
                  <Field label="Last changed">
                    {formatDateTime(t.updatedAt)} by {t.updatedBy.name}
                  </Field>
                )}
                {t.lastRemindedAt && <Field label="Last reminder">{formatDateTime(t.lastRemindedAt)}</Field>}
              </Fields>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" role="group" aria-label="Copy counts">
                <Stat label="Distributors" value={t.counts.total} />
                <Stat label="Pending" value={t.counts.pending} />
                <Stat label="Overdue" value={t.counts.overdue} />
                <Stat label="Completed" value={t.counts.completed} />
                <Stat label="Completed Late" value={t.counts.completedLate} />
                <Stat label="Cancelled" value={t.counts.cancelled} />
                <Stat label="To review" value={t.counts.toReview} />
              </div>
            </Section>

            <Section title="Instructions">
              <p className="text-sm whitespace-pre-line text-slate-800">{t.instructions}</p>
            </Section>

            {canEdit && open > 0 && !cancelStep && (
              <div className="flex flex-wrap gap-2" aria-label="Task actions">
                <Button type="button" variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                  Edit
                </Button>
                <Button type="button" variant="secondary" loading={reminding} onClick={() => void remind()} disabled={cancelBusy}>
                  Send reminder
                </Button>
                <Button
                  type="button"
                  variant="danger"
                  onClick={() => startCancel({ count: open, who: plural(open, 'distributor') })}
                  disabled={busy}
                >
                  Cancel task
                </Button>
              </div>
            )}
            {canEdit && open === 0 && (
              <p className="text-sm text-slate-500">No copy is open: the task can no longer be edited, cancelled or reminded.</p>
            )}

            {cancelStep && (
              <Section title="Cancel task">
                <form className="space-y-2" onSubmit={confirmCancel} noValidate>
                  <p className="text-sm text-slate-700">Cancel this task for {cancelStep.who}? They will be notified.</p>
                  <TextArea
                    label="Reason (optional)"
                    rows={2}
                    maxLength={CANCEL_REASON_MAX}
                    value={reason}
                    data-autofocus
                    error={cancelError?.fields['body.reason']}
                    hint={`${reason.length}/${CANCEL_REASON_MAX} characters.`}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <FailureAlert
                    error={cancelError && !cancelError.fields['body.reason'] ? cancelError : null}
                    onReload={() => {
                      setCancelStep(null);
                      changed();
                    }}
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" disabled={cancelBusy} onClick={() => setCancelStep(null)}>
                      Keep task
                    </Button>
                    <Button type="submit" variant="danger" loading={cancelBusy}>
                      Confirm cancel
                    </Button>
                  </div>
                </form>
              </Section>
            )}

            {reportFor ? (
              <AssigneeReport taskId={t.id} distributorId={reportFor} onBack={() => setReportFor(null)} onReviewed={changed} />
            ) : (
              <AssigneesTable
                key={t.id}
                taskId={t.id}
                version={version}
                canCancel={canEdit && !cancelStep}
                onView={setReportFor}
                onCancel={(a) =>
                  startCancel({
                    distributorIds: [a.distributor.id],
                    count: 1,
                    who: `${a.distributor.businessName} (${a.distributor.code})`,
                  })
                }
              />
            )}
          </div>
        )}
      </Modal>
      <DistributorTaskFormModal open={editing && !!t} task={t} onClose={() => setEditing(false)} onSaved={() => changed()} />
    </>
  );
}

const ASSIGNEE_FILTERS = ['status', 'reviewStatus'] as const;

/** DA23: the Distributors of the task (one copy each). */
function AssigneesTable({
  taskId,
  version,
  canCancel,
  onView,
  onCancel,
}: {
  taskId: string;
  version: number;
  canCancel: boolean;
  onView(distributorId: string): void;
  onCancel(a: DistributorTaskAssignee): void;
}) {
  const { can } = useCan();
  const list = useListQuery<DistributorTaskAssignee>({
    fetcher: (q, signal) => distributorTasksApi.assignees(taskId, q, signal),
    defaultSort: { sortBy: 'distributor', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: ASSIGNEE_FILTERS,
    syncUrl: false,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
  }, [version, reload]);

  const columns = useMemo<Column<DistributorTaskAssignee>[]>(
    () => [
      {
        key: 'distributor',
        header: 'Distributor',
        sortKey: 'distributor',
        cell: (a) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{a.distributor.businessName}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{a.distributor.code}</span>
              {a.distributor.tier ? ` · ${a.distributor.tier.name}` : ''}
            </p>
            <p className="text-xs text-slate-500">{a.distributor.ownerName}</p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (a) => (
          <span className="flex flex-wrap gap-1">
            <DistributorTaskStatusBadge status={a.status} />
            {a.status === 'COMPLETED_LATE' && <LateBadge />}
          </span>
        ),
      },
      { key: 'dueAt', header: 'Due', cell: (a) => <span className="whitespace-nowrap text-sm">{formatDateTime(a.dueAt)}</span> },
      {
        key: 'completedAt',
        header: 'Completed',
        sortKey: 'completedAt',
        cell: (a) =>
          a.cancelledAt ? (
            <span className="text-sm text-slate-500" title={a.cancelReason ?? undefined}>
              Cancelled {formatDateTime(a.cancelledAt)}
            </span>
          ) : (
            <span className="whitespace-nowrap text-sm">{formatDateTime(a.completedAt)}</span>
          ),
      },
      { key: 'review', header: 'Review', cell: (a) => <ReviewStatusBadge status={a.reviewStatus} /> },
      {
        key: 'photo',
        header: 'Photo',
        cell: (a) =>
          a.hasPhoto ? (
            <Camera className="size-4 text-brand-600" aria-label="Photo attached" />
          ) : (
            <CameraOff className="size-4 text-slate-300" aria-label="No photo" />
          ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (a) => (
          <div className="flex justify-end gap-1">
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1"
              aria-label={`View report of ${a.distributor.businessName}`}
              onClick={() => onView(a.distributor.id)}
            >
              View report
            </Button>
            {canCancel && isOpenCopy(a) && (
              <Button
                type="button"
                variant="ghost"
                className="px-2.5 py-1 text-red-700"
                aria-label={`Cancel for ${a.distributor.businessName}`}
                onClick={() => onCancel(a)}
              >
                Cancel
              </Button>
            )}
          </div>
        ),
      },
    ],
    [canCancel, onView, onCancel],
  );

  return (
    <Section title="Distributors">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Copy status"
          values={DISTRIBUTOR_TASK_STATUSES}
          labels={DISTRIBUTOR_TASK_STATUS_LABEL}
          selected={parseList(f.status, DISTRIBUTOR_TASK_STATUSES)}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search distributor name, code or mobile"
        />
        <Select
          className="w-44"
          aria-label="Review status"
          placeholder="Any review status"
          options={REVIEW_STATUSES.map((s) => ({ value: s, label: REVIEW_STATUS_LABEL[s] }))}
          value={f.reviewStatus}
          onChange={(e) => setFilter({ reviewStatus: e.target.value })}
        />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
        {can('distributor_tasks:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={false}
              rangeLabel="Due"
              onExport={(format) => runExport(() => distributorTasksApi.exportAssignees(taskId, exportQuery(params), format))}
            />
          </div>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(a) => a.taskId}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        rowClassName={(a) => (a.status === 'CANCELLED' ? 'text-slate-500' : undefined)}
        emptyTitle={list.hasFilters([]) ? 'No distributors found' : 'No distributors'}
        emptyText={list.hasFilters([]) ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </Section>
  );
}

/** View Report: one Distributor's copy with its completion report and the review. */
function AssigneeReport({
  taskId,
  distributorId,
  onBack,
  onReviewed,
}: {
  taskId: string;
  distributorId: string;
  onBack(): void;
  onReviewed(): void;
}) {
  const { can } = useCan();
  const key = `${taskId}|${distributorId}`;
  const detail = useDetail<DistributorTaskAssigneeDetail>(key, () => distributorTasksApi.assignee(taskId, distributorId));
  const a = detail.data && detail.data.parentTaskId === taskId && detail.data.distributor.id === distributorId ? detail.data : null;

  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setRemarks('');
    setError(null);
  }, [key]);

  async function review(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const text = remarks.trim();
      const next = await distributorTasksApi.review(taskId, distributorId, text ? { remarks: text } : {});
      detail.setData(next);
      setRemarks('');
      toast.success('Report marked as reviewed. The distributor is notified.');
      onReviewed();
    } catch (err) {
      setError(failure(err));
    } finally {
      setSaving(false);
    }
  }

  const r = a?.report;
  const canReview = can('distributor_tasks:approve') && !!r && a?.reviewStatus === 'NOT_REVIEWED';

  return (
    <Section title="Report">
      <Button type="button" variant="ghost" className="mb-3 px-2 py-1" onClick={onBack} disabled={saving}>
        <ArrowLeft className="size-4" aria-hidden /> Back to distributors
      </Button>
      {detail.error && !a ? (
        <Alert tone="error">
          {detail.error.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void detail.reload()}>
            Retry
          </Button>
        </Alert>
      ) : !a ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading report…
        </p>
      ) : (
        <div className="space-y-4">
          <Fields>
            <Field label="Distributor">
              <span className="font-medium">{a.distributor.businessName}</span>{' '}
              <span className="font-mono text-xs text-slate-500">{a.distributor.code}</span>
            </Field>
            <Field label="Owner">{a.distributor.ownerName}</Field>
            <Field label="Role">{a.distributor.tier?.name}</Field>
            <Field label="Mobile">{a.distributor.mobile}</Field>
            <Field label="Status">
              <span className="inline-flex flex-wrap gap-1">
                <DistributorTaskStatusBadge status={a.status} />
                {a.status === 'COMPLETED_LATE' && <LateBadge />}
              </span>
            </Field>
            <Field label="Due">{formatDateTime(a.dueAt)}</Field>
            {a.cancelledAt && (
              <Field label="Cancelled">
                {formatDateTime(a.cancelledAt)}
                {a.cancelReason ? ` · ${a.cancelReason}` : ''}
              </Field>
            )}
          </Fields>

          {!r ? (
            <p className="text-sm text-slate-500">
              {a.cancelledAt ? 'This copy was cancelled before a report.' : 'No report submitted yet.'}
            </p>
          ) : (
            <div className="space-y-3 rounded-lg border border-slate-200 p-3">
              <h4 className="text-sm font-semibold text-slate-900">Completion report</h4>
              {r.isLate && (
                <Alert tone="warning">Completed Late: the report was submitted after the due time ({formatDateTime(a.dueAt)}).</Alert>
              )}
              <Fields>
                <Field label="Remarks">
                  <span className="whitespace-pre-line">{r.completionRemarks}</span>
                </Field>
                <Field label="Submitted">{formatDateTime(r.submittedAt)}</Field>
                <Field label="Farm visit">
                  {r.farmVisitId && can('farm_visits:view') ? (
                    <Link to={`/field/farm-visits?open=${encodeURIComponent(r.farmVisitId)}`} className="text-brand-700 underline">
                      View farm visit
                    </Link>
                  ) : r.farmVisitId ? (
                    <span className="font-mono text-xs">{r.farmVisitId}</span>
                  ) : (
                    'No farm visit linked'
                  )}
                </Field>
                <Field label="Photo">
                  {r.photo ? (
                    <LivePhotoView photo={r.photo} alt={`Photo by ${a.distributor.businessName}`} />
                  ) : (
                    <span className="text-slate-500">No photo</span>
                  )}
                </Field>
              </Fields>
            </div>
          )}

          {r && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <h4 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                Review <ReviewStatusBadge status={a.reviewStatus} />
              </h4>
              {a.review?.status === 'REVIEWED' ? (
                <Fields>
                  <Field label="Reviewed">
                    {formatDateTime(a.review.at)}
                    {a.review.by ? ` by ${a.review.by.name}` : ''}
                  </Field>
                  <Field label="Remarks">{a.review.remarks}</Field>
                </Fields>
              ) : canReview ? (
                <form className="space-y-2" onSubmit={review} noValidate>
                  <TextArea
                    label="Review remarks (optional)"
                    rows={2}
                    maxLength={REVIEW_MAX}
                    value={remarks}
                    error={error?.fields['body.remarks']}
                    hint={`${remarks.length}/${REVIEW_MAX} characters. Review never changes the distributor's report or the task status.`}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                  <FailureAlert error={error && !error.fields['body.remarks'] ? error : null} onReload={() => void detail.reload()} />
                  <div className="flex justify-end">
                    <Button type="submit" loading={saving}>
                      Mark reviewed
                    </Button>
                  </div>
                </form>
              ) : (
                <p className="text-sm text-slate-500">Not reviewed yet.</p>
              )}
            </div>
          )}
        </div>
      )}
    </Section>
  );
}
