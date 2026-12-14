import { useMemo, useState } from 'react';
import { AlertTriangle, Info, Plus } from 'lucide-react';
import { meetingsApi, type Meeting, type MeetingStatus, type MeetingType } from '@/api/meetings.api';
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
import { cn } from '@/lib/cn';
import { MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { useOpenParam } from '@/pages/support/ticketParts';
import { MeetingDetailModal } from './MeetingDetailModal';
import { MeetingFormModal } from './MeetingFormModal';
import {
  formatDuration,
  formatIstDate,
  formatIstTime,
  MEETING_APP_LABEL,
  MEETING_APP_PARAM,
  MEETING_APPS,
  MEETING_PERIOD_LABEL,
  MEETING_PERIODS,
  MEETING_RANGE_MESSAGE,
  MEETING_STATUS_LABEL,
  MEETING_STATUSES,
  MEETING_TYPE_LABEL,
  MEETING_TYPES,
  meetingAppOf,
  NO_MEETING_ACCESS,
  MeetingStatusBadge,
  MeetingTypeBadge,
  ZoomModeBadge,
  type MeetingPeriod,
} from './meetingParts';

const FILTERS = ['app', 'period', 'status', 'type', 'from', 'to'] as const;
/** The tab opens on Upcoming; the default is kept out of the URL. */
const DEFAULT_PERIOD: MeetingPeriod = 'UPCOMING';
const periodOf = (raw: string | undefined): MeetingPeriod =>
  MEETING_PERIODS.includes(raw as MeetingPeriod) ? (raw as MeetingPeriod) : DEFAULT_PERIOD;

const badRange = (from: string | undefined, to: string | undefined) => !!from && !!to && from > to;

/**
 * Meetings (Admin Panel §10.1, DA27; build step 16) at /engagement/meetings: Farmer / Distributor tabs (?app=),
 * Zoom banner, filters, list, Schedule meeting, ?open=<meetingId>.
 * Needs meetings:list; Open meetings:view; Schedule meetings:create.
 */
export function MeetingsPage() {
  const { can } = useCan();
  const canView = can('meetings:view');
  const canCreate = can('meetings:create');

  const list = useListQuery<Meeting>({
    // The order follows the period (the server's own); from > to sends nothing (the server would answer 422).
    fetcher: (q, signal) => {
      const query: Record<string, string | number> = {
        ...q,
        app: meetingAppOf(q.app as string | undefined),
        period: periodOf(q.period as string | undefined),
      };
      delete query.sortBy;
      delete query.sortOrder;
      return badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : meetingsApi.list(query, signal);
    },
    defaultSort: { sortBy: 'startAt', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const app = meetingAppOf(f.app);
  const period = periodOf(f.period);
  const statuses = parseList<MeetingStatus>(f.status, MEETING_STATUSES);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  const config = useAsync(() => meetingsApi.config(), []);
  const zoom = config.data?.zoom;

  const { openId, setOpenId, close } = useOpenParam(canView, NO_MEETING_ACCESS);
  const [formOpen, setFormOpen] = useState(false);

  const columns = useMemo<Column<Meeting>[]>(
    () => [
      {
        key: 'title',
        header: 'Meeting',
        cell: (m) => (
          <div className="min-w-48">
            <p className="font-medium text-slate-900">{m.title}</p>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {m.type === 'ONE_TO_ONE' && <MeetingTypeBadge type={m.type} />}
              <ZoomModeBadge mode={m.zoomMode} />
            </div>
          </div>
        ),
      },
      { key: 'date', header: 'Date', cell: (m) => <span className="whitespace-nowrap">{formatIstDate(m.startAt)}</span> },
      { key: 'time', header: 'Time (IST)', cell: (m) => <span className="whitespace-nowrap">{formatIstTime(m.startAt)}</span> },
      { key: 'duration', header: 'Duration', cell: (m) => <span className="whitespace-nowrap">{formatDuration(m.durationMinutes)}</span> },
      { key: 'host', header: 'Host', cell: (m) => m.hostName ?? <span className="text-slate-400">—</span> },
      {
        key: 'audience',
        header: 'Audience',
        cell: (m) => (
          <div className="min-w-36">
            <p className="line-clamp-2 text-sm text-slate-800" title={m.audienceLabel}>
              {m.audienceLabel}
            </p>
            <p className="text-xs text-slate-500">{m.targetCount} in audience</p>
          </div>
        ),
      },
      {
        key: 'joins',
        header: 'Joins',
        cell: (m) =>
          m.app === 'FARMER' ? (
            <span className="tabular-nums" title="Join taps recorded">
              {m.joinCount}
            </span>
          ) : (
            <span className="tabular-nums" title="Distributors who tapped Join / audience">
              {m.joinedCount} / {m.targetCount}
            </span>
          ),
      },
      { key: 'status', header: 'Status', cell: (m) => <MeetingStatusBadge status={m.status} isToday={m.isToday} /> },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (m: Meeting) => (
                // A real button so keyboard and screen-reader users can open the meeting (the row click is mouse-only).
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open meeting ${m.title}`}
                  onClick={() => setOpenId(m.id)}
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

  const btn = (on: boolean) =>
    cn('rounded-lg px-3 py-1.5 text-sm', on ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white');
  const filtersKeep = ['app', 'period'];
  const filtered = list.hasFilters(filtersKeep);

  return (
    <>
      <PageHeader
        title="Meetings"
        description="Zoom meetings for farmers and distributors. All dates and times are IST."
        actions={
          canCreate && (
            <Button type="button" onClick={() => setFormOpen(true)}>
              <Plus className="size-4" /> Schedule meeting
            </Button>
          )
        }
      />

      {zoom?.mode === 'SIMULATED' && (
        <div role="status" className="mb-4 flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Zoom not configured – simulated meetings. Join links will not open a real Zoom meeting.</p>
            {zoom.missing.length > 0 && <p className="mt-0.5 text-xs">Missing on the server: {zoom.missing.join(', ')}</p>}
          </div>
        </div>
      )}
      {zoom?.mode === 'ZOOM' && zoom.sdkConfigured === false && (
        <div role="status" className="mb-4 flex gap-2 rounded-lg bg-sky-50 p-3 text-sm text-sky-900 ring-1 ring-sky-200 ring-inset">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <div>
            <p className="font-medium">Real Zoom meetings are on. In-app join is off: the mobile apps open the meeting&apos;s Zoom link.</p>
            <p className="mt-0.5 text-xs">
              Add {(zoom.sdkMissing ?? []).join(', ') || 'the Meeting SDK keys'} on the server to join inside the apps.
            </p>
          </div>
        </div>
      )}

      <Tabs
        items={MEETING_APPS.map((a) => ({ value: a, label: MEETING_APP_LABEL[a] }))}
        value={app}
        // A new tab starts with fresh filters.
        onChange={(a) =>
          setParams({
            search: '',
            filters: { app: a === 'FARMER' ? '' : MEETING_APP_PARAM[a], period: '', status: '', type: '', from: '', to: '' },
          })
        }
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Period">
          {MEETING_PERIODS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={period === p}
              className={btn(period === p)}
              onClick={() => setFilter({ period: p === DEFAULT_PERIOD ? '' : p })}
            >
              {MEETING_PERIOD_LABEL[p]}
            </button>
          ))}
        </div>
        <MultiToggle
          label="Status"
          values={MEETING_STATUSES}
          labels={MEETING_STATUS_LABEL}
          selected={statuses}
          allLabel="All statuses"
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
        <Select
          className="w-40"
          aria-label="Type"
          placeholder="All types"
          options={MEETING_TYPES.map((t) => ({ value: t, label: MEETING_TYPE_LABEL[t] }))}
          value={MEETING_TYPES.includes(f.type as MeetingType) ? f.type : ''}
          onChange={(e) => setFilter({ type: e.target.value })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search title, host or participant"
        />
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-label="Meeting date">
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            From
            <input
              type="date"
              value={f.from ?? ''}
              onChange={(e) => setFilter({ from: e.target.value })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            To
            <input
              type="date"
              value={f.to ?? ''}
              aria-invalid={rangeBad || undefined}
              aria-describedby={rangeBad ? 'meetings-range-error' : undefined}
              onChange={(e) => setFilter({ to: e.target.value })}
              className={cn(
                'rounded-lg border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100',
                rangeBad ? 'border-red-400' : 'border-slate-300 focus:border-brand-500',
              )}
            />
          </label>
          {rangeBad && (
            <p id="meetings-range-error" role="alert" className="w-full text-xs text-red-600">
              {MEETING_RANGE_MESSAGE}
            </p>
          )}
        </div>
        <ResetFiltersButton active={filtered} onClick={() => list.clearFilters(filtersKeep)} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(m) => m.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        onRowClick={canView ? (m) => setOpenId(m.id) : undefined}
        rowClassName={(m) => (m.status === 'CANCELLED' || m.status === 'COMPLETED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No meetings found' : 'No meetings yet'}
        emptyText={
          rangeBad
            ? MEETING_RANGE_MESSAGE
            : filtered
              ? 'Try a different search or filter.'
              : canCreate
                ? 'Schedule a meeting to see it here.'
                : undefined
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <MeetingDetailModal meetingId={openId} onClose={close} onChanged={reload} />
      <MeetingFormModal
        open={formOpen}
        app={app}
        onClose={() => setFormOpen(false)}
        onSaved={() => {
          setParams({ page: 1 });
          reload();
        }}
      />
    </>
  );
}
