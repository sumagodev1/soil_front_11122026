import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { scheduleMonitoringApi, type ActivityStatus, type ScheduleActivityItem } from '@/api/schedules.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { formatDateTime } from '@/lib/format';
import { ActivityDetailModal } from './ActivityDetailModal';
import {
  ACTIVITY_STATUS_LABEL,
  ACTIVITY_STATUSES,
  ActivityStatusBadges,
  BAD_RANGE_MESSAGE,
  badRange,
  CropFilter,
  DateRange,
  DistributorFilter,
  downloadCsv,
  istStamp,
  MultiToggle,
  OfficerFilter,
  parseList,
} from './scheduleParts';

/** URL filters. farmerId / plantationId have no control: they come from links (e.g. a farmer record). */
const FILTERS = [
  'status',
  'missedBeforeRegistration',
  'completedLate',
  'cropId',
  'officerId',
  'distributorId',
  'locationId',
  'from',
  'to',
  'farmerId',
  'plantationId',
] as const;

/**
 * Schedule Monitoring (Admin Panel §6.4): every activity generated from the crop schedules, with
 * filters for status, crop, due date, Officer, Distributor, farmer and location. A row opens the
 * activity for review (form answers, proof photos, remarks). Needs schedule_monitoring:list; the
 * detail schedule_monitoring:view; Export CSV schedule_monitoring:export. Option lists need
 * crops:list / officers:list / distributors:list / locations:list.
 */
