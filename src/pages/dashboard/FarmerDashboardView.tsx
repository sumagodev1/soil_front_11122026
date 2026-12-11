import { Link } from 'react-router';
import { sctDashboardApi, type FarmerDashboard } from '@/api/dashboard.api';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import {
  BarList,
  DashboardError,
  DashboardFilterBar,
  Donut,
  duration,
  FigureGrid,
  fmt,
  KpiTile,
  MiniBarChart,
  percent,
  SkeletonTiles,
  StatFigure,
  useDashboardFilters,
  useDashboardLink,
  useFillPeriod,
  WidgetCard,
  type DashboardLinkFn,
} from './dashboardParts';

/**
 * Dashboard → Farmers (Admin Panel §5 Farmers row + the Super Admin KPI row / charts): period (default the current IST
 * month) and location filters; each widget only when the server returned it (null = no permission → hidden).
 */
export function FarmerDashboardView() {
  const { can } = useCan();
  const f = useDashboardFilters({ locationId: '' });
  const dash = useAsync(() => sctDashboardApi.farmers(f.query), [f.seq]);
  useFillPeriod(f, dash.data?.period);
  return (
    <>
      <DashboardFilterBar
        from={f.draft.from}
        to={f.draft.to}
        onDate={(k, v) => f.set(k, v)}
        onApply={f.apply}
        onReset={f.reset}
        error={f.error}
        period={dash.data?.period}
      >
        {can('locations:list') && (
          <LocationFilter key={f.resetKey} active={!!f.draft.locationId} onChange={(id) => f.set('locationId', id)} />
        )}
      </DashboardFilterBar>
      {dash.error ? (
        <DashboardError message={dash.error} onRetry={() => void dash.reload()} />
      ) : !dash.data ? (
        <SkeletonTiles />
      ) : (
        <div className={dash.loading ? 'opacity-60 transition-opacity' : undefined}>
          <FarmerWidgets d={dash.data} />
        </div>
      )}
    </>
  );
}

