import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Plus } from 'lucide-react';
import { officerTasksApi, type AdminOfficerTask, type OfficerTaskCounts, type OfficerTaskStatus } from '@/api/tasks.api';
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
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { OfficerTaskDetailModal } from './OfficerTaskDetailModal';
import { OfficerTaskFormModal } from './OfficerTaskFormModal';
import { LATE_OPTIONS, OfficerCell, OfficerStatusBadges, RefSelect } from './officerTaskParts';
import {
  NO_OFFICER_TASK_ACCESS,
  OFFICER_TASK_STATUS_LABEL,
  OFFICER_TASK_STATUSES,
  TASK_SOURCE_LABEL,
  TASK_SOURCES,
  TaskSourceBadge,
} from './taskParts';

/** Default list order: the most recently created task first. */
const NEWEST_FIRST = { sortBy: 'createdAt', sortOrder: 'desc' } as const;
const FILTERS = ['status', 'officerId', 'designationId', 'source', 'priorityId', 'categoryId', 'late', 'from', 'to', 'batchId'] as const;

/** Count chips: Pending / In Progress / Overdue filter the list by status; the other two are figures only. */
type Chip = {
  key: string;
  label: string;
  value: (c: OfficerTaskCounts) => number;
  status?: OfficerTaskStatus;
  hint?: (c: OfficerTaskCounts) => string;
};
const CHIPS: Chip[] = [
  { key: 'pending', label: 'Pending', value: (c) => c.pending, status: 'PENDING' },
  { key: 'inProgress', label: 'In Progress', value: (c) => c.inProgress, status: 'IN_PROGRESS' },
  { key: 'overdue', label: 'Overdue', value: (c) => c.overdue, status: 'OVERDUE' },
  {
    key: 'completedToday',
    label: 'Completed today',
    value: (c) => c.completedToday + c.completedLateToday,
    hint: (c) => `${c.completedToday} on time · ${c.completedLateToday} late (IST today)`,
  },
];

/**
 * Officer Tasks (Admin Panel A08): admin-assigned and officer-created tasks with count chips, filters (officer,
 * position, status, source, priority, category, late, period), Create Task (officer_tasks:create), Export CSV / Excel
 * (officer_tasks:export) and the detail dialog (officer_tasks:view; `?open=<taskId>` from the bell or other screens).
 * `?batchId=` lists the copies of one admin "Create Task".
 */
