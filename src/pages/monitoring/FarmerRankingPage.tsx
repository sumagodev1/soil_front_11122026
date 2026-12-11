import { useMemo, useState } from 'react';
import {
  farmerRankingApi,
  RANKING_BY_LABEL,
  RANKING_PERIOD_LABEL,
  RANKING_PERIODS,
  type RankingBy,
  type RankingPeriod,
  type RankingRow,
} from '@/api/monitoring.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { AlertDistributorFilter } from './areaAlertParts';
import { RANKING_RULES_NOTE, rankingColumns, RankingOfficerFilter } from './rankingParts';

const FILTERS = ['by', 'period', 'from', 'to', 'locationId', 'officerId', 'distributorId'] as const;
const DEFAULT_PERIOD: RankingPeriod = 'last30';
const BYS: RankingBy[] = ['visits', 'time'];
const CHOOSE_RANGE = 'Choose a date range.';

const asBy = (v: unknown): RankingBy => (v === 'time' ? 'time' : 'visits');
const asPeriod = (v: unknown): RankingPeriod => (RANKING_PERIODS.includes(v as RankingPeriod) ? (v as RankingPeriod) : DEFAULT_PERIOD);

/** Why no request can be sent for these filters (custom range incomplete / inverted), or null. */
function rangeProblem(period: RankingPeriod, from: string | undefined, to: string | undefined): string | null {
  if (period !== 'custom') return null;
  if (!from || !to) return CHOOSE_RANGE;
  if (badRange(from, to)) return `Custom range: ${BAD_RANGE_MESSAGE.toLowerCase()}.`;
  return null;
}

/** The ranking query: explicit `by` / `period`, the custom dates only with a custom period, no sort (rows come in rank order). */
function rankingQuery(q: Record<string, string | number>) {
  const { sortBy, sortOrder, ...rest } = q;
  void sortBy;
  void sortOrder;
  const period = asPeriod(rest.period);
  const query: Record<string, string | number> = { ...rest, by: asBy(rest.by), period };
  if (period !== 'custom') {
    delete query.from;
    delete query.to;
  }
  return query;
}

/**
 * Monitoring → Farmer Ranking (Admin Panel §6.9): Most Frequent Visitors / Maximum Time Spent in the Farmer App (`?by=`),
 * for a period (default Last 30 Days; Custom range needs both dates), filtered by area (locations:list), Officer
 * (officers:list) and Distributor (distributors:list). Equal values share a rank. Export (farmer_ranking:export).
 */
export function FarmerRankingPage() {
  const { can } = useCan();
  const list = useListQuery<RankingRow>({
    fetcher: (q, signal): Promise<ListResult<RankingRow>> => {
      const query = rankingQuery(q);
      return rangeProblem(asPeriod(query.period), q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : farmerRankingApi.list(query, signal);
    },
    defaultSort: { sortBy: 'rank', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const by = asBy(f.by);
  const period = asPeriod(f.period);
  const problem = rangeProblem(period, f.from, f.to);
  const [locationKey, setLocationKey] = useState(0);
  const canViewFarmer = can('farmers:view');
  const columns = useMemo(() => rankingColumns({ by, canViewFarmer }), [by, canViewFarmer]);
  const filtered = list.hasFilters(['by']);

  return (
    <>
      <PageHeader
        title="Farmer Ranking"
        description="Farmers who use the Farmer App most often and longest. Rankings are for the Admin Panel only."
      />
      <Tabs<RankingBy>
        items={BYS.map((b) => ({ value: b, label: RANKING_BY_LABEL[b] }))}
        value={by}
        onChange={(next) => setFilter({ by: next })}
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Select
          className="w-44"
          aria-label="Period"
          options={RANKING_PERIODS.map((p) => ({ value: p, label: RANKING_PERIOD_LABEL[p] }))}
          value={period}
          onChange={(e) => {
            const next = asPeriod(e.target.value);
            setFilter({ period: next === DEFAULT_PERIOD ? '' : next, ...(next === 'custom' ? {} : { from: '', to: '' }) });
          }}
        />
        {period === 'custom' && (
          <DateRange label="Custom range" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        )}
        {period === 'custom' && problem === CHOOSE_RANGE && (
          <p className="text-xs text-amber-700" role="status">
            {CHOOSE_RANGE}
          </p>
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <RankingOfficerFilter enabled={can('officers:list')} value={f.officerId ?? ''} onChange={(officerId) => setFilter({ officerId })} />
        <AlertDistributorFilter
          enabled={can('distributors:list')}
          value={f.distributorId ?? ''}
          onChange={(distributorId) => setFilter({ distributorId })}
        />
        <ResetFiltersButton
          active={filtered}
          onClick={() => {
            list.clearFilters(['by']);
            setLocationKey((k) => k + 1);
          }}
        />
        {can('farmer_ranking:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={!!problem}
              rangeLabel="Custom range"
              onExport={(format) => {
                const query = rankingQuery({ ...f });
                for (const [k, v] of Object.entries(query)) if (v === '') delete query[k];
                return runExport(() => farmerRankingApi.export(query, format));
              }}
            />
          </div>
        )}
      </div>
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}
      <p className="mb-4 text-xs text-slate-500">{RANKING_RULES_NOTE}</p>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.farmer.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        emptyTitle={problem ? 'Check the dates' : 'No app usage in this period.'}
        emptyText={problem ?? (filtered ? 'Try a different period or filter.' : 'Farmers appear here once they use the Farmer App.')}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}
