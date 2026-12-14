import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Plus } from 'lucide-react';
import {
  assignedVisitsApi,
  officerVisitsApi,
  type AssignedVisit,
  type AssignedVisitStatus,
  type FieldOfficer,
  type OfficerVisit,
  type OfficerVisitCounts,
  type OfficerVisitOptions,
} from '@/api/visits.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { AssignedVisitDetailModal } from './AssignedVisitDetailModal';
import { AssignVisitModal } from './AssignVisitModal';
import { OfficerVisitDetailModal } from './OfficerVisitDetailModal';
import { CountStrip, istWeekStart, OfficerSelect, useParamOpen, VisitTargetCell } from './officerVisitParts';
import { OfficerCell, RefSelect } from './officerTaskParts';
import { istToday } from './taskParts';
import {
  ASSIGNED_STATUS_LABEL,
  ASSIGNED_STATUSES,
  AssignedStatusBadge,
  formatDistance,
  LOCATION_FLAG_LABEL,
  LOCATION_FLAGS,
  LocationFlagBadge,
  NO_ASSIGNED_VISIT_ACCESS,
  NO_OFFICER_VISIT_ACCESS,
  OPEN_ASSIGNED_STATUSES,
  VISIT_TYPE_LABEL,
  VISIT_TYPES,
} from './visitParts';

type Tab = 'visits' | 'assigned';
const VISIT_FILTERS = ['officerId', 'designationId', 'visitType', 'purposeId', 'locationFlag', 'criticalFollowUp', 'from', 'to'] as const;
const ASSIGNED_FILTERS = ['officerId', 'status', 'targetType', 'from', 'to'] as const;

/**
 * Officer Visits (Admin Panel A12, /field/officer-visits, officer_visits:list): count chips; tabs Visits | Assigned Visits
 * (`?tab=visits|assigned`, each with its own filters, sort and Export CSV / Excel with officer_visits:export); Assign Visit
 * (officer_visits:create). `?open=<visitId>` opens a visit and `?assigned=<id>` an assigned visit (officer_visits:view).
 * Visit proof is read-only; admins add Admin Remarks and cancel open assigned visits (officer_visits:edit).
 */
