import { useMemo } from 'react';
import { distributorQueriesApi, type DistributorQuery, type QueryStatus } from '@/api/support.api';
import { mastersApi } from '@/api/masters.api';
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
import { formatDateTime, timeAgo } from '@/lib/format';
import { BAD_RANGE_MESSAGE, badRange, DateRange, parseList } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from './DistributorPicker';
import { QUERY_STATUS_LABEL, QUERY_STATUSES, QueryDetailModal, QueryStatusBadge } from './QueryDetailModal';
import { NO_QUERY_ACCESS, useOpenParam } from './ticketParts';

const FILTERS = ['status', 'categoryId', 'distributorId', 'from', 'to'] as const;
/** The server's default when no status is sent: the queries still in play. Kept out of the URL. */
const DEFAULT_STATUSES: QueryStatus[] = ['OPEN', 'REPLIED'];
const DEFAULT_STATUS = DEFAULT_STATUSES.join(',');

/** The chosen statuses: the URL's comma list, or the default pair when none is set. */
const statusesOf = (raw: string | undefined): QueryStatus[] => {
  const list = parseList(raw, QUERY_STATUSES);
  return list.length ? list : DEFAULT_STATUSES;
};
/** The URL value for a choice: the default pair is left out of the URL. */
const statusParam = (list: QueryStatus[]) => {
  const canonical = QUERY_STATUSES.filter((s) => list.includes(s)).join(',');
  return canonical === DEFAULT_STATUS ? '' : canonical;
};

/**
 * Support → Distributor Queries (Admin Panel §8.9, DA30): queries raised from the Distributor App
 * → read, reply (with an optional attachment), close. Opens with Open + Replied, latest message first.
 * Needs distributor_queries:list; the detail distributor_queries:view; reply :create; close :edit.
 * `?open=<queryId>` (from the notification bell) opens that query on load (with :view; otherwise a
 * "no access" toast and the parameter is removed). The Distributor filter (distributors:list) searches
 * every distributor, whatever its account status.
 */
export function DistributorQueriesPage() {
  const { can } = useCan();
  const list = useListQuery<DistributorQuery>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 400).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : distributorQueriesApi.list({ status: DEFAULT_STATUS, ...q }, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const statuses = statusesOf(f.status);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const setStatuses = (next: QueryStatus[]) => setFilter({ status: statusParam(next) });
  const canView = can('distributor_queries:view');
  const rangeBad = badRange(f.from, f.to);

  const counts = useAsync(() => distributorQueriesApi.counts(), []);
  const categories = useAsync(() => mastersApi.list('distributor_query_category'), [], can('masters:list'));

  // ?open=<queryId> opens the query (again when the bell points at another one while this page is open).
  const { openId: queryId, setOpenId: setQueryId, close: closeQuery } = useOpenParam(canView, NO_QUERY_ACCESS);
  const changed = () => {
    reload();
    void counts.reload();
  };

  const columns = useMemo<Column<DistributorQuery>[]>(
    () => [
      {
        key: 'queryNo',
        header: 'Query',
        sortKey: 'createdAt',
        cell: (q) => (
          <div className="min-w-36">
            <p className="font-mono text-sm text-slate-900">{q.queryNo}</p>
            <p className="text-xs text-slate-500" title={formatDateTime(q.createdAt)}>
              Raised {timeAgo(q.createdAt)}
            </p>
          </div>
        ),
      },
      {
        key: 'distributor',
        header: 'Distributor',
        cell: (q) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{q.distributor.businessName}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{q.distributor.code}</span>
              {q.distributor.tier ? ` · ${q.distributor.tier}` : ''}
            </p>
          </div>
        ),
      },
      { key: 'category', header: 'Category', cell: (q) => <span className="text-sm">{q.category.name}</span> },
      {
        key: 'subject',
        header: 'Subject',
        cell: (q) => (
          <p className="line-clamp-2 max-w-72 text-sm text-slate-800" title={q.subject}>
            {q.subject}
          </p>
        ),
      },
      { key: 'status', header: 'Status', cell: (q) => <QueryStatusBadge status={q.status} /> },
      {
        key: 'lastMessageAt',
        header: 'Last message',
        sortKey: 'lastMessageAt',
        cell: (q) => (
          <div className="whitespace-nowrap">
            <p className="text-sm text-slate-700">{q.lastMessageBy === 'ADMIN' ? 'Admin' : 'Distributor'}</p>
            <p className="text-xs text-slate-500" title={formatDateTime(q.lastMessageAt)}>
              {timeAgo(q.lastMessageAt)}
            </p>
          </div>
        ),
      },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (q: DistributorQuery) => (
                // A real button so keyboard and screen-reader users can open the query (the row click is mouse-only).
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open query ${q.queryNo}`}
                  onClick={() => setQueryId(q.id)}
                >
                  Open
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canView, setQueryId],
  );

  const c = counts.data;
  const chips: { status: QueryStatus; count: number | undefined }[] = [
    { status: 'OPEN', count: c?.open },
    { status: 'REPLIED', count: c?.replied },
    { status: 'CLOSED', count: c?.closed },
  ];
  const only = (s: QueryStatus) => statuses.length === 1 && statuses[0] === s;

  return (
    <>
      <PageHeader
        title="Distributor Queries"
        description="Queries raised by distributors from the Distributor App. Reply to the distributor, then close the query once it is answered."
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Query counts">
        {chips.map(({ status, count }) => (
          <button
            key={status}
            type="button"
            aria-pressed={only(status)}
            onClick={() => setStatuses([status])}
            className={cn(
              'rounded-xl border px-4 py-2 text-left',
              only(status) ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
            )}
          >
            <span className="block text-xs text-slate-500">{QUERY_STATUS_LABEL[status]}</span>
            <span className="block text-lg font-semibold text-slate-900 tabular-nums">{count ?? '—'}</span>
          </button>
        ))}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Status">
          {QUERY_STATUSES.map((s) => {
            const on = statuses.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                // At least one status stays chosen.
                onClick={() => (on ? statuses.length > 1 && setStatuses(statuses.filter((x) => x !== s)) : setStatuses([...statuses, s]))}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm',
                  on ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
                )}
              >
                {QUERY_STATUS_LABEL[s]}
              </button>
            );
          })}
        </div>
        {can('masters:list') && (
          <Select
            searchable
            className="w-48"
            aria-label="Category"
            placeholder="All categories"
            options={[
              ...(categories.data ?? []).map((m) => ({ value: m.id, label: m.isActive ? m.name : `${m.name} (inactive)` })),
              ...(f.categoryId && !categories.data?.some((m) => m.id === f.categoryId)
                ? [{ value: f.categoryId, label: 'Chosen category' }]
                : []),
            ]}
            value={f.categoryId}
            onChange={(e) => setFilter({ categoryId: e.target.value })}
          />
        )}
        {can('distributors:list') && (
          <DistributorPicker
            className="w-64"
            value={f.distributorId ?? ''}
            // The filtered rows name the chosen distributor when it came from the URL.
            knownLabel={rows.find((q) => q.distributor.id === f.distributorId)?.distributor}
            onChange={(distributorId) => setFilter({ distributorId })}
          />
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search query no, subject or distributor"
        />
        <DateRange label="Raised" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(q) => q.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (q) => setQueryId(q.id) : undefined}
        rowClassName={(q) => (q.status === 'CLOSED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No queries found' : 'No open queries'}
        emptyText={
          rangeBad
            ? `Raised: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Every distributor query has been answered.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <QueryDetailModal queryId={queryId} onClose={closeQuery} onChanged={changed} />
    </>
  );
}