export function ScheduleMonitoringPage() {
  const { can } = useCan();
  const list = useListQuery<ScheduleActivityItem>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 400).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : scheduleMonitoringApi.list(q, signal),
    defaultSort: { sortBy: 'dueDate', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const statuses = parseList<ActivityStatus>(f.status, ACTIVITY_STATUSES);
  const canView = can('schedule_monitoring:view');
  const [openId, setOpenId] = useState<string | null>(null);
  const [locationKey, setLocationKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const rangeBad = badRange(f.from, f.to);

  async function exportCsv() {
    if (rangeBad) return;
    setExporting(true);
    try {
      const q: Record<string, string | number> = { sortBy: params.sortBy, sortOrder: params.sortOrder };
      if (params.search) q.search = params.search;
      for (const [k, v] of Object.entries(f)) if (v) q[k] = v;
      const text = await scheduleMonitoringApi.exportCsv(q);
      downloadCsv(text, `schedule-activities-${istStamp()}.csv`);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(`Export failed: ${errorMessage(err)}`);
    } finally {
      setExporting(false);
    }
  }

  const columns = useMemo<Column<ScheduleActivityItem>[]>(
    () => [
      {
        key: 'farmer',
        header: 'Farmer',
        cell: (a) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{a.farmer.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{a.farmer.code}</span> · <span className="tabular-nums">{a.farmer.mobile}</span>
            </p>
            <p className="line-clamp-1 text-xs text-slate-500" title={a.farmer.villagePath}>
              {a.farmer.villagePath}
            </p>
          </div>
        ),
      },
      {
        key: 'plantation',
        header: 'Crop / plantation',
        cell: (a) => (
          <div className="min-w-36">
            <p className="text-sm text-slate-800">
              {a.plantation.crop.name}
              {a.plantation.variety ? ` · ${a.plantation.variety}` : ''}
            </p>
            <p className="text-xs text-slate-500">
              {a.plantation.farm.name} · planted {formatDay(a.plantation.plantationDate)}
            </p>
            {a.plantation.status === 'HARVESTED' && <Badge>Harvested</Badge>}
          </div>
        ),
      },
      {
        key: 'activity',
        header: 'Activity',
        cell: (a) => (
          <div className="min-w-40">
            {canView ? (
              // A real button so keyboard and screen-reader users can open the activity (the row click is mouse-only).
              <button
                type="button"
                className="text-left text-sm font-medium text-slate-900 hover:underline focus-visible:underline"
                aria-label={`${a.title}: open activity of ${a.farmer.name}`}
                onClick={() => setOpenId(a.id)}
              >
                {a.title}
              </button>
            ) : (
              <p className="text-sm font-medium text-slate-900">{a.title}</p>
            )}
            <p className="text-xs text-slate-500">
              Day {a.dayOffset}
              {a.photoRequired ? ' · photo required' : ''}
            </p>
          </div>
        ),
      },
      {
        key: 'dueDate',
        header: 'Due',
        sortKey: 'dueDate',
        cell: (a) => (
          <div className="whitespace-nowrap">
            <p className="text-sm text-slate-800">{formatDay(a.dueDate)}</p>
            {a.windowEndDate !== a.dueDate && <p className="text-xs text-slate-500">until {formatDay(a.windowEndDate)}</p>}
          </div>
        ),
      },
      { key: 'status', header: 'Status', cell: (a) => <ActivityStatusBadges a={a} /> },
      {
        key: 'completedAt',
        header: 'Completed',
        sortKey: 'completedAt',
        cell: (a) => <span className="whitespace-nowrap text-slate-600">{a.completedAt ? formatDateTime(a.completedAt) : '—'}</span>,
      },
      {
        key: 'officer',
        header: 'Officer / distributor',
        cell: (a) => (
          <div className="min-w-32 text-sm">
            <p>{a.officer ? a.officer.name : <span className="text-amber-700">No officer</span>}</p>
            <p className="text-xs text-slate-500">{a.distributor ? a.distributor.businessName : 'No distributor'}</p>
          </div>
        ),
      },
      {
        key: 'remarks',
        header: 'Remarks',
        className: 'text-right',
        headerClassName: 'text-right',
        cell: (a) => <span className="tabular-nums">{a.remarkCount}</span>,
      },
    ],
    [canView],
  );

  const clearAll = () => {
    list.clearFilters([]);
    setLocationKey((k) => k + 1);
  };
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  return (
    <>
      <PageHeader
        title="Schedule Monitoring"
        description="Every activity generated from the crop schedules. Open one to review the farmer’s form, photos and note, and add a follow-up remark."
        actions={
          can('schedule_monitoring:export') && (
            <Button
              variant="secondary"
              loading={exporting}
              disabled={rangeBad}
              title={rangeBad ? `Due: ${BAD_RANGE_MESSAGE.toLowerCase()}` : undefined}
              onClick={() => void exportCsv()}
            >
              <Download className="size-4" /> Export CSV
            </Button>
          )
        }
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Status"
          allLabel="All statuses"
          values={ACTIVITY_STATUSES}
          labels={ACTIVITY_STATUS_LABEL}
          selected={statuses}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
        <Checkbox
          label="Missed before registration"
          checked={f.missedBeforeRegistration === 'true'}
          onChange={(e) => setFilter({ missedBeforeRegistration: e.target.checked ? 'true' : '' })}
        />
        <Checkbox
          label="Completed late"
          checked={f.completedLate === 'true'}
          onChange={(e) => setFilter({ completedLate: e.target.checked ? 'true' : '' })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search farmer, mobile, Farmer ID or activity"
        />
        <CropFilter enabled={can('crops:list')} value={f.cropId!} onChange={(cropId) => setFilter({ cropId })} />
        <OfficerFilter enabled={can('officers:list')} value={f.officerId!} onChange={(officerId) => setFilter({ officerId })} />
        <DistributorFilter
          enabled={can('distributors:list')}
          value={f.distributorId!}
          onChange={(distributorId) => setFilter({ distributorId })}
        />
        <DateRange label="Due" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={clearAll} />
      </div>
      {(f.farmerId || f.plantationId) && (
        <p className="mb-3 text-sm text-slate-600">
          Showing one {f.plantationId ? 'plantation' : 'farmer'}’s activities.{' '}
          <button type="button" className="text-brand-700 underline" onClick={() => setFilter({ farmerId: '', plantationId: '' })}>
            Show all
          </button>
        </p>
      )}
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(a) => a.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (a) => setOpenId(a.id) : undefined}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No activities found' : 'No schedule activities yet'}
        emptyText={
          rangeBad
            ? `Due: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Activities appear when farmers register plantations of crops with a published schedule.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <ActivityDetailModal activityId={openId} onClose={() => setOpenId(null)} onChanged={reload} />
    </>
  );
}