export function OfficerVisitsPage() {
  const { can } = useCan();
  const [search, setSearch] = useSearchParams();
  const tab: Tab = search.get('tab') === 'assigned' ? 'assigned' : 'visits';
  const canView = can('officer_visits:view');
  const visit = useOpenParam(canView, NO_OFFICER_VISIT_ACCESS);
  const assigned = useParamOpen('assigned', canView, NO_ASSIGNED_VISIT_ACCESS);
  const counts = useAsync(() => officerVisitsApi.counts(), []);
  const options = useAsync(() => officerVisitsApi.options(), []);
  const officers = useAsync(() => officerVisitsApi.officers(), []);
  const [assigning, setAssigning] = useState(false);
  /** Bumped to reload the current tab's list after a change in a dialog. */
  const [version, setVersion] = useState(0);
  /** Bumped after Assign Visit on the Assigned tab: back to page 1, newest first, so the new visit is the top row. */
  const [assignedVersion, setAssignedVersion] = useState(0);

  const changed = () => {
    setVersion((n) => n + 1);
    void counts.reload();
  };

  /** Switches tab with a clean URL (each tab has its own filters and sort); `filters` are set on the new tab. */
  const goTo = (next: Tab, filters: Record<string, string> = {}) => {
    const p = new URLSearchParams();
    if (next === 'assigned') p.set('tab', 'assigned');
    for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
    setSearch(p);
  };

  const today = istToday();
  const monday = istWeekStart(today);
  const c: OfficerVisitCounts | null = counts.data;
  const q = (k: string) => search.get(k) ?? '';
  const isRange = (from: string, to: string) => q('from') === from && q('to') === to;

  return (
    <>
      <PageHeader
        title="Officer Visits"
        description="Visits recorded by Officers in the app (with photo and location proof) and visits assigned to them."
        actions={
          can('officer_visits:create') && (
            <Button onClick={() => setAssigning(true)}>
              <Plus className="size-4" /> Assign Visit
            </Button>
          )
        }
      />

      <CountStrip
        label="Visit counts"
        failed={!!counts.error}
        items={[
          {
            key: 'today',
            label: 'Visits today',
            value: c?.visitsToday,
            pressed: tab === 'visits' && isRange(today, today) && !q('locationFlag'),
            onClick: () => goTo('visits', { from: today, to: today }),
          },
          {
            key: 'week',
            label: 'This week',
            value: c?.visitsThisWeek,
            title: 'Monday to today (IST)',
            pressed: tab === 'visits' && isRange(monday, today) && !q('locationFlag'),
            onClick: () => goTo('visits', { from: monday, to: today }),
          },
          {
            key: 'mismatch',
            label: 'Location mismatches this week',
            value: c?.mismatchesThisWeek,
            pressed: tab === 'visits' && isRange(monday, today) && q('locationFlag') === 'LOCATION_MISMATCH',
            onClick: () => goTo('visits', { from: monday, to: today, locationFlag: 'LOCATION_MISMATCH' }),
          },
          {
            key: 'open',
            label: 'Assigned open',
            value: c?.assignedOpen,
            title: 'Assigned or Not Completed',
            pressed: tab === 'assigned' && q('status') === OPEN_ASSIGNED_STATUSES.join(','),
            onClick: () => goTo('assigned', { status: OPEN_ASSIGNED_STATUSES.join(',') }),
          },
          {
            key: 'notCompleted',
            label: 'Not completed',
            value: c?.assignedNotCompleted,
            pressed: tab === 'assigned' && q('status') === 'NOT_COMPLETED',
            onClick: () => goTo('assigned', { status: 'NOT_COMPLETED' }),
          },
        ]}
      />
      <p className="-mt-2 mb-4 text-sm text-slate-600">
        Open farmer enquiries:{' '}
        <Link to="/field/farmer-enquiries?status=OPEN" className="font-semibold text-brand-700 underline tabular-nums">
          {c ? c.openEnquiries : counts.error ? '–' : '…'}
        </Link>
      </p>

      <Tabs<Tab>
        items={[
          { value: 'visits', label: 'Visits' },
          { value: 'assigned', label: 'Assigned Visits' },
        ]}
        value={tab}
        onChange={(t) => t !== tab && goTo(t)}
      />

      {tab === 'visits' ? (
        <VisitsTab
          version={version}
          officers={officers.data}
          options={options.data}
          canExport={can('officer_visits:export')}
          onOpen={canView ? visit.setOpenId : undefined}
        />
      ) : (
        <AssignedTab
          version={version}
          assignedVersion={assignedVersion}
          officers={officers.data}
          canExport={can('officer_visits:export')}
          onOpen={canView ? assigned.setOpenId : undefined}
        />
      )}

      <OfficerVisitDetailModal visitId={visit.openId} onClose={visit.close} onChanged={changed} />
      <AssignedVisitDetailModal assignedVisitId={assigned.openId} onClose={assigned.close} onChanged={changed} />
      <AssignVisitModal
        open={assigning}
        onClose={() => setAssigning(false)}
        onSaved={() => {
          setAssigning(false);
          if (tab === 'assigned') setAssignedVersion((n) => n + 1);
          else goTo('assigned');
          void counts.reload();
        }}
      />
    </>
  );
}

/** Reloads a list when `version` changes (a dialog changed a record); not on mount. */
function useReloadOn(version: number, reload: () => void) {
  const seen = useRef(version);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    reload();
  }, [version, reload]);
}

