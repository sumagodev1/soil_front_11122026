import { useMemo } from 'react';
import { dailyWorkReportsApi, officerTaskReportsApi, officerTasksApi, type OfficerTaskReport } from '@/api/tasks.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { OfficerTaskReportModal } from './OfficerTaskReportModal';
import { LATE_OPTIONS, OfficerCell, RefSelect } from './officerTaskParts';
import {
  LateBadge,
  NO_TASK_REPORT_ACCESS,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUSES,
  ReviewStatusBadge,
  TASK_SOURCE_LABEL,
  TASK_SOURCES,
  TaskSourceBadge,
} from './taskParts';

const FILTERS = ['officerId', 'designationId', 'source', 'priorityId', 'categoryId', 'reviewStatus', 'late', 'from', 'to'] as const;

/** The review status filter: empty = the default (Not Reviewed); ALL = every report. */
const REVIEW_ALL = 'ALL';
const reviewQuery = (value: string | undefined) => (value === REVIEW_ALL ? undefined : value || 'NOT_REVIEWED');

/** The list / export query: the review status default applied, "ALL" dropped. */
function withReview<Q extends Record<string, string | number | boolean | undefined>>(q: Q): Q {
  const next: Record<string, string | number | boolean | undefined> = { ...q };
  const review = reviewQuery(q.reviewStatus as string | undefined);
  if (review) next.reviewStatus = review;
  else delete next.reviewStatus;
  return next as Q;
}

/**
 * Officer Task Reports (Admin Panel A09, "Tasks Review"): completed Officer tasks with their reports. Filters officer,
 * position, source, priority, category, review status (default Not Reviewed), late, completed from / to and search;
 * Export CSV / Excel (officer_task_reports:export); the report dialog (officer_task_reports:view; `?open=<taskId>`).
 * The officer / position / priority / category lists come from the Officer Tasks and Daily Work Reports option lists
 * (shown when the user can load them).
 */
export function OfficerTaskReportsPage() {
  const { can } = useCan();
  const list = useListQuery<OfficerTaskReport>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : officerTaskReportsApi.list(withReview(q), signal),
    defaultSort: { sortBy: 'completedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const canTaskLists = can('officer_tasks:list');
  const canDailyLists = can('officer_daily_reports:list');
  const options = useAsync(() => officerTasksApi.options(), [], canTaskLists);
  // Every officer (deactivated ones keep their reports) when possible; otherwise the active ones.
  const officers = useAsync(
    async () => {
      if (canDailyLists) return dailyWorkReportsApi.officers();
      return (await officerTasksApi.officers()).map((o) => ({ id: o.id, code: o.code, name: o.name, status: 'ACTIVE' as const }));
    },
    [],
    canDailyLists || canTaskLists,
  );
  const canView = can('officer_task_reports:view');
  const { openId, setOpenId, close } = useOpenParam(canView, NO_TASK_REPORT_ACCESS);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  const columns = useMemo<Column<OfficerTaskReport>[]>(() => {
    const cols: Column<OfficerTaskReport>[] = [
      {
        key: 'title',
        header: 'Task',
        cell: (r) => (
          <div className="min-w-44">
            <p className="line-clamp-2 font-medium text-slate-900" title={r.title}>
              {r.title}
            </p>
            <p className="text-xs text-slate-500">
              {r.priority.name} · {r.category.name}
            </p>
          </div>
        ),
      },
      { key: 'officer', header: 'Officer', cell: (r) => <OfficerCell officer={r.officer} /> },
      { key: 'source', header: 'Source', cell: (r) => <TaskSourceBadge source={r.source} /> },
      {
        key: 'endAt',
        header: 'End',
        sortKey: 'endAt',
        cell: (r) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(r.endAt)}</span>,
      },
      {
        key: 'completedAt',
        header: 'Completed',
        sortKey: 'completedAt',
        cell: (r) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(r.completedAt)}</span>,
      },
      { key: 'late', header: 'Late', cell: (r) => (r.isLate ? <LateBadge /> : <span className="text-slate-400">—</span>) },
      { key: 'review', header: 'Review', cell: (r) => <ReviewStatusBadge status={r.reviewStatus} /> },
    ];
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (r) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open report ${r.title}`}
            onClick={() => setOpenId(r.taskId)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [canView, setOpenId]);

  const filtered = list.hasFilters([]);
  const officerOptions = [
    ...(officers.data ?? []).map((o) => ({
      value: o.id,
      label: `${o.name} (${o.code})${o.status === 'DEACTIVATED' ? ' · deactivated' : ''}`,
    })),
    ...(f.officerId && !officers.data?.some((o) => o.id === f.officerId) ? [{ value: f.officerId, label: 'Chosen officer' }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Officer Task Reports"
        description="Review the reports Officers submit when they complete a task. Reviewing never changes the report or the task status."
        actions={
          can('officer_task_reports:export') && (
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Completed"
              onExport={(format) => runExport(() => officerTaskReportsApi.export(withReview(exportQuery(params)), format))}
            />
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search task title, officer name or code"
        />
        <Select
          className="w-40"
          aria-label="Review status"
          options={[
            { value: '', label: REVIEW_STATUS_LABEL.NOT_REVIEWED },
            ...REVIEW_STATUSES.filter((s) => s !== 'NOT_REVIEWED').map((s) => ({ value: s, label: REVIEW_STATUS_LABEL[s] })),
            { value: REVIEW_ALL, label: 'All reports' },
          ]}
          value={f.reviewStatus === 'NOT_REVIEWED' ? '' : f.reviewStatus}
          onChange={(e) => setFilter({ reviewStatus: e.target.value })}
        />
        {officers.data !== null || f.officerId ? (
          <Select
            searchable
            className="w-52"
            aria-label="Officer"
            placeholder="All officers"
            options={officerOptions}
            value={f.officerId}
            onChange={(e) => setFilter({ officerId: e.target.value })}
          />
        ) : null}
        {canTaskLists && (
          <>
            <RefSelect
              searchable
              label="Position"
              placeholder="All positions"
              options={options.data?.designations}
              value={f.designationId}
              onChange={(designationId) => setFilter({ designationId })}
            />
            <RefSelect
              label="Priority"
              placeholder="All priorities"
              options={options.data?.priorities}
              value={f.priorityId}
              onChange={(priorityId) => setFilter({ priorityId })}
            />
            <RefSelect
              searchable
              label="Category"
              placeholder="All categories"
              options={options.data?.categories}
              value={f.categoryId}
              onChange={(categoryId) => setFilter({ categoryId })}
            />
          </>
        )}
        <Select
          className="w-40"
          aria-label="Source"
          placeholder="All sources"
          options={TASK_SOURCES.map((s) => ({ value: s, label: TASK_SOURCE_LABEL[s] }))}
          value={f.source}
          onChange={(e) => setFilter({ source: e.target.value })}
        />
        <Select
          className="w-36"
          aria-label="Late"
          placeholder="Late or on time"
          options={LATE_OPTIONS}
          value={f.late}
          onChange={(e) => setFilter({ late: e.target.value })}
        />
        <DateRange label="Completed" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={filtered} onClick={() => list.clearFilters([])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.taskId}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (r) => setOpenId(r.taskId) : undefined}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No reports found' : 'No reports to review'}
        emptyText={
          rangeBad
            ? `Completed: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Reports appear here when Officers complete their tasks in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <OfficerTaskReportModal taskId={openId} onClose={close} onChanged={reload} />
    </>
  );
}
