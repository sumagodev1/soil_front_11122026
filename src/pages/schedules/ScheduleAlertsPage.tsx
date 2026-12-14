import { useMemo, useState } from 'react';
import { scheduleAlertsApi, type AlertStatus, type AlertType, type ScheduleAlert } from '@/api/schedules.api';
import { Badge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { timeAgo, formatDateTime } from '@/lib/format';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { ActivityDetailModal } from './ActivityDetailModal';
import { AlertDetailModal } from './AlertDetailModal';
import {
  ALERT_STATUS_LABEL,
  ALERT_STATUSES,
  ALERT_TYPE_LABEL,
  ALERT_TYPES,
  AlertStatusBadge,
  AlertTypeBadge,
  BAD_RANGE_MESSAGE,
  badRange,
  CropFilter,
  DateRange,
  OfficerFilter,
} from './scheduleParts';

const FILTERS = ['type', 'status', 'officerId', 'cropId', 'locationId', 'from', 'to'] as const;
/** The server's default when no status is chosen: the alerts still waiting for (or under) follow-up. */
const DEFAULT_ALERT_STATUS = 'OPEN,FOLLOWED_UP';

/** Status choices: the default pair (kept out of the URL) or one status, or all three. */
type StatusChoice = 'active' | AlertStatus | 'all';
const STATUS_CHOICES: StatusChoice[] = ['active', 'OPEN', 'FOLLOWED_UP', 'CLOSED', 'all'];
const STATUS_CHOICE_LABEL: Record<StatusChoice, string> = {
  active: 'Open and followed up',
  ...ALERT_STATUS_LABEL,
  all: 'All',
};
const toStatusParam = (c: StatusChoice) => (c === 'active' ? '' : c === 'all' ? ALERT_STATUSES.join(',') : c);
const fromStatusParam = (raw: string | undefined): StatusChoice => {
  if (!raw || raw === DEFAULT_ALERT_STATUS) return 'active';
  if ((ALERT_STATUSES as string[]).includes(raw)) return raw as AlertStatus;
  return 'all';
};

/**
 * Missed & Late Registration Queue (Admin Panel §6.4): Missed Activity, Late Registration (with
 * the missed count) and No Schedule alerts → contact the farmer → record a follow-up remark, then
 * close. Opens with Open + Followed up, oldest first. Needs schedule_alerts:list; the detail
 * schedule_alerts:view; remarks schedule_alerts:create; close schedule_alerts:edit; "Open activity"
 * schedule_monitoring:view.
 */
export function ScheduleAlertsPage() {
  const { can } = useCan();
  const list = useListQuery<ScheduleAlert>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 400).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : scheduleAlertsApi.list({ status: DEFAULT_ALERT_STATUS, ...q }, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const status = fromStatusParam(f.status);
  const [alertId, setAlertId] = useState<string | null>(null);
  /** The activity opened from the alert, with the alert it follows up (absent for a closed alert). */
  const [activity, setActivity] = useState<{ id: string; alertId?: string } | null>(null);
  const [locationKey, setLocationKey] = useState(0);
  /** Bumped when a remark is added on an activity opened from an alert: the alert reloads (it is followed up now). */
  const [alertVersion, setAlertVersion] = useState(0);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const canView = can('schedule_alerts:view');
  const rangeBad = badRange(f.from, f.to);

  const columns = useMemo<Column<ScheduleAlert>[]>(
    () => [
      {
        key: 'type',
        header: 'Alert',
        cell: (a) => (
          <div className="flex flex-col items-start gap-1">
            <AlertTypeBadge type={a.type} />
            <AlertStatusBadge status={a.status} />
          </div>
        ),
      },
      {
        key: 'farmer',
        header: 'Farmer',
        cell: (a) => (
          <div className="min-w-40">
            {canView ? (
              // A real button so keyboard and screen-reader users can open the alert (the row click is mouse-only).
              <button
                type="button"
                className="text-left font-medium text-slate-900 hover:underline focus-visible:underline"
                aria-label={`${a.farmer.name}: open ${(ALERT_TYPE_LABEL[a.type] ?? a.type).toLowerCase()} alert`}
                onClick={() => setAlertId(a.id)}
              >
                {a.farmer.name}
              </button>
            ) : (
              <p className="font-medium text-slate-900">{a.farmer.name}</p>
            )}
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
          </div>
        ),
      },
      {
        key: 'missedCount',
        header: 'Activity / missed',
        sortKey: 'missedCount',
        cell: (a) =>
          a.activity ? (
            <div className="min-w-36">
              <p className="text-sm text-slate-800">{a.activity.title}</p>
              <p className="text-xs text-slate-500">due {formatDay(a.activity.dueDate)}</p>
            </div>
          ) : a.type === 'LATE_REGISTRATION' ? (
            <Badge tone="amber">{a.missedCount} missed before registration</Badge>
          ) : (
            <span className="text-sm text-slate-500">Crop has no published schedule</span>
          ),
      },
      {
        key: 'officer',
        header: 'Officer',
        cell: (a) => (a.officer ? <span className="text-sm">{a.officer.name}</span> : <span className="text-amber-700">No officer</span>),
      },
      {
        key: 'lastRemark',
        header: 'Last remark',
        cell: (a) =>
          a.lastRemark ? (
            <div className="max-w-60">
              <p className="line-clamp-2 text-sm text-slate-700" title={a.lastRemark.body}>
                {a.lastRemark.body}
              </p>
              <p className="text-xs text-slate-500">
                {a.lastRemark.by?.name ?? 'Unknown'} · {timeAgo(a.lastRemark.at)}
                {a.remarkCount > 1 ? ` · ${a.remarkCount} remarks` : ''}
              </p>
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'createdAt',
        header: 'Age',
        sortKey: 'createdAt',
        cell: (a) => (
          <span className="whitespace-nowrap text-slate-600" title={formatDateTime(a.createdAt)}>
            {timeAgo(a.createdAt)}
          </span>
        ),
      },
    ],
    [canView],
  );

  const clearAll = () => {
    list.clearFilters([]);
    setLocationKey((k) => k + 1);
  };

  return (
    <>
      <PageHeader
        title="Missed & Late Registration Queue"
        description="Missed activities, late plantation registrations and crops without a schedule. Contact the farmer, record a follow-up remark, then close the alert."
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Status">
          {STATUS_CHOICES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={status === c}
              onClick={() => setFilter({ status: toStatusParam(c) })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                status === c ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
              )}
            >
              {STATUS_CHOICE_LABEL[c]}
            </button>
          ))}
        </div>
        <Select
          className="w-48"
          aria-label="Type"
          placeholder="All alert types"
          options={ALERT_TYPES.map((t: AlertType) => ({ value: t, label: ALERT_TYPE_LABEL[t] }))}
          value={f.type}
          onChange={(e) => setFilter({ type: e.target.value })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search farmer, mobile or Farmer ID"
        />
        <OfficerFilter enabled={can('officers:list')} value={f.officerId!} onChange={(officerId) => setFilter({ officerId })} />
        <CropFilter enabled={can('crops:list')} value={f.cropId!} onChange={(cropId) => setFilter({ cropId })} />
        <DateRange label="Raised" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={clearAll} />
      </div>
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
        onRowClick={canView ? (a) => setAlertId(a.id) : undefined}
        rowClassName={(a) => (a.status === 'CLOSED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No alerts found' : 'No open alerts'}
        emptyText={
          rangeBad
            ? `Raised: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Every missed activity and late registration is followed up.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      {/* The alert stays loaded while one of its activities is open on top of it (one dialog at a time). */}
      <AlertDetailModal
        alertId={alertId}
        version={alertVersion}
        hidden={!!activity}
        onClose={() => setAlertId(null)}
        onChanged={reload}
        onOpenActivity={can('schedule_monitoring:view') ? (id, fromAlert) => setActivity({ id, alertId: fromAlert }) : undefined}
      />
      <ActivityDetailModal
        activityId={activity?.id ?? null}
        alertId={activity?.alertId}
        onClose={() => setActivity(null)}
        onChanged={() => {
          reload();
          setAlertVersion((v) => v + 1);
        }}
      />
    </>
  );
}