/** Visits tab: every recorded Officer visit (newest first). */
function VisitsTab({
  version,
  officers,
  options,
  canExport,
  onOpen,
}: {
  version: number;
  officers: FieldOfficer[] | null;
  options: OfficerVisitOptions | null;
  canExport: boolean;
  onOpen?: (id: string) => void;
}) {
  const list = useListQuery<OfficerVisit>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : officerVisitsApi.list(q, signal),
    defaultSort: { sortBy: 'visitedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: VISIT_FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  useReloadOn(version, reload);

  const columns = useMemo<Column<OfficerVisit>[]>(() => {
    const cols: Column<OfficerVisit>[] = [
      {
        key: 'visitedAt',
        header: 'Visited',
        sortKey: 'visitedAt',
        cell: (v) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(v.visitedAt)}</span>,
      },
      { key: 'officer', header: 'Officer', cell: (v) => <OfficerCell officer={v.officer} /> },
      { key: 'target', header: 'Farmer / enquiry', cell: (v) => <VisitTargetCell farmer={v.farmer} enquiry={v.enquiry} /> },
      {
        key: 'type',
        header: 'Type',
        cell: (v) => (
          <div className="min-w-28 space-y-1 text-sm">
            <p>{VISIT_TYPE_LABEL[v.visitType] ?? v.visitType}</p>
            {v.criticalFollowUp && <Badge tone="red">Critical follow-up</Badge>}
          </div>
        ),
      },
      { key: 'purpose', header: 'Purpose', cell: (v) => <span className="text-sm">{v.purpose.name}</span> },
      {
        key: 'distance',
        header: 'Location',
        sortKey: 'distance',
        cell: (v) => (
          <div className="min-w-28 space-y-1">
            <LocationFlagBadge flag={v.locationFlag} />
            <p className="text-xs text-slate-500 tabular-nums">{formatDistance(v.distanceFromFarmM)}</p>
          </div>
        ),
      },
      {
        key: 'photos',
        header: 'Photos',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (v) => v.photoCount,
      },
      {
        key: 'remarks',
        header: 'Admin remarks',
        cell: (v) => (v.hasAdminRemarks ? <Badge tone="blue">Added</Badge> : <span className="text-slate-400">—</span>),
      },
    ];
    if (onOpen)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (v) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open visit to ${v.farmer?.name ?? v.enquiry?.personName ?? ''} on ${formatDateTime(v.visitedAt)}`}
            onClick={() => onOpen(v.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [onOpen]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(s) => setParams({ search: s })}
          placeholder="Search farmer, enquiry, mobile or officer"
        />
        <OfficerSelect officers={officers} value={f.officerId} onChange={(officerId) => setFilter({ officerId })} />
        <RefSelect
          searchable
          label="Position"
          placeholder="All positions"
          options={options?.designations}
          value={f.designationId}
          onChange={(designationId) => setFilter({ designationId })}
        />
        <Select
          className="w-44"
          aria-label="Visit type"
          placeholder="All visit types"
          options={VISIT_TYPES.map((t) => ({ value: t, label: VISIT_TYPE_LABEL[t] }))}
          value={f.visitType}
          onChange={(e) => setFilter({ visitType: e.target.value })}
        />
        <Select
          className="w-44"
          aria-label="Purpose"
          placeholder="All purposes"
          options={[
            ...(options?.purposes ?? []).map((p) => ({ value: p.id, label: p.isActive ? p.name : `${p.name} (inactive)` })),
            ...(f.purposeId && !options?.purposes.some((p) => p.id === f.purposeId)
              ? [{ value: f.purposeId, label: 'Chosen purpose' }]
              : []),
          ]}
          value={f.purposeId}
          onChange={(e) => setFilter({ purposeId: e.target.value })}
        />
        <Select
          className="w-44"
          aria-label="Location flag"
          placeholder="Any location flag"
          options={LOCATION_FLAGS.map((x) => ({ value: x, label: LOCATION_FLAG_LABEL[x] }))}
          value={f.locationFlag}
          onChange={(e) => setFilter({ locationFlag: e.target.value })}
        />
        <Select
          className="w-48"
          aria-label="Critical follow-up"
          placeholder="All visits"
          options={[
            { value: 'true', label: 'Critical follow-ups only' },
            { value: 'false', label: 'Other visits only' },
          ]}
          value={f.criticalFollowUp}
          onChange={(e) => setFilter({ criticalFollowUp: e.target.value })}
        />
        <DateRange label="Visited" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
        {canExport && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Visited"
              onExport={(format) => runExport(() => officerVisitsApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(v) => v.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={onOpen ? (v) => onOpen(v.id) : undefined}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No visits found' : 'No officer visits yet'}
        emptyText={
          rangeBad
            ? `Visited: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Visits appear here when Officers record them in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}

/** Default Assigned Visits order: the most recently assigned visit first. */
const ASSIGNED_NEWEST_FIRST = { sortBy: 'assignedAt', sortOrder: 'desc' } as const;

/** Assigned Visits tab: visits assigned by admins (newest assigned first). */
function AssignedTab({
  version,
  assignedVersion,
  officers,
  canExport,
  onOpen,
}: {
  version: number;
  assignedVersion: number;
  officers: FieldOfficer[] | null;
  canExport: boolean;
  onOpen?: (id: string) => void;
}) {
  const list = useListQuery<AssignedVisit>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : assignedVisitsApi.list(q, signal),
    defaultSort: ASSIGNED_NEWEST_FIRST,
    defaultLimit: 20,
    filterKeys: ASSIGNED_FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const statuses = parseList<AssignedVisitStatus>(f.status, ASSIGNED_STATUSES);
  useReloadOn(version, reload);
  useReloadOn(assignedVersion, () => {
    setParams({ page: 1, ...ASSIGNED_NEWEST_FIRST });
    reload();
  });

  const columns = useMemo<Column<AssignedVisit>[]>(() => {
    const cols: Column<AssignedVisit>[] = [
      {
        key: 'dueDate',
        header: 'Due',
        sortKey: 'dueDate',
        cell: (a) => <span className="whitespace-nowrap text-sm text-slate-700">{formatDay(a.dueDate)}</span>,
      },
      { key: 'officer', header: 'Officer', cell: (a) => <OfficerCell officer={a.officer} /> },
      { key: 'target', header: 'Farmer / enquiry', cell: (a) => <VisitTargetCell farmer={a.farmer} enquiry={a.enquiry} /> },
      {
        key: 'instructions',
        header: 'Instructions',
        cell: (a) => (
          <p className="line-clamp-2 max-w-64 text-sm text-slate-700" title={a.instructions}>
            {a.instructions}
          </p>
        ),
      },
      { key: 'status', header: 'Status', cell: (a) => <AssignedStatusBadge status={a.status} /> },
      {
        key: 'assignedAt',
        header: 'Assigned',
        sortKey: 'assignedAt',
        cell: (a) => (
          <div className="min-w-32 text-sm text-slate-600">
            <p className="whitespace-nowrap">{formatDateTime(a.assignedAt)}</p>
            {a.assignedBy && <p className="text-xs text-slate-500">{a.assignedBy.name}</p>}
          </div>
        ),
      },
    ];
    if (onOpen)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (a) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open assigned visit to ${a.farmer?.name ?? a.enquiry?.personName ?? ''} due ${formatDay(a.dueDate)}`}
            onClick={() => onOpen(a.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [onOpen]);

  return (
    <>
      <div className="mb-3">
        <MultiToggle
          label="Status"
          values={ASSIGNED_STATUSES}
          labels={ASSIGNED_STATUS_LABEL}
          selected={statuses}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(s) => setParams({ search: s })}
          placeholder="Search farmer, enquiry, mobile or officer"
        />
        <OfficerSelect officers={officers} value={f.officerId} onChange={(officerId) => setFilter({ officerId })} />
        <Select
          className="w-44"
          aria-label="Target type"
          placeholder="Farmers and enquiries"
          options={[
            { value: 'FARMER', label: 'Farmers' },
            { value: 'ENQUIRY', label: 'Farmer enquiries' },
          ]}
          value={f.targetType}
          onChange={(e) => setFilter({ targetType: e.target.value })}
        />
        <DateRange label="Due" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
        {canExport && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Due"
              onExport={(format) => runExport(() => assignedVisitsApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(a) => a.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={onOpen ? (a) => onOpen(a.id) : undefined}
        rowClassName={(a) => (a.status === 'CANCELLED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No assigned visits found' : 'No assigned visits yet'}
        emptyText={
          rangeBad
            ? `Due: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Use Assign Visit to send a visit to an Officer.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
    </>
  );
}