export function OfficerTasksPage() {
  const { can } = useCan();
  const list = useListQuery<AdminOfficerTask>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : officerTasksApi.list(q, signal),
    defaultSort: NEWEST_FIRST,
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const counts = useAsync(() => officerTasksApi.counts(), []);
  const options = useAsync(() => officerTasksApi.options(), []);
  const officers = useAsync(() => officerTasksApi.officers(), []);
  const canView = can('officer_tasks:view');
  const { openId, setOpenId, close } = useOpenParam(canView, NO_OFFICER_TASK_ACCESS);
  const [creating, setCreating] = useState(false);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const statuses = parseList<OfficerTaskStatus>(f.status, OFFICER_TASK_STATUSES);
  const canReports = can('officer_task_reports:list');

  const changed = () => {
    reload();
    void counts.reload();
  };
  /** After Create Task: page 1 in the default newest-first order, so the new task is the top row. */
  const created = () => {
    setParams({ page: 1, ...NEWEST_FIRST });
    changed();
  };

  const columns = useMemo<Column<AdminOfficerTask>[]>(() => {
    const cols: Column<AdminOfficerTask>[] = [
      {
        key: 'title',
        header: 'Title',
        cell: (t) => (
          <p className="line-clamp-2 max-w-64 font-medium text-slate-900" title={t.title}>
            {t.title}
          </p>
        ),
      },
      { key: 'officer', header: 'Officer', cell: (t) => <OfficerCell officer={t.officer} /> },
      { key: 'source', header: 'Source', cell: (t) => <TaskSourceBadge source={t.source} /> },
      { key: 'priority', header: 'Priority', cell: (t) => <span className="text-sm">{t.priority.name}</span> },
      { key: 'category', header: 'Category', cell: (t) => <span className="text-sm">{t.category.name}</span> },
      {
        key: 'startAt',
        header: 'Start',
        sortKey: 'startAt',
        cell: (t) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(t.startAt)}</span>,
      },
      {
        key: 'endAt',
        header: 'End',
        sortKey: 'endAt',
        cell: (t) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(t.endAt)}</span>,
      },
      { key: 'status', header: 'Status', cell: (t) => <OfficerStatusBadges status={t.status} isLate={t.isLate} /> },
    ];
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (t) => (
          <Button type="button" variant="ghost" className="px-2 py-1" aria-label={`Open task ${t.title}`} onClick={() => setOpenId(t.id)}>
            Open
          </Button>
        ),
      });
    return cols;
  }, [canView, setOpenId]);

  const chipOn = (c: Chip) => !!c.status && statuses.length === 1 && statuses[0] === c.status;
  const chipClass = (on: boolean) =>
    cn(
      'flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-inset',
      on ? 'bg-accent-100 font-semibold text-accent-700 ring-accent-200' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50',
    );
  const figure = (n: number | undefined) => <span className="text-base font-semibold tabular-nums">{n ?? (counts.error ? '–' : '…')}</span>;
  const officerOptions = [
    ...(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
    ...(f.officerId && !officers.data?.some((o) => o.id === f.officerId) ? [{ value: f.officerId, label: 'Chosen officer' }] : []),
  ];

  return (
    <>
      <PageHeader
        title="Officer Tasks"
        description="Assign tasks to Officers and follow them up. Officer-created tasks are listed too (view-only)."
        actions={
          <>
            {can('officer_tasks:export') && (
              <ExportMenu
                rangeBad={rangeBad}
                rangeLabel="Period"
                onExport={(format) => runExport(() => officerTasksApi.export(exportQuery(params), format))}
              />
            )}
            {can('officer_tasks:create') && (
              <Button onClick={() => setCreating(true)}>
                <Plus className="size-4" /> Create Task
              </Button>
            )}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Task counts">
        {CHIPS.map((c) => {
          const n = counts.data ? c.value(counts.data) : undefined;
          if (!c.status)
            return (
              <span key={c.key} className={chipClass(false)} title={counts.data && c.hint ? c.hint(counts.data) : undefined}>
                {c.label}
                {figure(n)}
              </span>
            );
          const on = chipOn(c);
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter({ status: on ? '' : c.status! })}
              className={chipClass(on)}
            >
              {c.label}
              {figure(n)}
            </button>
          );
        })}
        {canReports ? (
          <Link to="/field/officer-task-reports?reviewStatus=NOT_REVIEWED" className={chipClass(false)}>
            Not reviewed
            {figure(counts.data?.notReviewed)}
          </Link>
        ) : (
          <span className={chipClass(false)}>
            Not reviewed
            {figure(counts.data?.notReviewed)}
          </span>
        )}
      </div>

      <div className="mb-3">
        <MultiToggle
          label="Status"
          values={OFFICER_TASK_STATUSES}
          labels={OFFICER_TASK_STATUS_LABEL}
          selected={statuses}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search title, officer name or code"
        />
        <Select
          searchable
          className="w-52"
          aria-label="Officer"
          placeholder="All officers"
          options={officerOptions}
          value={f.officerId}
          onChange={(e) => setFilter({ officerId: e.target.value })}
        />
        <RefSelect
          searchable
          label="Position"
          placeholder="All positions"
          options={options.data?.designations}
          value={f.designationId}
          onChange={(designationId) => setFilter({ designationId })}
        />
        <Select
          className="w-40"
          aria-label="Source"
          placeholder="All sources"
          options={TASK_SOURCES.map((s) => ({ value: s, label: TASK_SOURCE_LABEL[s] }))}
          value={f.source}
          onChange={(e) => setFilter({ source: e.target.value })}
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
        <Select
          className="w-36"
          aria-label="Late"
          placeholder="Late or on time"
          options={LATE_OPTIONS}
          value={f.late}
          onChange={(e) => setFilter({ late: e.target.value })}
        />
        <DateRange label="Period" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>
      {f.batchId && (
        <p className="mb-3 text-sm text-slate-600">
          Showing the copies of one assigned task.{' '}
          <button type="button" className="text-brand-700 underline" onClick={() => setFilter({ batchId: '' })}>
            Show all tasks
          </button>
        </p>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(t) => t.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (t) => setOpenId(t.id) : undefined}
        rowClassName={(t) => (t.status === 'CANCELLED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No tasks found' : 'No officer tasks yet'}
        emptyText={
          rangeBad
            ? `Period: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Tasks appear here when you assign one or an Officer creates one in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <OfficerTaskDetailModal taskId={openId} onClose={close} onChanged={changed} />
      <OfficerTaskFormModal open={creating} task={null} onClose={() => setCreating(false)} onSaved={created} />
    </>
  );
}
