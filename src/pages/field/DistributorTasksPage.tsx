import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Camera, Plus } from 'lucide-react';
import { distributorTasksApi, type AdminDistributorTask } from '@/api/tasks.api';
import { Badge } from '@/components/common/Badge';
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
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { DistributorTaskDetailModal } from './DistributorTaskDetailModal';
import { DistributorTaskFormModal } from './DistributorTaskFormModal';
import { countsTitle, VillageFilter } from './distributorTaskParts';
import { DISTRIBUTOR_TASK_STATE_LABEL, DISTRIBUTOR_TASK_STATES, DistributorTaskStateBadge, NO_DISTRIBUTOR_TASK_ACCESS } from './taskParts';

/** Default list order: the most recently created task first. */
const NEWEST_FIRST = { sortBy: 'createdAt', sortOrder: 'desc' } as const;
const FILTERS = ['taskTypeId', 'state', 'hasOverdue', 'toReview', 'distributorId', 'villageId', 'from', 'to'] as const;
/** Count chips = quick filters (one at a time). */
const QUICK = [
  { key: 'state', value: 'OPEN', label: 'Open tasks', count: 'openTasks' },
  { key: 'hasOverdue', value: 'true', label: 'Overdue copies', count: 'overdueCopies' },
  { key: 'toReview', value: 'true', label: 'Reports to review', count: 'reportsToReview' },
] as const;

/**
 * Field Work → Distributor Tasks (Admin Panel §8.7 DA22): tasks given to Distributors (one copy each) with their
 * progress. Count chips (open tasks, overdue copies, reports to review) are quick filters; filters: search, task
 * type, state, distributor (distributors:list), village (locations:list), due from / to. "Create Task"
 * (distributor_tasks:create); Export CSV / Excel (distributor_tasks:export); Open → the task and its reports
 * (distributor_tasks:view). `?open=<taskId>&distributor=<distributorId>` (the notification bell) opens the task
 * and that Distributor's report.
 */
