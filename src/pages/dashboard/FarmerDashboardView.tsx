import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { CalendarCheck, CalendarX, LifeBuoy, Store, UserCheck, Users, type LucideIcon } from 'lucide-react';
import { sctDashboardApi, type FarmerDashboard } from '@/api/dashboard.api';
import { DonutChart, SplitBar, STATUS } from '@/components/charts/Charts';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import {
  BarList,
  DashboardError,
  DashboardFilterBar,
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
 *
 * Layout (dashboard standard): KPI row → registrations trend (2 columns) beside the farmer status donut → activity
 * compliance donut (2 columns) beside the open-tickets donut → ranked bars (districts 2 columns, top farmers) → six
 * figure cards (two full rows).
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

interface Kpi {
  label: string;
  value: number;
  to: string | undefined;
  tone: 'green' | 'orange' | 'blue' | 'red';
  icon: LucideIcon;
  sub: string;
}

/** A small uppercase heading that groups figures inside a card ("In the period", "Today"). */
function GroupLabel({ children }: { children: ReactNode }) {
  return <h3 className="mb-1 px-3 text-xs font-medium tracking-wide text-slate-500 uppercase">{children}</h3>;
}

function FarmerWidgets({ d }: { d: FarmerDashboard }) {
  const link = useDashboardLink();
  const { from, to, today } = d.period;
  const loc = d.filters.locationId ?? undefined;
  /** Links of a list that has a location filter: the view's location is carried along. */
  const at: DashboardLinkFn = (path, params) => link(path, { ...params, locationId: params?.locationId ?? loc });
  const kpis = [
    d.farmers && {
      label: 'Total farmers',
      value: d.farmers.total,
      to: at('/profiles/farmers'),
      tone: 'green',
      icon: Users,
      sub: `${fmt(d.farmers.active)} active · ${fmt(d.farmers.inactive)} inactive`,
    },
    d.network.activeOfficers !== null && {
      label: 'Officers',
      value: d.network.activeOfficers,
      to: link('/profiles/officers', { status: 'ACTIVE' }),
      tone: 'blue',
      icon: UserCheck,
      sub: 'Active now',
    },
    d.network.activeDistributors !== null && {
      label: 'Distributors',
      value: d.network.activeDistributors,
      to: link('/profiles/distributors', { status: 'ACTIVE' }),
      tone: 'orange',
      icon: Store,
      sub: 'Active now',
    },
    d.schedule && {
      label: "Today's activities",
      value: d.schedule.dueToday,
      to: at('/profiles/schedule-monitoring', { from: today, to: today }),
      tone: 'green',
      icon: CalendarCheck,
      sub: `${fmt(d.schedule.completedToday)} completed · ${fmt(d.schedule.missedToday)} missed today`,
    },
    d.schedule && {
      label: 'Missed activities',
      value: d.schedule.missed,
      to: at('/profiles/schedule-monitoring', { from, to, status: 'MISSED' }),
      tone: 'red',
      icon: CalendarX,
      sub: `In the period · ${percent(d.schedule.compliancePercent)} compliance`,
    },
    d.tickets && {
      label: 'Open tickets',
      value: d.tickets.open + d.tickets.inProgress,
      to: at('/support/tickets', { status: 'OPEN,IN_PROGRESS' }),
      tone: 'orange',
      icon: LifeBuoy,
      sub: `${fmt(d.tickets.open)} open · ${fmt(d.tickets.inProgress)} in progress`,
    },
  ].filter((k): k is Kpi => !!k);

  return (
    <div className="space-y-6">
      {kpis.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6" aria-label="Key figures" role="group">
          {kpis.map((k) => (
            <KpiTile key={k.label} label={k.label} value={k.value} to={k.to} tone={k.tone} icon={k.icon} sub={k.sub} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Row 1: the trend (2 columns) with the farmer status split beside it. */}
        {d.registrations && (
          <WidgetCard
            title="Farmer registrations"
            note={`In the period · per ${d.registrations.bucket}`}
            className="xl:col-span-2"
            to={at('/profiles/farmers', { registeredFrom: from, registeredTo: to })}
          >
            <MiniBarChart points={d.registrations.points} bucket={d.registrations.bucket} />
          </WidgetCard>
        )}
        {d.farmers && (
          <WidgetCard title="Farmers" note="Now by status · registered in the period" to={at('/profiles/farmers')}>
            <DonutChart
              title="Farmers by status"
              centerLabel="farmers"
              legendPosition="bottom"
              empty="No farmers yet."
              slices={[
                {
                  key: 'active',
                  label: 'Active',
                  value: d.farmers.active,
                  color: STATUS.good,
                  to: at('/profiles/farmers', { status: 'ACTIVE' }),
                },
                { key: 'inactive', label: 'Inactive', value: d.farmers.inactive, color: STATUS.neutral },
              ]}
            />
            <div className="mt-4 border-t border-slate-100 pt-3">
              <FigureGrid cols={2}>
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
            </div>
          </WidgetCard>
        )}

        {/* Row 2: activity compliance (2 columns) with the open tickets split beside it. */}
        {d.schedule && <ScheduleCard d={d} at={at} />}
        {d.tickets && <TicketsCard d={d} at={at} />}

        {/* Row 3: rankings — the long district list (2 columns) beside the top 5 farmers, so the six figure cards below
            fill two full rows. */}
        {d.byDistrict && (
          <WidgetCard title="Farmers by district" note="Now · top 10 districts" className="xl:col-span-2">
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
        {d.topFarmers && <TopFarmersCard d={d} link={link} at={at} />}

        {/* Then the figure cards. */}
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
            <p className="mt-2 px-3 text-xs text-slate-500">A farmer can miss both.</p>
          </WidgetCard>
        )}
        {d.visitRequests && (
          <WidgetCard
            title="Farmer visit requests"
            note="Scheduled now · outcomes in the period"
            to={at('/profiles/farmer-visit-requests')}
          >
            <GroupLabel>Now</GroupLabel>
            <FigureGrid cols={2}>
              <StatFigure
                value={d.visitRequests.scheduled}
                label="Scheduled"
                tone="blue"
                to={at('/profiles/farmer-visit-requests', { status: 'SCHEDULED' })}
              />
            </FigureGrid>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <GroupLabel>Outcomes in the period</GroupLabel>
              <div className="px-3">
                <SplitBar
                  title="Visit outcomes in the period"
                  parts={[
                    {
                      key: 'done',
                      label: 'Visited',
                      value: d.visitRequests.doneInPeriod,
                      color: STATUS.good,
                      to: at('/profiles/farmer-visit-requests', { status: 'VISIT_DONE', from, to }),
                    },
                    {
                      key: 'notCompleted',
                      label: 'Not completed',
                      value: d.visitRequests.notCompletedInPeriod,
                      color: STATUS.critical,
                      to: at('/profiles/farmer-visit-requests', { status: 'NOT_COMPLETED', from, to }),
                    },
                  ]}
                />
              </div>
            </div>
          </WidgetCard>
        )}
        {d.lateRegistrations && (
          <WidgetCard
            title="Late registrations"
            note="Open now · raised in the period"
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
        {d.dealerEnquiries && (
          <WidgetCard title="Dealer enquiries" note="Now · received in the period" to={at('/monitoring/dealer-enquiries')}>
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
        {d.pendingContent && (
          <WidgetCard
            title="Pending education"
            note="Now · mandatory farmer videos / articles not completed"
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
          <WidgetCard title="Crop results" note="In the period" to={at('/monitoring/crop-results', { from, to })}>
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
      </div>
    </div>
  );
}

function ScheduleCard({ d, at }: { d: FarmerDashboard; at: DashboardLinkFn }) {
  const s = d.schedule!;
  const { from, to, today } = d.period;
  const sm = (params: Record<string, string>) => at('/profiles/schedule-monitoring', params);
  return (
    <WidgetCard
      title="Activity compliance"
      note="In the period · plantation activities by due date"
      className="xl:col-span-2"
      to={sm({ from, to })}
    >
      <div className="grid items-center gap-6 md:grid-cols-2">
        {/* completed + upcoming + missed = due in the period (every non-superseded activity is in exactly one state), so the
            centre keeps the kit default (the total). Compliance uses another base (completed + missed) and is a figure. */}
        <DonutChart
          title="Activities due in the period by status"
          centerLabel="due"
          empty="No activities due in the period."
          slices={[
            { key: 'completed', label: 'Completed', value: s.completed, color: STATUS.good, to: sm({ from, to, status: 'COMPLETED' }) },
            {
              key: 'upcoming',
              label: 'Upcoming',
              value: s.upcoming,
              color: STATUS.info,
              to: sm({ from, to, status: 'UPCOMING,DUE_TODAY' }),
            },
            { key: 'missed', label: 'Missed', value: s.missed, color: STATUS.critical, to: sm({ from, to, status: 'MISSED' }) },
          ]}
        />
        <div className="space-y-4">
          <div>
            <GroupLabel>In the period</GroupLabel>
            <FigureGrid cols={3}>
              <StatFigure
                value={percent(s.compliancePercent)}
                label="Compliance"
                tone="green"
                hint="Completed (incl. late) ÷ (completed + missed)"
              />
              <StatFigure value={s.dueInPeriod} label="Due in the period" to={sm({ from, to })} />
              <StatFigure
                value={s.completedLate}
                label="Completed late"
                tone="amber"
                to={sm({ from, to, status: 'COMPLETED', completedLate: 'true' })}
              />
            </FigureGrid>
          </div>
          <div className="border-t border-slate-100 pt-3">
            <GroupLabel>Today</GroupLabel>
            <FigureGrid cols={3}>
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
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-500">Compliance = completed (incl. late) ÷ (completed + missed).</p>
    </WidgetCard>
  );
}

function TicketsCard({ d, at }: { d: FarmerDashboard; at: DashboardLinkFn }) {
  const t = d.tickets!;
  const { from, to } = d.period;
  return (
    <WidgetCard title="Support tickets" note="Open now · created / resolved in the period" to={at('/support/tickets')}>
      <DonutChart
        title="Open tickets by status"
        centerLabel="open"
        legendPosition="bottom"
        empty="No open tickets."
        slices={[
          { key: 'open', label: 'Open', value: t.open, color: STATUS.critical, to: at('/support/tickets', { status: 'OPEN' }) },
          {
            key: 'inProgress',
            label: 'In progress',
            value: t.inProgress,
            color: STATUS.warning,
            to: at('/support/tickets', { status: 'IN_PROGRESS' }),
          },
        ]}
      />
      <div className="mt-4 border-t border-slate-100 pt-3">
        <GroupLabel>Now</GroupLabel>
        <FigureGrid cols={2}>
          <StatFigure
            value={t.unassigned}
            label="Unassigned"
            tone="amber"
            to={at('/support/tickets', { status: 'OPEN,IN_PROGRESS', assigneeId: 'none' })}
          />
          <StatFigure value={t.repeatedOpen} label="Repeated complaints" to={at('/support/repeated-complaints')} />
        </FigureGrid>
      </div>
      <div className="mt-3 border-t border-slate-100 pt-3">
        <GroupLabel>In the period</GroupLabel>
        <FigureGrid cols={2}>
          <StatFigure
            value={t.createdInPeriod}
            label="Created in the period"
            to={at('/support/tickets', { status: 'OPEN,IN_PROGRESS,RESOLVED,CLOSED', from, to })}
          />
          <StatFigure value={t.resolvedInPeriod} label="Resolved in the period" tone="green" />
        </FigureGrid>
      </div>
    </WidgetCard>
  );
}

function TopFarmersCard({ d, link, at }: { d: FarmerDashboard; link: DashboardLinkFn; at: DashboardLinkFn }) {
  const ranking = at('/monitoring/farmer-ranking', { period: 'custom', from: d.period.from, to: d.period.to });
  return (
    <WidgetCard title="Top farmers by app usage" note="In the period · top 5 by app visits" to={ranking}>
      <BarList
        rows={d.topFarmers!.map((r) => ({
          key: r.farmer.id,
          rank: r.rank,
          label: r.farmer.name,
          sub: r.farmer.code,
          value: r.visits,
          display: `${fmt(r.visits)} visits · ${duration(r.totalTimeSec)}`,
          to: link(`/profiles/farmers/${encodeURIComponent(r.farmer.id)}`),
        }))}
        empty="No app visits in the period."
      />
      {ranking && (
        <Link to={ranking} className="mt-4 inline-block text-xs font-medium text-brand-700 hover:underline">
          View ranking
        </Link>
      )}
    </WidgetCard>
  );
}
