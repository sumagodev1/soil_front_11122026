import { ClipboardList, FileCheck2, MapPin, TriangleAlert, UserCheck, type LucideIcon } from 'lucide-react';
import { sctDashboardApi, type OfficerDashboard, type RecentRecognition } from '@/api/dashboard.api';
import { DonutChart, STATUS } from '@/components/charts/Charts';
import { Badge } from '@/components/common/Badge';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import {
  DashboardError,
  DashboardFilterBar,
  FigureGrid,
  fmt,
  KpiTile,
  SkeletonTiles,
  StatFigure,
  useDashboardFilters,
  useDashboardLink,
  useFillPeriod,
  WidgetCard,
} from './dashboardParts';

const CATEGORY_LABEL: Record<RecentRecognition['category'], string> = {
  EMPLOYEE_OF_THE_MONTH: 'Employee of the Month',
  EMPLOYEE_OF_THE_QUARTER: 'Employee of the Quarter',
  EMPLOYEE_OF_THE_YEAR: 'Employee of the Year',
};

/**
 * Dashboard → Officers (A01): the period only (default this IST week, Monday → today); counts and lists, never scores,
 * rankings or performance KPIs (the top tiles are plain counts). Each widget only when the server returned it.
 */
export function OfficerDashboardView() {
  const f = useDashboardFilters({});
  const dash = useAsync(() => sctDashboardApi.officers(f.query), [f.seq]);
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
      />
      {dash.error ? (
        <DashboardError message={dash.error} onRetry={() => void dash.reload()} />
      ) : !dash.data ? (
        <SkeletonTiles />
      ) : (
        <div className={dash.loading ? 'opacity-60 transition-opacity' : undefined}>
          <OfficerWidgets d={dash.data} />
        </div>
      )}
    </>
  );
}

interface Kpi {
  label: string;
  value: number;
  sub: string;
  to: string | undefined;
  tone: 'green' | 'orange' | 'blue' | 'red';
  icon: LucideIcon;
}

/**
 * Layout (shared dashboard standard): a row of headline counts, then today's tasks (the main chart, two columns) beside
 * officers by status; then the part-to-whole donuts (designation, priority, mapping); figure-only cards and the
 * recognitions list last. Counts only: no rates, scores or rankings (A01).
 */
