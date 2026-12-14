import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { criticalFarmersApi, type CriticalFarmer, type CriticalFarmerCounts } from '@/api/officerOps.api';
import type { FarmerPriority } from '@/api/visits.api';
import { Button } from '@/components/common/Button';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { CriticalFarmerDetailModal } from './CriticalFarmerDetailModal';
import { CriticalFarmerFormModal } from './CriticalFarmerFormModal';
import { criticalFarmerColumns, PriorityOfficerFilter } from './criticalFarmerParts';
import { FOLLOW_UP_STATUS_LABEL, FOLLOW_UP_STATUSES, NO_CRITICAL_FARMER_ACCESS, NO_OFFICER, PRIORITY_LABEL } from './visitParts';

/** Default list order: the most recently marked farmer first. */
const NEWEST_FIRST = { sortBy: 'markedAt', sortOrder: 'desc' } as const;
const FILTERS = ['priority', 'followUpStatus', 'officerId', 'locationId', 'from', 'to'] as const;
const PRIORITY_FILTER: FarmerPriority[] = ['CRITICAL', 'HIGH', 'NORMAL'];

/** Count chips = quick filters: each sets one filter (a second click clears it). */
const CHIPS: { label: string; count: keyof CriticalFarmerCounts; key: (typeof FILTERS)[number]; value: string }[] = [
  { label: PRIORITY_LABEL.CRITICAL, count: 'critical', key: 'priority', value: 'CRITICAL' },
  { label: PRIORITY_LABEL.HIGH, count: 'high', key: 'priority', value: 'HIGH' },
  { label: FOLLOW_UP_STATUS_LABEL.PENDING, count: 'pending', key: 'followUpStatus', value: 'PENDING' },
  { label: FOLLOW_UP_STATUS_LABEL.FOLLOW_UP_DONE, count: 'followUpDone', key: 'followUpStatus', value: 'FOLLOW_UP_DONE' },
  { label: FOLLOW_UP_STATUS_LABEL.RESOLVED, count: 'resolved', key: 'followUpStatus', value: 'RESOLVED' },
  { label: NO_OFFICER, count: 'noOfficer', key: 'officerId', value: 'none' },
];

/**
 * Field Work → Critical Farmers (Admin Panel §9.8 A13): farmers marked High Priority or Critical for Officer
 * follow-up. Counts (quick filters); filters: priority (default High + Critical), follow-up status, Officer (incl. "No
 * Officer assigned"), area (locations:list), marked date, search. Mark Priority (critical_farmers:create), Export
 * (critical_farmers:export), Open (critical_farmers:view); `?open=<farmerId>` opens the record.
 */
export function CriticalFarmersPage() {
  const { can } = useCan();
  const canView = can('critical_farmers:view');
  const list = useListQuery<CriticalFarmer>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal): Promise<ListResult<CriticalFarmer>> =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : criticalFarmersApi.list(q, signal),
    defaultSort: NEWEST_FIRST,
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const counts = useAsync(() => criticalFarmersApi.counts(), []);
  const [locationKey, setLocationKey] = useState(0);
  const [marking, setMarking] = useState(false);
  const { openId, setOpenId, close } = useOpenParam(canView, NO_CRITICAL_FARMER_ACCESS);

  const changed = () => {
    reload();
    void counts.reload();
  };
  const columns = useMemo(() => criticalFarmerColumns({ onOpen: canView ? setOpenId : undefined }), [canView, setOpenId]);
  const c = counts.data;
  const filtered = list.hasFilters([]);

  return (
    <>
      <PageHeader
        title="Critical Farmers"
        description="Farmers marked High Priority or Critical for follow-up by their Officer. The responsible Officer is always the farmer's current Officer."
        actions={
          can('critical_farmers:create') ? (
            <Button onClick={() => setMarking(true)}>
              <Plus className="size-4" /> Mark priority
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Priority counts">
        {CHIPS.map((chip) => {
          const on = f[chip.key] === chip.value;
          return (
            <button
              key={chip.count}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter({ [chip.key]: on ? '' : chip.value })}
              className={cn(
                'rounded-xl border px-4 py-2 text-left',
                on ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <span className="block text-xs text-slate-500">{chip.label}</span>
              <span className="block text-lg font-semibold text-slate-900 tabular-nums">{c ? c[chip.count] : '—'}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Priority"
          allLabel="High + Critical"
          values={PRIORITY_FILTER}
          labels={PRIORITY_LABEL}
          selected={parseList(f.priority, PRIORITY_FILTER)}
          onChange={(next) => setFilter({ priority: next.join(',') })}
        />
        <MultiToggle
          label="Follow-up status"
          allLabel="Any status"
          values={FOLLOW_UP_STATUSES}
          labels={FOLLOW_UP_STATUS_LABEL}
          selected={parseList(f.followUpStatus, FOLLOW_UP_STATUSES)}
          onChange={(next) => setFilter({ followUpStatus: next.join(',') })}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search farmer name, Farmer ID or mobile"
        />
        <PriorityOfficerFilter value={f.officerId ?? ''} onChange={(officerId) => setFilter({ officerId })} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label="Marked" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton
          active={filtered}
          onClick={() => {
            list.clearFilters([]);
            setLocationKey((k) => k + 1);
          }}
        />
        {can('critical_farmers:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Marked"
              onExport={(format) => runExport(() => criticalFarmersApi.export(exportQuery(params), format))}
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
        rowKey={(r) => r.farmerId}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (r) => setOpenId(r.farmerId) : undefined}
        rowClassName={(r) => (r.followUpStatus === 'RESOLVED' || r.priority === 'NORMAL' ? 'text-slate-500' : undefined)}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No farmers found' : 'No farmers marked yet'}
        emptyText={
          rangeBad
            ? `Marked: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Farmers marked High Priority or Critical appear here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <CriticalFarmerFormModal
        open={marking}
        current={null}
        onClose={() => setMarking(false)}
        onSaved={(detail) => {
          // Page 1 in the default newest-first order, so the newly marked farmer is the top row.
          setParams({ page: 1, ...NEWEST_FIRST });
          changed();
          if (canView) setOpenId(detail.farmerId);
        }}
      />
      <CriticalFarmerDetailModal farmerId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
