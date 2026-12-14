import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import {
  distributorVisitRequestsApi,
  farmerVisitRequestsApi,
  farmVisitsApi,
  type DistributorVisitRequest,
  type FarmerVisitRequest,
  type FarmVisit,
  type FarmVisitCounts,
  type FarmVisitOptions,
} from '@/api/visits.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { addDays, todayIst } from '@/pages/profiles/farmer/farmerParts';
import { BAD_RANGE_MESSAGE, badRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { DistributorVisitRequestDetailModal } from './DistributorVisitRequestDetailModal';
import { FarmerVisitRequestDetailModal } from './FarmerVisitRequestDetailModal';
import { FarmVisitDetailModal } from './FarmVisitDetailModal';
import {
  distributorRequestColumns,
  farmerRequestColumns,
  FreeOfCostNote,
  farmVisitColumns,
  namedOptions,
  useLinkParam,
  VisitFilterBar,
} from './farmVisitParts';
import {
  DISTRIBUTOR_REQUEST_STATUS_LABEL,
  DISTRIBUTOR_REQUEST_STATUSES,
  FARMER_VISIT_STATUS_LABEL,
  FARMER_VISIT_STATUSES,
  LOCATION_FLAG_LABEL,
  LOCATION_FLAGS,
  NO_FARM_VISIT_ACCESS,
  NO_VISIT_REQUEST_ACCESS,
} from './visitParts';

type Tab = 'visits' | 'farmer-requests' | 'distributor-requests';
const TABS: readonly Tab[] = ['visits', 'farmer-requests', 'distributor-requests'];

/** Count chips: each opens its tab with the matching filters (replacing the current ones). */
interface Chip {
  label: string;
  value: (c: FarmVisitCounts) => number;
  tab: Tab;
  filters: () => Record<string, string>;
}
const CHIPS: Chip[] = [
  { label: 'Visits today', value: (c) => c.visitsToday, tab: 'visits', filters: () => ({ from: todayIst(), to: todayIst() }) },
  {
    label: 'Location mismatches today',
    value: (c) => c.mismatchesToday,
    tab: 'visits',
    filters: () => ({ locationFlag: 'LOCATION_MISMATCH', from: todayIst(), to: todayIst() }),
  },
  {
    label: 'Mismatches, last 7 days',
    value: (c) => c.mismatchesLast7Days,
    tab: 'visits',
    filters: () => ({ locationFlag: 'LOCATION_MISMATCH', from: addDays(todayIst(), -6), to: todayIst() }),
  },
  { label: 'Scheduled requests', value: (c) => c.scheduledRequests, tab: 'farmer-requests', filters: () => ({ status: 'SCHEDULED' }) },
  {
    label: 'Not completed requests',
    value: (c) => c.notCompletedRequests,
    tab: 'farmer-requests',
    filters: () => ({ status: 'NOT_COMPLETED' }),
  },
  {
    label: 'Pending distributor requests',
    value: (c) => c.pendingDistributorRequests,
    tab: 'distributor-requests',
    filters: () => ({ status: 'PENDING' }),
  },
];

/** The modal parameters of the visit screens (kept when filters change; dropped when the tab changes). */
function useVisitDialogs() {
  const { can } = useCan();
  const canView = can('farm_visits:view');
  const visit = useLinkParam('open', canView, NO_FARM_VISIT_ACCESS);
  const request = useLinkParam('request', canView, NO_VISIT_REQUEST_ACCESS);
  return { canView, visit, request };
}

function CountChips({ counts, chips, onPick }: { counts: FarmVisitCounts | null; chips: Chip[]; onPick: (chip: Chip) => void }) {
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Visit counts">
      {chips.map((chip) => (
        <button
          key={chip.label}
          type="button"
          onClick={() => onPick(chip)}
          className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-left hover:bg-slate-50"
        >
          <span className="block text-xs text-slate-500">{chip.label}</span>
          <span className="block text-lg font-semibold text-slate-900 tabular-nums">{counts ? chip.value(counts) : '—'}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Field Work → Farm Visits & Visit Requests (Admin Panel §8.8 DA24; view-only for admins): counts (chips open the
 * matching list), tabs Farm Visits | Farmer Visit Requests | Distributor Visit Requests (`?tab=visits|farmer-requests|
 * distributor-requests`), each with its filters (date range, Distributor, role, area, status / Location flag / purpose)
 * and Export (farm_visits:export). `?open=<visitId>` opens a visit, `?request=<id>` a farmer visit request and
 * `?visitRequest=<id>` a Distributor visit request (farm_visits:view).
 */
export function FarmVisitsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab') as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) ? raw : 'visits';
  const { canView, visit, request } = useVisitDialogs();
  const visitRequest = useLinkParam('visitRequest', canView, NO_VISIT_REQUEST_ACCESS);
  const counts = useAsync(() => farmVisitsApi.counts(), []);
  const options = useAsync(() => farmVisitsApi.options(), []);

  /** Another tab starts with its own (empty) filters. */
  const showTab = (t: Tab, filters: Record<string, string> = {}) =>
    setParams(new URLSearchParams({ ...(t === 'visits' ? {} : { tab: t }), ...filters }));

  return (
    <>
      <PageHeader
        title="Farm Visits & Visit Requests"
        description="Distributor farm visits with their location check, farmer visit requests and Distributor visit requests to seniors. View only."
      />
      <CountChips counts={counts.data} chips={CHIPS} onPick={(chip) => showTab(chip.tab, chip.filters())} />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => showTab(t)}
        items={[
          { value: 'visits', label: 'Farm Visits' },
          { value: 'farmer-requests', label: 'Farmer Visit Requests' },
          { value: 'distributor-requests', label: 'Distributor Visit Requests' },
        ]}
      />
      {tab === 'visits' && <VisitsList options={options.data} onOpen={canView ? visit.setOpenId : undefined} />}
      {tab === 'farmer-requests' && <FarmerRequestsList options={options.data} onOpen={canView ? request.setOpenId : undefined} />}
      {tab === 'distributor-requests' && (
        <DistributorRequestsList options={options.data} onOpen={canView ? visitRequest.setOpenId : undefined} />
      )}

      <FarmVisitDetailModal visitId={visit.openId} onClose={visit.close} />
      <FarmerVisitRequestDetailModal requestId={request.openId} onClose={request.close} />
      <DistributorVisitRequestDetailModal requestId={visitRequest.openId} onClose={visitRequest.close} />
    </>
  );
}

/**
 * Profiles → Farmer Visit Requests (/profiles/farmer-visit-requests, farm_visits:list; Admin Panel §6.6): the Farmer
 * Visit Requests tab of DA24 on its own, with the request counts. `?request=<id>` opens a request and `?open=<visitId>`
 * a farm visit (farm_visits:view).
 */
export function FarmerVisitRequestsPage() {
  const [, setParams] = useSearchParams();
  const { canView, visit, request } = useVisitDialogs();
  const counts = useAsync(() => farmVisitsApi.counts(), []);
  const options = useAsync(() => farmVisitsApi.options(), []);
  const chips = CHIPS.filter((c) => c.tab === 'farmer-requests');
  return (
    <>
      <PageHeader
        title="Farmer Visit Requests"
        description="Farm visits farmers scheduled with their Distributor in the Farmer App. View only."
      />
      <CountChips counts={counts.data} chips={chips} onPick={(chip) => setParams(new URLSearchParams(chip.filters()))} />
      <FarmerRequestsList options={options.data} onOpen={canView ? request.setOpenId : undefined} />
      <FarmVisitDetailModal visitId={visit.openId} onClose={visit.close} />
      <FarmerVisitRequestDetailModal requestId={request.openId} onClose={request.close} />
    </>
  );
}

// ── Tabs ────────────────────────────────────────────────────────────────────

const noRequestOnBadRange =
  <T,>(fetch: (q: Record<string, string | number>, signal: AbortSignal) => Promise<ListResult<T>>) =>
  (q: Record<string, string | number>, signal: AbortSignal): Promise<ListResult<T>> =>
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : fetch(q, signal);

function emptyState(rangeBad: boolean, filtered: boolean, dateLabel: string, none: string, noneText: string) {
  return {
    emptyTitle: rangeBad ? 'Check the dates' : filtered ? 'Nothing found' : none,
    emptyText: rangeBad ? `${dateLabel}: ${BAD_RANGE_MESSAGE.toLowerCase()}.` : filtered ? 'Try a different search or filter.' : noneText,
  };
}

const VISIT_FILTERS = ['distributorId', 'tierId', 'locationId', 'purposeId', 'locationFlag', 'from', 'to'] as const;

function VisitsList({ options, onOpen }: { options: FarmVisitOptions | null; onOpen?: (id: string) => void }) {
  const { can } = useCan();
  const list = useListQuery<FarmVisit>({
    fetcher: noRequestOnBadRange(farmVisitsApi.list),
    defaultSort: { sortBy: 'visitedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: VISIT_FILTERS,
  });
  const { params, setParams, rows } = list;
  const f = params.filters;
  const columns = useMemo(() => farmVisitColumns({ onOpen }), [onOpen]);
  const rangeBad = badRange(f.from, f.to);
  return (
    <>
      <VisitFilterBar
        list={list}
        searchPlaceholder="Search farmer, Farmer ID, mobile or distributor"
        dateLabel="Visited"
        tiers={options?.tiers ?? null}
        knownDistributor={rows.find((v) => v.distributor.id === f.distributorId)?.distributor}
        onExport={can('farm_visits:export') ? farmVisitsApi.export : undefined}
      >
        <Select
          className="w-48"
          aria-label="Purpose"
          placeholder="All purposes"
          options={namedOptions(options?.purposes, f.purposeId, 'Chosen purpose')}
          value={f.purposeId}
          onChange={(e) => setParams({ filters: { purposeId: e.target.value } })}
        />
        <Select
          className="w-44"
          aria-label="Location flag"
          placeholder="Any location flag"
          options={LOCATION_FLAGS.map((flag) => ({ value: flag, label: LOCATION_FLAG_LABEL[flag] }))}
          value={f.locationFlag}
          onChange={(e) => setParams({ filters: { locationFlag: e.target.value } })}
        />
      </VisitFilterBar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(v) => v.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={onOpen ? (v) => onOpen(v.id) : undefined}
        rowClassName={(v) => (v.locationFlag === 'LOCATION_MISMATCH' ? 'bg-amber-50/40' : undefined)}
        {...emptyState(
          rangeBad,
          list.hasFilters([]),
          'Visited',
          'No farm visits yet',
          'Visits Distributors record in their app appear here.',
        )}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}

const REQUEST_FILTERS = ['distributorId', 'tierId', 'locationId', 'status', 'from', 'to'] as const;

function FarmerRequestsList({ options, onOpen }: { options: FarmVisitOptions | null; onOpen?: (id: string) => void }) {
  const { can } = useCan();
  const list = useListQuery<FarmerVisitRequest>({
    fetcher: noRequestOnBadRange(farmerVisitRequestsApi.list),
    // Newest request first (scheduledOn = when the farmer scheduled it).
    defaultSort: { sortBy: 'scheduledOn', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: REQUEST_FILTERS,
  });
  const { params, setParams, rows } = list;
  const f = params.filters;
  const columns = useMemo(() => farmerRequestColumns({ onOpen }), [onOpen]);
  const rangeBad = badRange(f.from, f.to);
  return (
    <>
      <div className="mb-4">
        <FreeOfCostNote />
      </div>
      <VisitFilterBar
        list={list}
        searchPlaceholder="Search farmer, Farmer ID, mobile or distributor"
        dateLabel="Visit date"
        tiers={options?.tiers ?? null}
        knownDistributor={rows.find((r) => r.distributor.id === f.distributorId)?.distributor}
        onExport={can('farm_visits:export') ? farmerVisitRequestsApi.export : undefined}
        top={
          <MultiToggle
            label="Request status"
            values={FARMER_VISIT_STATUSES}
            labels={FARMER_VISIT_STATUS_LABEL}
            selected={parseList(f.status, FARMER_VISIT_STATUSES)}
            onChange={(next) => setParams({ filters: { status: next.join(',') } })}
          />
        }
      />
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={onOpen ? (r) => onOpen(r.id) : undefined}
        rowClassName={(r) => (r.status === 'CANCELLED' ? 'text-slate-500' : undefined)}
        {...emptyState(
          rangeBad,
          list.hasFilters([]),
          'Visit date',
          'No farmer visit requests yet',
          'Visits farmers schedule in the Farmer App appear here.',
        )}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}

const SENIOR_FILTERS = ['distributorId', 'purposeId', 'status', 'locationId', 'from', 'to'] as const;

function DistributorRequestsList({ options, onOpen }: { options: FarmVisitOptions | null; onOpen?: (id: string) => void }) {
  const { can } = useCan();
  const list = useListQuery<DistributorVisitRequest>({
    fetcher: noRequestOnBadRange(distributorVisitRequestsApi.list),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: SENIOR_FILTERS,
  });
  const { params, setParams, rows } = list;
  const f = params.filters;
  const columns = useMemo(() => distributorRequestColumns({ onOpen }), [onOpen]);
  const rangeBad = badRange(f.from, f.to);
  const known = rows.flatMap((r) => [r.requester, r.recipient]).find((d) => d.id === f.distributorId);
  return (
    <>
      <VisitFilterBar
        list={list}
        searchPlaceholder="Search requester or senior name or code"
        dateLabel="Preferred date"
        knownDistributor={known}
        onExport={can('farm_visits:export') ? distributorVisitRequestsApi.export : undefined}
        top={
          <MultiToggle
            label="Request status"
            values={DISTRIBUTOR_REQUEST_STATUSES}
            labels={DISTRIBUTOR_REQUEST_STATUS_LABEL}
            selected={parseList(f.status, DISTRIBUTOR_REQUEST_STATUSES)}
            onChange={(next) => setParams({ filters: { status: next.join(',') } })}
          />
        }
      >
        <Select
          className="w-48"
          aria-label="Purpose"
          placeholder="All purposes"
          options={namedOptions(options?.requestPurposes, f.purposeId, 'Chosen purpose')}
          value={f.purposeId}
          onChange={(e) => setParams({ filters: { purposeId: e.target.value } })}
        />
      </VisitFilterBar>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={onOpen ? (r) => onOpen(r.id) : undefined}
        rowClassName={(r) => (r.status === 'CANCELLED' || r.status === 'REJECTED' ? 'text-slate-500' : undefined)}
        {...emptyState(
          rangeBad,
          list.hasFilters([]),
          'Preferred date',
          'No distributor visit requests yet',
          'Visit requests Distributors send to their seniors appear here.',
        )}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}