function FarmerWidgets({ d }: { d: FarmerDashboard }) {
  const link = useDashboardLink();
  const { from, to, today } = d.period;
  const loc = d.filters.locationId ?? undefined;
  /** Links of a list that has a location filter: the view's location is carried along. */
  const at: DashboardLinkFn = (path, params) => link(path, { ...params, locationId: params?.locationId ?? loc });
  const kpis = [
    d.farmers && { label: 'Total farmers', value: d.farmers.total, to: at('/profiles/farmers') },
    d.network.activeOfficers !== null && {
      label: 'Officers',
      value: d.network.activeOfficers,
      to: link('/profiles/officers', { status: 'ACTIVE' }),
    },
    d.network.activeDistributors !== null && {
      label: 'Distributors',
      value: d.network.activeDistributors,
      to: link('/profiles/distributors', { status: 'ACTIVE' }),
    },
    d.schedule && {
      label: "Today's activities",
      value: d.schedule.dueToday,
      to: at('/profiles/schedule-monitoring', { from: today, to: today }),
    },
    d.schedule && {
      label: 'Missed activities',
      value: d.schedule.missed,
      to: at('/profiles/schedule-monitoring', { from, to, status: 'MISSED' }),
    },
    d.tickets && {
      label: 'Open tickets',
      value: d.tickets.open + d.tickets.inProgress,
      to: at('/support/tickets', { status: 'OPEN,IN_PROGRESS' }),
    },
  ].filter((k): k is { label: string; value: number; to: string | undefined } => !!k);

  return (
    <div className="space-y-6">
      {kpis.length > 0 && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6" aria-label="Key figures" role="group">
          {kpis.map((k, i) => (
            <KpiTile key={k.label} label={k.label} value={k.value} to={k.to} tone={i % 2 ? 'orange' : 'green'} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {d.farmers && (
          <WidgetCard title="Farmers" to={at('/profiles/farmers')}>
            <FigureGrid>
              <StatFigure value={d.farmers.total} label="Total" to={at('/profiles/farmers')} />
              <StatFigure value={d.farmers.active} label="Active" tone="green" to={at('/profiles/farmers', { status: 'ACTIVE' })} />
              <StatFigure value={d.farmers.inactive} label="Inactive" tone="gray" />
              <StatFigure
                value={d.farmers.newInPeriod}
                label="Registered in the period"
                tone="blue"
                to={at('/profiles/farmers', { registeredFrom: from, registeredTo: to })}
              />
              <StatFigure
                value={d.farmers.newBadge}
                label={`New (last ${d.farmers.newBadgeDays} days)`}
                tone="orange"
                to={at('/profiles/farmers', { isNew: true })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.registrations && (
          <WidgetCard
            title="Farmer registrations"
            note={d.registrations.bucket === 'day' ? 'Per day' : 'Per month'}
            className="xl:col-span-2"
            to={at('/profiles/farmers', { registeredFrom: from, registeredTo: to })}
          >
            <MiniBarChart points={d.registrations.points} bucket={d.registrations.bucket} />
          </WidgetCard>
        )}
        {d.unassigned && (
          <WidgetCard title="Unassigned farmers" note="Now" to={at('/profiles/unassigned-farmers')}>
            <FigureGrid>
              <StatFigure value={d.unassigned.total} label="Total" tone="red" to={at('/profiles/unassigned-farmers')} />
              <StatFigure
                value={d.unassigned.noOfficer}
                label="No officer"
                to={at('/profiles/unassigned-farmers', { missing: 'officer' })}
              />
              <StatFigure
                value={d.unassigned.noDistributor}
                label="No distributor"
                to={at('/profiles/unassigned-farmers', { missing: 'distributor' })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.byDistrict && (
          <WidgetCard title="Farmers by district" note="Top 10 districts">
            <BarList
              rows={[
                ...d.byDistrict.top.map((r) => ({
                  key: r.district?.id ?? 'none',
                  label: r.district?.name ?? 'No district',
                  value: r.count,
                  to: r.district ? link('/profiles/farmers', { locationId: r.district.id }) : undefined,
                })),
                ...(d.byDistrict.others ? [{ key: 'others', label: 'Other districts', value: d.byDistrict.others }] : []),
              ]}
              empty="No farmers yet."
            />
          </WidgetCard>
        )}
        {d.schedule && <ScheduleCard d={d} at={at} />}
        {d.lateRegistrations && (
          <WidgetCard
            title="Late registrations"
            to={at('/profiles/schedule-alerts', { type: 'LATE_REGISTRATION', status: 'OPEN,FOLLOWED_UP' })}
          >
            <FigureGrid cols={2}>
              <StatFigure
                value={d.lateRegistrations.open}
                label="Open alerts"
                tone="amber"
                to={at('/profiles/schedule-alerts', { type: 'LATE_REGISTRATION', status: 'OPEN,FOLLOWED_UP' })}
              />
              <StatFigure
                value={d.lateRegistrations.inPeriod}
                label="Raised in the period"
                to={at('/profiles/schedule-alerts', { type: 'LATE_REGISTRATION', from, to })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.tickets && (
          <WidgetCard title="Support tickets" to={at('/support/tickets')}>
            <FigureGrid>
              <StatFigure value={d.tickets.open} label="Open" tone="red" to={at('/support/tickets', { status: 'OPEN' })} />
              <StatFigure
                value={d.tickets.inProgress}
                label="In progress"
                tone="blue"
                to={at('/support/tickets', { status: 'IN_PROGRESS' })}
              />
              <StatFigure
                value={d.tickets.unassigned}
                label="Unassigned"
                tone="amber"
                to={at('/support/tickets', { status: 'OPEN,IN_PROGRESS', assigneeId: 'none' })}
              />
              <StatFigure value={d.tickets.repeatedOpen} label="Repeated complaints" to={at('/support/repeated-complaints')} />
              <StatFigure
                value={d.tickets.createdInPeriod}
                label="Created in the period"
                to={at('/support/tickets', { status: 'OPEN,IN_PROGRESS,RESOLVED,CLOSED', from, to })}
              />
              <StatFigure value={d.tickets.resolvedInPeriod} label="Resolved in the period" tone="green" />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.visitRequests && (
          <WidgetCard title="Farmer visit requests" to={at('/profiles/farmer-visit-requests')}>
            <FigureGrid>
              <StatFigure
                value={d.visitRequests.scheduled}
                label="Scheduled"
                tone="blue"
                to={at('/profiles/farmer-visit-requests', { status: 'SCHEDULED' })}
              />
              <StatFigure
                value={d.visitRequests.doneInPeriod}
                label="Visited in the period"
                tone="green"
                to={at('/profiles/farmer-visit-requests', { status: 'VISIT_DONE', from, to })}
              />
              <StatFigure
                value={d.visitRequests.notCompletedInPeriod}
                label="Not completed in the period"
                tone="red"
                to={at('/profiles/farmer-visit-requests', { status: 'NOT_COMPLETED', from, to })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.pendingContent && (
          <WidgetCard
            title="Pending education"
            note="Mandatory farmer videos / articles not completed"
            to={link('/content/farmer-education')}
          >
            <FigureGrid cols={2}>
              <StatFigure
                value={d.pendingContent.farmers}
                label="Farmers with pending items"
                tone="amber"
                to={link('/content/farmer-education')}
              />
              <StatFigure value={d.pendingContent.items} label="Mandatory items" to={link('/content/farmer-education')} />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.cropResults && (
          <WidgetCard title="Crop results" to={at('/monitoring/crop-results', { from, to })}>
            <FigureGrid cols={2}>
              <StatFigure
                value={d.cropResults.inPeriod}
                label="Submitted in the period"
                to={at('/monitoring/crop-results', { from, to })}
              />
              <StatFigure value={d.cropResults.farmers} label="Farmers" />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.dealerEnquiries && (
          <WidgetCard title="Dealer enquiries" to={at('/monitoring/dealer-enquiries')}>
            <FigureGrid>
              <StatFigure
                value={d.dealerEnquiries.new}
                label="New"
                tone="orange"
                to={at('/monitoring/dealer-enquiries', { status: 'NEW' })}
              />
              <StatFigure
                value={d.dealerEnquiries.active}
                label="In progress"
                tone="blue"
                to={at('/monitoring/dealer-enquiries', { status: 'NEW,UNDER_REVIEW,CONTACTED' })}
              />
              <StatFigure
                value={d.dealerEnquiries.inPeriod}
                label="Received in the period"
                to={at('/monitoring/dealer-enquiries', { from, to })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.topFarmers && <TopFarmersCard d={d} link={link} at={at} />}
      </div>
    </div>
  );
}

const DONUT_COLORS = { completed: '#16a34a', upcoming: '#257de0', missed: '#dc2626' };

function ScheduleCard({ d, at }: { d: FarmerDashboard; at: DashboardLinkFn }) {
  const s = d.schedule!;
  const { from, to, today } = d.period;
  const sm = (params: Record<string, string>) => at('/profiles/schedule-monitoring', params);
  return (
    <WidgetCard title="Activity compliance" note="Plantation activities due in the period" className="xl:col-span-2" to={sm({ from, to })}>
      <div className="grid gap-4 md:grid-cols-[auto_1fr]">
        <Donut
          parts={[
            { label: 'Completed', value: s.completed, color: DONUT_COLORS.completed },
            { label: 'Upcoming', value: s.upcoming, color: DONUT_COLORS.upcoming },
            { label: 'Missed', value: s.missed, color: DONUT_COLORS.missed },
          ]}
          center={percent(s.compliancePercent)}
          centerLabel="Compliance = completed ÷ (completed + missed)"
        />
        <FigureGrid cols={4}>
          <StatFigure value={s.dueInPeriod} label="Due in the period" to={sm({ from, to })} />
          <StatFigure value={s.completed} label="Completed" tone="green" to={sm({ from, to, status: 'COMPLETED' })} />
          <StatFigure
            value={s.completedLate}
            label="Completed late"
            tone="amber"
            to={sm({ from, to, status: 'COMPLETED', completedLate: 'true' })}
          />
          <StatFigure value={s.missed} label="Missed" tone="red" to={sm({ from, to, status: 'MISSED' })} />
          <StatFigure value={s.upcoming} label="Upcoming" tone="blue" to={sm({ from, to, status: 'UPCOMING,DUE_TODAY' })} />
          <StatFigure value={s.dueToday} label="Due today" to={sm({ from: today, to: today })} />
          <StatFigure
            value={s.completedToday}
            label="Completed today"
            tone="green"
            to={sm({ from: today, to: today, status: 'COMPLETED' })}
          />
          <StatFigure
            value={s.missedToday}
            label="Missed today"
            tone="red"
            to={at('/profiles/schedule-alerts', { type: 'MISSED_ACTIVITY', from: today, to: today })}
          />
        </FigureGrid>
      </div>
    </WidgetCard>
  );
}

function TopFarmersCard({ d, link, at }: { d: FarmerDashboard; link: DashboardLinkFn; at: DashboardLinkFn }) {
  const ranking = at('/monitoring/farmer-ranking', { period: 'custom', from: d.period.from, to: d.period.to });
  const rows = d.topFarmers!;
  return (
    <WidgetCard title="Top farmers by app usage" note="Top 5 by app visits in the period" to={ranking}>
      {rows.length ? (
        <ol className="space-y-2">
          {rows.map((r) => {
            const to = link(`/profiles/farmers/${encodeURIComponent(r.farmer.id)}`);
            return (
              <li key={r.farmer.id} className="flex items-center gap-3 text-sm">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                  {r.rank}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {to ? (
                    <Link to={to} className="font-medium text-brand-700 hover:underline">
                      {r.farmer.name}
                    </Link>
                  ) : (
                    <span className="font-medium text-slate-800">{r.farmer.name}</span>
                  )}
                  <span className="ml-1.5 font-mono text-xs text-slate-500">{r.farmer.code}</span>
                </span>
                <span className="shrink-0 text-right text-xs text-slate-600">
                  <span className="font-semibold text-slate-900">{fmt(r.visits)}</span> visits · {duration(r.totalTimeSec)}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="text-sm text-slate-500">No app visits in the period.</p>
      )}
      {ranking && (
        <Link to={ranking} className="mt-3 inline-block text-xs font-medium text-brand-700 hover:underline">
          View ranking
        </Link>
      )}
    </WidgetCard>
  );
}
