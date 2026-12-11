import { sctDashboardApi, type OfficerDashboard, type RecentRecognition } from '@/api/dashboard.api';
import { Badge } from '@/components/common/Badge';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import {
  BarList,
  DashboardError,
  DashboardFilterBar,
  FigureGrid,
  SkeletonTiles,
  StatFigure,
  StatusChips,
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
 * rankings or KPIs. Each widget only when the server returned it.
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

function OfficerWidgets({ d }: { d: OfficerDashboard }) {
  const link = useDashboardLink();
  const { from, to, today } = d.period;
  const tasks = (status: string) => link('/field/officer-tasks', { from: today, to: today, status });
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {d.officers && (
        <WidgetCard title="Officers" to={link('/profiles/officers')}>
          <FigureGrid cols={4}>
            <StatFigure value={d.officers.total} label="Total" to={link('/profiles/officers')} />
            <StatFigure
              value={d.officers.byStatus.ACTIVE}
              label="Active"
              tone="green"
              to={link('/profiles/officers', { status: 'ACTIVE' })}
            />
            <StatFigure
              value={d.officers.byStatus.SUSPENDED}
              label="Suspended"
              tone="amber"
              to={link('/profiles/officers', { status: 'SUSPENDED' })}
            />
            <StatFigure
              value={d.officers.byStatus.DEACTIVATED}
              label="Deactivated"
              tone="gray"
              to={link('/profiles/officers', { status: 'DEACTIVATED' })}
            />
          </FigureGrid>
          <p className="mt-3 mb-1 text-xs font-medium text-slate-500">By designation</p>
          <BarList
            rows={d.officers.byDesignation.map((r) => ({
              key: r.designation?.id ?? 'none',
              label: r.designation?.name ?? 'No designation',
              value: r.count,
              to: r.designation ? link('/profiles/officers', { designationId: r.designation.id }) : undefined,
            }))}
            empty="No officers yet."
          />
        </WidgetCard>
      )}
      {d.tasksToday && (
        <WidgetCard title="Today's tasks" to={link('/field/officer-tasks', { from: today, to: today })}>
          <StatusChips
            items={[
              { status: 'pending', label: 'Pending', value: d.tasksToday.pending, to: tasks('PENDING') },
              { status: 'inProgress', label: 'In progress', value: d.tasksToday.inProgress, to: tasks('IN_PROGRESS') },
              { status: 'completed', label: 'Completed', value: d.tasksToday.completed, to: tasks('COMPLETED') },
              { status: 'completedLate', label: 'Completed late', value: d.tasksToday.completedLate, to: tasks('COMPLETED_LATE') },
              { status: 'overdue', label: 'Overdue', value: d.tasksToday.overdue, to: tasks('OVERDUE') },
            ]}
          />
        </WidgetCard>
      )}
      {d.taskReports && (
        <WidgetCard title="Task completion reports" to={link('/field/officer-task-reports', { reviewStatus: 'NOT_REVIEWED' })}>
          <StatFigure
            value={d.taskReports.awaitingReview}
            label="Awaiting review"
            tone="orange"
            size="lg"
            to={link('/field/officer-task-reports', { reviewStatus: 'NOT_REVIEWED' })}
          />
        </WidgetCard>
      )}
      {d.visits && (
        <WidgetCard title="Officer visits" to={link('/field/officer-visits', { from, to })}>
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
      {d.criticalFarmers && (
        <WidgetCard title="Critical farmers" note="Now" to={link('/field/critical-farmers')}>
          <FigureGrid>
            <StatFigure
              value={d.criticalFarmers.critical}
              label="Critical"
              tone="red"
              to={link('/field/critical-farmers', { priority: 'CRITICAL' })}
            />
            <StatFigure
              value={d.criticalFarmers.high}
              label="High"
              tone="orange"
              to={link('/field/critical-farmers', { priority: 'HIGH' })}
            />
            <StatFigure
              value={d.criticalFarmers.pendingFollowUp}
              label="Follow-up pending"
              tone="amber"
              to={link('/field/critical-farmers', { priority: 'HIGH,CRITICAL', followUpStatus: 'PENDING' })}
            />
          </FigureGrid>
        </WidgetCard>
      )}
      {d.distributors && (
        <WidgetCard title="Officer–distributor mapping" to={link('/field/officer-distributor-mapping')}>
          <FigureGrid cols={2}>
            <StatFigure
              value={d.distributors.assigned}
              label="Distributors with an officer"
              tone="green"
              to={link('/field/officer-distributor-mapping', { mapped: 'mapped' })}
            />
            <StatFigure
              value={d.distributors.unassigned}
              label="Distributors without an officer"
              tone="red"
              to={link('/field/officer-distributor-mapping', { mapped: 'unmapped' })}
            />
          </FigureGrid>
        </WidgetCard>
      )}
      {d.weeklyReports && (
        <WidgetCard title="Weekly distributor reports" to={link('/field/weekly-reports')}>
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
        <WidgetCard title="Recent recognitions" to={link('/field/recognition')}>
          {d.recognitions.length ? (
            <ul className="space-y-2">
              {d.recognitions.map((r) => (
                <li key={r.id} className="text-sm">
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
  );
}