function OfficerWidgets({ d }: { d: OfficerDashboard }) {
  const link = useDashboardLink();
  const { from, to, today } = d.period;
  const tasks = (status: string) => link('/field/officer-tasks', { from: today, to: today, status });
  const t = d.tasksToday;
  const tasksTotal = t ? t.pending + t.inProgress + t.completed + t.completedLate + t.overdue : 0;

  const kpis = [
    d.officers && {
      label: 'Active officers',
      value: d.officers.byStatus.ACTIVE,
      sub: `${fmt(d.officers.total)} total · ${fmt(d.officers.byStatus.SUSPENDED)} suspended`,
      to: link('/profiles/officers', { status: 'ACTIVE' }),
      tone: 'green',
      icon: UserCheck,
    },
    t && {
      label: 'Tasks today',
      value: tasksTotal,
      sub: `${fmt(t.overdue)} overdue · ${fmt(t.completed + t.completedLate)} completed`,
      to: link('/field/officer-tasks', { from: today, to: today }),
      tone: 'blue',
      icon: ClipboardList,
    },
    d.visits && {
      label: 'Visits in the period',
      value: d.visits.inPeriod,
      sub: `${fmt(d.visits.today)} today · ${fmt(d.visits.pendingAssigned)} assigned pending`,
      to: link('/field/officer-visits', { from, to }),
      tone: 'green',
      icon: MapPin,
    },
    d.taskReports && {
      label: 'Task reports',
      value: d.taskReports.awaitingReview,
      sub: 'Completion reports to review',
      to: link('/field/officer-task-reports', { reviewStatus: 'NOT_REVIEWED' }),
      tone: 'orange',
      icon: FileCheck2,
    },
    d.criticalFarmers && {
      label: 'Critical farmers',
      value: d.criticalFarmers.critical,
      sub: `${fmt(d.criticalFarmers.high)} high · ${fmt(d.criticalFarmers.pendingFollowUp)} follow-up pending`,
      to: link('/field/critical-farmers', { priority: 'CRITICAL' }),
      tone: 'red',
      icon: TriangleAlert,
    },
  ].filter((k): k is Kpi => !!k);

  return (
    <div className="space-y-6">
      {kpis.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" aria-label="Key figures" role="group">
          {kpis.map((k) => (
            <KpiTile key={k.label} label={k.label} value={k.value} sub={k.sub} to={k.to} tone={k.tone} icon={k.icon} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {t && (
          <WidgetCard
            title="Today's tasks"
            note="Today · by current status"
            className="xl:col-span-2"
            to={link('/field/officer-tasks', { from: today, to: today })}
          >
            <div className="max-w-xl">
              <DonutChart
                title="Today's tasks"
                centerLabel="tasks today"
                size={184}
                empty="No officer tasks today."
                slices={[
                  { key: 'pending', label: 'Pending', value: t.pending, color: STATUS.warning, to: tasks('PENDING') },
                  { key: 'inProgress', label: 'In progress', value: t.inProgress, color: STATUS.info, to: tasks('IN_PROGRESS') },
                  { key: 'completed', label: 'Completed', value: t.completed, color: STATUS.good, to: tasks('COMPLETED') },
                  {
                    key: 'completedLate',
                    label: 'Completed late',
                    value: t.completedLate,
                    color: STATUS.serious,
                    to: tasks('COMPLETED_LATE'),
                  },
                  { key: 'overdue', label: 'Overdue', value: t.overdue, color: STATUS.critical, to: tasks('OVERDUE') },
                ]}
              />
            </div>
          </WidgetCard>
        )}

        {d.officers && (
          <WidgetCard title="Officers" note="Now · by account status" to={link('/profiles/officers')}>
            <DonutChart
              title="Officers by status"
              centerLabel="officers"
              legendPosition="bottom"
              empty="No officers yet."
              slices={[
                {
                  key: 'ACTIVE',
                  label: 'Active',
                  value: d.officers.byStatus.ACTIVE,
                  color: STATUS.good,
                  to: link('/profiles/officers', { status: 'ACTIVE' }),
                },
                {
                  key: 'SUSPENDED',
                  label: 'Suspended',
                  value: d.officers.byStatus.SUSPENDED,
                  color: STATUS.serious,
                  to: link('/profiles/officers', { status: 'SUSPENDED' }),
                },
                {
                  key: 'DEACTIVATED',
                  label: 'Deactivated',
                  value: d.officers.byStatus.DEACTIVATED,
                  color: STATUS.neutral,
                  to: link('/profiles/officers', { status: 'DEACTIVATED' }),
                },
              ]}
            />
          </WidgetCard>
        )}

        {d.officers && (
          <WidgetCard title="Officers by designation" note="Now · excluding deactivated" to={link('/profiles/officers')}>
            <DonutChart
              title="Officers by designation"
              centerLabel="officers"
              legendPosition="bottom"
              empty="No officers yet."
              slices={d.officers.byDesignation.map((r) => ({
                key: r.designation?.id ?? 'none',
                label: r.designation?.name ?? 'No designation',
                value: r.count,
                // Designations take the categorical slots in order; "No designation" is not a category.
                color: r.designation ? undefined : STATUS.neutral,
                to: r.designation ? link('/profiles/officers', { designationId: r.designation.id }) : undefined,
              }))}
            />
          </WidgetCard>
        )}

        {d.criticalFarmers && (
          <WidgetCard title="Critical farmers" note="Now · by priority" to={link('/field/critical-farmers')}>
            <DonutChart
              title="Critical farmers by priority"
              centerLabel="farmers"
              legendPosition="bottom"
              empty="No high or critical farmers."
              slices={[
                {
                  key: 'CRITICAL',
                  label: 'Critical',
                  value: d.criticalFarmers.critical,
                  color: STATUS.critical,
                  to: link('/field/critical-farmers', { priority: 'CRITICAL' }),
                },
                {
                  key: 'HIGH',
                  label: 'High',
                  value: d.criticalFarmers.high,
                  color: STATUS.serious,
                  to: link('/field/critical-farmers', { priority: 'HIGH' }),
                },
              ]}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <StatFigure
                value={d.criticalFarmers.pendingFollowUp}
                label="Follow-up pending"
                tone="amber"
                to={link('/field/critical-farmers', { priority: 'HIGH,CRITICAL', followUpStatus: 'PENDING' })}
              />
            </div>
          </WidgetCard>
        )}

        {d.distributors && (
          <WidgetCard
            title="Officer–distributor mapping"
            note="Now · distributors not deactivated"
            to={link('/field/officer-distributor-mapping')}
          >
            <DonutChart
              title="Distributors by officer mapping"
              centerLabel="distributors"
              legendPosition="bottom"
              empty="No distributors yet."
              slices={[
                {
                  key: 'mapped',
                  label: 'With an officer',
                  value: d.distributors.assigned,
                  color: STATUS.good,
                  to: link('/field/officer-distributor-mapping', { mapped: 'mapped' }),
                },
                {
                  key: 'unmapped',
                  label: 'Without an officer',
                  value: d.distributors.unassigned,
                  color: STATUS.critical,
                  to: link('/field/officer-distributor-mapping', { mapped: 'unmapped' }),
                },
              ]}
            />
          </WidgetCard>
        )}

        {d.visits && (
          <WidgetCard title="Officer visits" note="Today · in the period · open now" to={link('/field/officer-visits', { from, to })}>
            <FigureGrid>
              <StatFigure value={d.visits.today} label="Visits today" to={link('/field/officer-visits', { from: today, to: today })} />
              <StatFigure
                value={d.visits.inPeriod}
                label="Visits in the period"
                tone="blue"
                to={link('/field/officer-visits', { from, to })}
              />
              <StatFigure
                value={d.visits.locationMismatchInPeriod}
                label="Location mismatch"
                tone="red"
                to={link('/field/officer-visits', { from, to, locationFlag: 'LOCATION_MISMATCH' })}
              />
              <StatFigure
                value={d.visits.pendingAssigned}
                label="Assigned visits pending"
                tone="orange"
                to={link('/field/officer-visits', { tab: 'assigned', status: 'ASSIGNED' })}
              />
              <StatFigure
                value={d.visits.openEnquiries}
                label="Open farmer enquiries"
                tone="amber"
                to={link('/field/farmer-enquiries', { status: 'OPEN' })}
              />
            </FigureGrid>
          </WidgetCard>
        )}

        {d.weeklyReports && (
          <WidgetCard
            title="Weekly distributor reports"
            note="Review queue now · submitted in the period"
            to={link('/field/weekly-reports')}
          >
            <FigureGrid>
              <StatFigure
                value={d.weeklyReports.awaitingReview}
                label="Awaiting review"
                tone="orange"
                to={link('/field/weekly-reports', { status: 'SUBMITTED' })}
              />
              <StatFigure
                value={d.weeklyReports.clarificationRequired}
                label="Clarification required"
                tone="amber"
                to={link('/field/weekly-reports', { status: 'CLARIFICATION_REQUIRED' })}
              />
              <StatFigure
                value={d.weeklyReports.submittedInPeriod}
                label="Submitted in the period"
                to={link('/field/weekly-reports', { from, to })}
              />
            </FigureGrid>
          </WidgetCard>
        )}

        {d.recognitions && (
          <WidgetCard title="Recent recognitions" note="Latest · recognitions sent" to={link('/field/recognition')}>
            {d.recognitions.length ? (
              <ul className="divide-y divide-slate-100">
                {d.recognitions.map((r) => (
                  <li key={r.id} className="py-2 text-sm first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-slate-800">{r.officer.name}</span>
                      <span className="font-mono text-xs text-slate-500">{r.officer.code}</span>
                      <Badge tone="brand">{CATEGORY_LABEL[r.category] ?? r.category}</Badge>
                    </div>
                    <p className="truncate text-xs text-slate-500">
                      {r.title} · {formatDateTime(r.sentAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No recognitions sent yet.</p>
            )}
          </WidgetCard>
        )}
      </div>
    </div>
  );
}
