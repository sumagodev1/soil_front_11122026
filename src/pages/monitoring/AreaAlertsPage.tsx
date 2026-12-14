import { useMemo, useState } from 'react';
import {
  AREA_ALERT_REVIEW_LABEL,
  AREA_ALERT_TYPE_LABEL,
  AREA_ALERT_TYPES,
  areaAlertsApi,
  type AreaAlert,
  type AreaAlertCounts,
  type AreaAlertReviewStatus,
} from '@/api/monitoring.api';
import { tiersApi } from '@/api/tiers.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { AreaAlertDetailModal } from './AreaAlertDetailModal';
import { AlertDistributorFilter, areaAlertColumns, NO_AREA_ALERT_ACCESS, REVIEW_NOTE } from './areaAlertParts';

const FILTERS = ['type', 'reviewStatus', 'distributorId', 'tierId', 'locationId', 'from', 'to'] as const;
const REVIEW_STATUSES: AreaAlertReviewStatus[] = ['NEW', 'REVIEWED'];

/** Count chips = quick filters: each sets one filter (a second click clears it). */
interface Chip {
  id: string;
  label: string;
  key: 'reviewStatus' | 'type';
  value: string;
  count: (c: AreaAlertCounts) => string;
  hint?: string;
}
const CHIPS: Chip[] = [
  { id: 'new', label: 'New', key: 'reviewStatus', value: 'NEW', count: (c) => String(c.new) },
  { id: 'reviewed', label: 'Reviewed', key: 'reviewStatus', value: 'REVIEWED', count: (c) => String(c.reviewed) },
  ...AREA_ALERT_TYPES.map<Chip>((t) => ({
    id: t,
    label: AREA_ALERT_TYPE_LABEL[t],
    key: 'type',
    value: t,
    count: (c) => `${c.byType[t]?.new ?? 0} / ${c.byType[t]?.total ?? 0}`,
    hint: 'new / total',
  })),
];

/**
 * Monitoring → Area Alerts (DA13, Admin Panel §8.5): farmer sales outside the selling Distributor's assigned areas, sales
 * whose area could not be verified, and cross-area pairs (two Distributors selling in each other's areas). Counts (quick
 * filters); filters: type (several), review status, Distributor (either party, distributors:list), role (tiers:list), area
 * (the farmer's village, locations:list), sale date, search. Export (area_alerts:export); Open (area_alerts:view);
 * `?open=<alertId>` (the notification bell) opens the alert.
 */
export function AreaAlertsPage() {
  const { can } = useCan();
  const canView = can('area_alerts:view');
  const list = useListQuery<AreaAlert>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal): Promise<ListResult<AreaAlert>> =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : areaAlertsApi.list(q, signal),
    defaultSort: { sortBy: 'saleAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const counts = useAsync(() => areaAlertsApi.counts(), []);
  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  const [locationKey, setLocationKey] = useState(0);
  const { openId, setOpenId, close } = useOpenParam(canView, NO_AREA_ALERT_ACCESS);

  const changed = () => {
    reload();
    void counts.reload();
  };
  const columns = useMemo(() => areaAlertColumns({ onOpen: canView ? setOpenId : undefined }), [canView, setOpenId]);
  const c = counts.data;
  const filtered = list.hasFilters([]);
  const types = parseList(f.type, AREA_ALERT_TYPES);

  return (
    <>
      <PageHeader
        title="Area Alerts"
        description={`Farmer sales outside the Distributor's assigned areas, sales whose area could not be verified, and cross-area sales. ${REVIEW_NOTE}`}
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Alert counts">
        {CHIPS.map((chip) => {
          const on = chip.key === 'type' ? types.length === 1 && types[0] === chip.value : f[chip.key] === chip.value;
          return (
            <button
              key={chip.id}
              type="button"
              aria-pressed={on}
              title={chip.hint}
              onClick={() => setFilter({ [chip.key]: on ? '' : chip.value })}
              className={cn(
                'rounded-xl border px-4 py-2 text-left',
                on ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <span className="block text-xs text-slate-500">
                {chip.label}
                {chip.hint && <span className="sr-only"> ({chip.hint})</span>}
              </span>
              <span className="block text-lg font-semibold text-slate-900 tabular-nums">{c ? chip.count(c) : '—'}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Alert type"
          allLabel="All types"
          values={AREA_ALERT_TYPES}
          labels={AREA_ALERT_TYPE_LABEL}
          selected={types}
          onChange={(next) => setFilter({ type: next.join(',') })}
        />
        <Select
          className="w-44"
          aria-label="Review status"
          placeholder="Any review status"
          options={REVIEW_STATUSES.map((s) => ({ value: s, label: AREA_ALERT_REVIEW_LABEL[s] }))}
          value={f.reviewStatus}
          onChange={(e) => setFilter({ reviewStatus: e.target.value })}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search sale no, bill no, distributor or farmer"
        />
        <AlertDistributorFilter
          enabled={can('distributors:list')}
          value={f.distributorId ?? ''}
          onChange={(distributorId) => setFilter({ distributorId })}
        />
        {can('tiers:list') && (
          <Select
            searchable
            className="w-44"
            aria-label="Role"
            placeholder="All roles"
            options={[
              ...(tiers.data ?? []).map((t) => ({ value: t.id, label: t.name })),
              ...(f.tierId && !tiers.data?.some((t) => t.id === f.tierId) ? [{ value: f.tierId, label: 'Chosen role' }] : []),
            ]}
            value={f.tierId}
            onChange={(e) => setFilter({ tierId: e.target.value })}
          />
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label="Sale date" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton
          active={filtered}
          onClick={() => {
            list.clearFilters([]);
            setLocationKey((k) => k + 1);
          }}
        />
        {can('area_alerts:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Sale date"
              onExport={(format) => runExport(() => areaAlertsApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (r) => setOpenId(r.id) : undefined}
        rowClassName={(r) => (r.reviewStatus === 'REVIEWED' ? 'text-slate-500' : undefined)}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No alerts found' : 'No area alerts'}
        emptyText={
          rangeBad
            ? `Sale date: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Farmer sales outside a Distributor’s assigned areas appear here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <AreaAlertDetailModal alertId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