export function DistributorTasksPage() {
  const { can } = useCan();
  const canView = can('distributor_tasks:view');
  const list = useListQuery<AdminDistributorTask>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : distributorTasksApi.list(q, signal),
    defaultSort: NEWEST_FIRST,
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);

  const counts = useAsync(() => distributorTasksApi.counts(), []);
  const options = useAsync(() => distributorTasksApi.options(), []);
  const [villageName, setVillageName] = useState<string | null>(null);

  // ?open=<taskId> (and &distributor=<distributorId>) open the task (with distributor_tasks:view).
  const [search, setSearch] = useSearchParams();
  const { openId, setOpenId } = useOpenParam(canView, NO_DISTRIBUTOR_TASK_ACCESS);
  const urlOpen = search.get('open');
  const urlDistributor = search.get('distributor');
  const distributorId = openId && openId === urlOpen ? urlDistributor : null;
  const dropOpen = () =>
    setSearch(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('open');
        next.delete('distributor');
        return next;
      },
      { replace: true },
    );
  const closeTask = () => {
    setOpenId(null);
    if (urlOpen || urlDistributor) dropOpen();
  };
  // A refused link (no view permission) drops `open`; its `distributor` goes too.
  useEffect(() => {
    if (!urlOpen && urlDistributor) dropOpen();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlOpen, urlDistributor]);

  const [creating, setCreating] = useState(false);
  const changed = () => {
    reload();
    void counts.reload();
  };

  const columns = useMemo<Column<AdminDistributorTask>[]>(
    () => [
      {
        key: 'title',
        header: 'Title',
        sortKey: 'createdAt',
        cell: (t) => (
          <div className="min-w-48">
            <p className="line-clamp-2 font-medium text-slate-900" title={t.title}>
              {t.title}
            </p>
            <p className="text-xs text-slate-500" title={formatDateTime(t.createdAt)}>
              {t.createdBy ? `By ${t.createdBy.name} · ` : ''}
              {formatDateTime(t.createdAt)}
            </p>
          </div>
        ),
      },
      { key: 'type', header: 'Type', cell: (t) => <span className="text-sm">{t.taskType.name}</span> },
      {
        key: 'village',
        header: 'Village',
        cell: (t) =>
          t.village ? (
            <span className="text-sm" title={t.village.path}>
              {t.village.name}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'dueAt',
        header: 'Due',
        sortKey: 'dueAt',
        cell: (t) => <span className="text-sm whitespace-nowrap">{formatDateTime(t.dueAt)}</span>,
      },
      {
        key: 'photo',
        header: 'Photo',
        cell: (t) =>
          t.photoRequired ? (
            <Camera className="size-4 text-brand-600" aria-label="Photo required" />
          ) : (
            <span className="sr-only">Photo optional</span>
          ),
      },
      {
        key: 'total',
        header: 'Distributors',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (t) => t.counts.total,
      },
      {
        key: 'progress',
        header: 'Pending / Completed / Overdue',
        cell: (t) => (
          <span className="text-sm whitespace-nowrap tabular-nums" title={countsTitle(t.counts)}>
            <span className="text-amber-700">{t.counts.pending}</span> /{' '}
            <span className="text-emerald-700">{t.counts.completed + t.counts.completedLate}</span> /{' '}
            <span className={t.counts.overdue ? 'font-semibold text-red-700' : 'text-slate-500'}>{t.counts.overdue}</span>
          </span>
        ),
      },
      {
        key: 'toReview',
        header: 'To review',
        cell: (t) =>
          t.counts.toReview ? <Badge tone="amber">{t.counts.toReview} to review</Badge> : <span className="text-slate-400">—</span>,
      },
      { key: 'state', header: 'State', cell: (t) => <DistributorTaskStateBadge state={t.state} /> },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (t: AdminDistributorTask) => (
                // A real button so keyboard and screen-reader users can open the task (the row click is mouse-only).
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open task ${t.title}`}
                  onClick={() => setOpenId(t.id)}
                >
                  Open
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canView, setOpenId],
  );

  const c = counts.data;
  const quickOn = (q: (typeof QUICK)[number]) => f[q.key] === q.value;
  const types = options.data?.taskTypes ?? [];
  const knownVillage = rows.find((t) => t.village?.id === f.villageId)?.village?.name ?? villageName;

  return (
    <>
      <PageHeader
        title="Distributor Tasks"
        description="Give tasks to Distributors and review their completion reports. Each distributor gets their own copy of a task."
        actions={
          can('distributor_tasks:create') ? (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> Create task
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Task counts">
        {QUICK.map((q) => (
          <button
            key={q.key}
            type="button"
            aria-pressed={quickOn(q)}
            onClick={() =>
              setFilter(
                Object.fromEntries(QUICK.map((x) => [x.key, x.key === q.key && !quickOn(q) ? x.value : ''])) as Record<string, string>,
              )
            }
            className={cn(
              'rounded-xl border px-4 py-2 text-left',
              quickOn(q) ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
            )}
          >
            <span className="block text-xs text-slate-500">{q.label}</span>
            <span className="block text-lg font-semibold text-slate-900 tabular-nums">{c ? c[q.count] : '—'}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(s) => setParams({ search: s })}
          placeholder="Search task title"
        />
        <Select
          className="w-48"
          aria-label="Task type"
          placeholder="All task types"
          options={[
            ...types.map((t) => ({ value: t.id, label: t.name })),
            ...(f.taskTypeId && !types.some((t) => t.id === f.taskTypeId) ? [{ value: f.taskTypeId, label: 'Chosen type' }] : []),
          ]}
          value={f.taskTypeId}
          onChange={(e) => setFilter({ taskTypeId: e.target.value })}
        />
        <Select
          className="w-40"
          aria-label="State"
          placeholder="Any state"
          options={DISTRIBUTOR_TASK_STATES.map((s) => ({ value: s, label: DISTRIBUTOR_TASK_STATE_LABEL[s] }))}
          value={f.state}
          onChange={(e) => setFilter({ state: e.target.value })}
        />
        {can('distributors:list') && (
          <DistributorPicker className="w-64" value={f.distributorId ?? ''} onChange={(distributorId) => setFilter({ distributorId })} />
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label="Due" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        {(can('locations:list') || f.villageId) && (
          <VillageFilter
            value={f.villageId ?? ''}
            label={knownVillage}
            onChange={(villageId, name) => {
              setVillageName(name);
              setFilter({ villageId });
            }}
          />
        )}
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
        {can('distributor_tasks:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Due"
              onExport={(format) => runExport(() => distributorTasksApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>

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
        rowClassName={(t) => (t.state === 'CANCELLED' ? 'text-slate-500' : undefined)}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No tasks found' : 'No distributor tasks yet'}
        emptyText={
          rangeBad
            ? `Due: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Tasks you create for distributors appear here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <DistributorTaskFormModal
        open={creating}
        task={null}
        onClose={() => setCreating(false)}
        onSaved={(taskId) => {
          // Page 1 in the default newest-first order, so the new task is the top row.
          setParams({ page: 1, ...NEWEST_FIRST });
          changed();
          if (canView) setOpenId(taskId);
        }}
      />
      <DistributorTaskDetailModal taskId={openId} distributorId={distributorId} onClose={closeTask} onChanged={changed} />
    </>
  );
}
