import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Activity, KeyRound, LogIn, MonitorSmartphone, ShieldCheck, UsersRound } from 'lucide-react';
import { dashboardApi } from '@/api/audit.api';
import { DASHBOARD_VIEW_LABEL, DASHBOARD_VIEWS, DASHBOARD_WIDGET_PERMISSIONS, type DashboardView } from '@/api/dashboard.api';
import { useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Spinner } from '@/components/common/Spinner';
import { Tabs } from '@/components/common/Tabs';
import { PermissionSummary } from '@/components/access/PermissionSummary';
import { DonutChart, SplitBar, STATUS, type Slice } from '@/components/charts/Charts';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, timeAgo } from '@/lib/format';
import { actionLabel, actionTone } from '../audit/auditFormat';
import { FigureGrid, holdsAnyWidget, KpiTile, StatFigure, WidgetCard } from './dashboardParts';
import { DistributorDashboardView } from './DistributorDashboardView';
import { FarmerDashboardView } from './FarmerDashboardView';
import { LoginActivityChart } from './LoginActivityChart';
import { OfficerDashboardView } from './OfficerDashboardView';

const RANGES = [7, 30, 90] as const;
const nf = new Intl.NumberFormat();
const compact = (n: number) => (n >= 10000 ? new Intl.NumberFormat(undefined, { notation: 'compact' }).format(n) : nf.format(n));

/**
 * Dashboard (Admin Panel §5 / DA01 / A01): view tabs Overview | Farmers | Distributors | Officers (`?view=`). A view
 * tab is shown when the user holds every permission of at least one of its widgets (DASHBOARD_WIDGET_PERMISSIONS);
 * Overview (the RBAC starter widgets) always. Default: Farmers, else Distributors, else Officers, else Overview.
 */
export function DashboardPage() {
  const { can } = useCan();
  const [searchParams, setSearchParams] = useSearchParams();
  const visible: Record<DashboardView, boolean> = {
    overview: true,
    farmers: holdsAnyWidget(can, DASHBOARD_WIDGET_PERMISSIONS.farmers),
    distributors: holdsAnyWidget(can, DASHBOARD_WIDGET_PERMISSIONS.distributors),
    officers: holdsAnyWidget(can, DASHBOARD_WIDGET_PERMISSIONS.officers),
  };
  const fallback = (['farmers', 'distributors', 'officers'] as const).find((v) => visible[v]) ?? 'overview';
  const requested = searchParams.get('view') as DashboardView | null;
  const view: DashboardView = requested && DASHBOARD_VIEWS.includes(requested) && visible[requested] ? requested : fallback;

  return (
    <>
      <Tabs
        items={DASHBOARD_VIEWS.map((v) => ({ value: v, label: DASHBOARD_VIEW_LABEL[v], hidden: !visible[v] }))}
        value={view}
        onChange={(v) =>
          setSearchParams(
            (prev) => {
              const next = new URLSearchParams(prev);
              next.set('view', v);
              return next;
            },
            { replace: true },
          )
        }
      />
      {view === 'farmers' ? (
        <FarmerDashboardView />
      ) : view === 'distributors' ? (
        <DistributorDashboardView />
      ) : view === 'officers' ? (
        <OfficerDashboardView />
      ) : (
        <OverviewView />
      )}
    </>
  );
}

/**
 * Overview: the RBAC starter dashboard. KPI row (single numbers, no charts) → sign-in activity (stacked columns over
 * time) with the users-by-status donut beside it → recent activity with the roles / permissions status splits → your
 * access. Every chart sits in a titled card with its period ("Now" / "Last N days").
 */
function OverviewView() {
  const { roles, permissions, isSuperAdmin } = useAppSelector((s) => s.access);
  const { can, canAll } = useCan();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);

  const stats = useAsync(() => dashboardApi.stats(), []);
  const activity = useAsync(() => dashboardApi.loginActivity(range), [range]);
  const showRecent = canAll(['dashboard:view', 'audit_logs:list']);
  const recent = useAsync(() => dashboardApi.recentActivity(8), [], showRecent);
  const s = stats.data;

  /** A tile's number: the value, a placeholder while loading, "—" when the stats could not be loaded. */
  const kpi = (value: number | undefined) =>
    value !== undefined ? (
      compact(value)
    ) : stats.loading ? (
      <span className="inline-block h-8 w-16 animate-pulse rounded bg-slate-100" />
    ) : (
      '—'
    );
  /** The list pre-filtered by status (`?status=`), only when the user may open it. */
  const statusLink = (path: '/users' | '/roles', perm: string, status?: string) =>
    can(perm) ? (status ? `${path}?status=${status}` : path) : undefined;
  const permissionsLink = (status: string) => (can('permissions:list') ? `/permissions?tab=list&status=${status}` : undefined);
  const failing = !!s && s.logins.today.failed > 0 && s.logins.today.failed >= s.logins.today.successful;
  /** Stats-based cards: their content, a spinner while loading, a short message after an error (shown above). */
  const statsBody = (body: () => ReactNode) =>
    s ? (
      body()
    ) : stats.loading ? (
      <div className="flex h-40 items-center justify-center">
        <Spinner className="size-5" />
      </div>
    ) : (
      <p className="text-sm text-slate-500">These figures could not be loaded.</p>
    );

  return (
    <>
      {stats.error && (
        <div className="mb-4">
          <Alert tone="error">{stats.error}</Alert>
        </div>
      )}

      {/* KPI row: a single number each, so no chart. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5" role="group" aria-label="Key figures">
        <KpiTile
          icon={UsersRound}
          tone="green"
          label="Users"
          to={can('users:list') ? '/users' : undefined}
          value={kpi(s?.users.total)}
          sub={
            s ? (
              <SubLine
                text={`${nf.format(s.users.active)} active · ${nf.format(s.users.inactive)} inactive`}
                note={s.users.locked > 0 ? `${s.users.locked} locked` : s.users.newToday > 0 ? `${s.users.newToday} new today` : undefined}
                tone={s.users.locked > 0 ? 'amber' : 'green'}
              />
            ) : (
              NBSP
            )
          }
        />
        <KpiTile
          icon={ShieldCheck}
          tone="orange"
          label="Roles"
          to={can('roles:list') ? '/roles' : undefined}
          value={kpi(s?.roles.total)}
          sub={s ? `${nf.format(s.roles.active)} active · ${nf.format(s.roles.inactive)} inactive` : NBSP}
        />
        <KpiTile
          icon={KeyRound}
          tone="blue"
          label="Permissions"
          to={can('permissions:list') ? '/permissions' : undefined}
          value={kpi(s?.permissions.total)}
          sub={s ? `${nf.format(s.modules.total)} modules · ${nf.format(s.menus.total)} menu items` : NBSP}
        />
        <KpiTile
          icon={MonitorSmartphone}
          tone="orange"
          label="Active sessions"
          value={kpi(s?.sessions.active)}
          sub="Signed-in devices, all users"
        />
        <KpiTile
          icon={LogIn}
          tone={failing ? 'red' : 'green'}
          label="Sign-ins today"
          to={can('audit_logs:list') ? '/audit-logs?tab=logins' : undefined}
          value={kpi(s?.logins.today.successful)}
          sub={
            s ? (
              <SubLine
                text={`${nf.format(s.logins.today.failed)} failed attempt(s)`}
                note={failing ? 'More failures than sign-ins' : undefined}
                tone="red"
              />
            ) : (
              NBSP
            )
          }
        />
      </div>

      {/* Row 1: the trend (2 columns) with the users donut beside it. */}
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section aria-label="Sign-in activity" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Sign-in activity</h2>
              <p className="text-xs text-slate-500">Attempts per day, by result · last {range} days</p>
            </div>
            <div
              className="inline-flex rounded-lg bg-brand-50 p-0.5 text-xs font-medium ring-1 ring-brand-100"
              role="group"
              aria-label="Period"
            >
              {RANGES.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRange(r)}
                  aria-pressed={range === r}
                  className={
                    range === r
                      ? 'rounded-md bg-accent-100 px-2.5 py-1 font-semibold text-accent-700 shadow-sm'
                      : 'px-2.5 py-1 text-slate-600 hover:text-slate-900'
                  }
                >
                  {r} days
                </button>
              ))}
            </div>
          </div>
          {activity.error ? (
            <Alert tone="error">{activity.error}</Alert>
          ) : activity.data ? (
            <div className={activity.loading ? 'opacity-60 transition-opacity' : undefined}>
              <LoginActivityChart days={activity.data} />
            </div>
          ) : (
            <div className="flex h-56 items-center justify-center">
              <Spinner className="size-6" />
            </div>
          )}
        </section>

        <WidgetCard title="Users by status" note="Now · all accounts (deleted excluded)" to={statusLink('/users', 'users:list')}>
          {statsBody(() => (
            <>
              <DonutChart
                title="Users by status"
                centerLabel="users"
                slices={[
                  {
                    key: 'active',
                    label: 'Active',
                    value: s!.users.active,
                    color: STATUS.good,
                    to: statusLink('/users', 'users:list', 'active'),
                  },
                  {
                    key: 'inactive',
                    label: 'Inactive',
                    value: s!.users.inactive,
                    color: STATUS.neutral,
                    to: statusLink('/users', 'users:list', 'inactive'),
                  },
                ]}
              />
              <div className="mt-4 border-t border-slate-100 pt-3">
                <FigureGrid cols={2}>
                  <StatFigure
                    value={s!.users.locked}
                    label="Locked now"
                    tone={s!.users.locked > 0 ? 'amber' : 'default'}
                    to={statusLink('/users', 'users:list', 'locked')}
                    hint="Temporarily locked after failed sign-ins; also counted as Active or Inactive above"
                  />
                  <StatFigure value={s!.users.newToday} label="New today" tone={s!.users.newToday > 0 ? 'green' : 'default'} />
                </FigureGrid>
              </div>
            </>
          ))}
        </WidgetCard>
      </div>

      {/* Row 2: the recent-activity feed (2 columns) with the roles / permissions status splits beside it. */}
      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section aria-label="Recent activity" className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 xl:col-span-2">
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Activity className="size-4 text-accent-500" aria-hidden /> Recent activity
              </h2>
              <p className="text-xs text-slate-500">The latest recorded changes</p>
            </div>
            {showRecent && (
              <Link to="/audit-logs" className="text-xs font-medium text-brand-700 hover:underline">
                View all
              </Link>
            )}
          </div>
          {!showRecent ? (
            <p className="text-sm text-slate-500">You need audit_logs:list to see recent activity.</p>
          ) : recent.error ? (
            <Alert tone="error">{recent.error}</Alert>
          ) : recent.loading && !recent.data ? (
            <div className="flex justify-center py-8">
              <Spinner className="size-5" />
            </div>
          ) : recent.data?.length ? (
            <ol className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {recent.data.map((e) => (
                <li key={e.id} className="flex items-start gap-3 text-sm">
                  <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-brand-400 ring-2 ring-brand-100" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={actionTone(e.action)}>{actionLabel(e.action)}</Badge>
                      {e.entityType && <span className="text-xs text-slate-500">{e.entityType}</span>}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-slate-500">
                      {e.actor?.name ?? 'System'} · <time title={formatDateTime(e.createdAt)}>{timeAgo(e.createdAt)}</time>
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-500">Nothing recorded yet.</p>
          )}
        </section>

        <WidgetCard title="Roles & permissions" note="Now · by status">
          {statsBody(() => (
            <div className="space-y-5">
              <StatusSplit
                label="Roles"
                total={s!.roles.total}
                to={statusLink('/roles', 'roles:list')}
                parts={[
                  {
                    key: 'active',
                    label: 'Active',
                    value: s!.roles.active,
                    color: STATUS.good,
                    to: statusLink('/roles', 'roles:list', 'active'),
                  },
                  {
                    key: 'inactive',
                    label: 'Inactive',
                    value: s!.roles.inactive,
                    color: STATUS.neutral,
                    to: statusLink('/roles', 'roles:list', 'inactive'),
                  },
                ]}
              />
              <StatusSplit
                label="Permissions"
                total={s!.permissions.total}
                to={can('permissions:list') ? '/permissions?tab=list' : undefined}
                parts={[
                  { key: 'active', label: 'Active', value: s!.permissions.active, color: STATUS.good, to: permissionsLink('active') },
                  {
                    key: 'inactive',
                    label: 'Inactive',
                    value: s!.permissions.inactive,
                    color: STATUS.neutral,
                    to: permissionsLink('inactive'),
                  },
                ]}
              />
              <div className="border-t border-slate-100 pt-3">
                <FigureGrid cols={2}>
                  <StatFigure
                    value={s!.modules.total}
                    label="Modules"
                    to={can('permissions:list') && can('modules:list') ? '/permissions?tab=modules' : undefined}
                  />
                  <StatFigure
                    value={s!.menus.total}
                    label="Menu items"
                    to={can('permissions:list') && can('menus:list') ? '/permissions?tab=menus' : undefined}
                  />
                </FigureGrid>
              </div>
            </div>
          ))}
        </WidgetCard>
      </div>

      <section aria-label="Your access" className="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">Your access</h2>
          <p className="text-sm text-slate-500">
            {roles.map((r) => r.name).join(', ') || 'No roles'}
            {isSuperAdmin ? ' · every permission' : ` · ${Object.keys(permissions).length} permission(s)`}
          </p>
        </div>
        <PermissionSummary
          permissions={Object.entries(permissions).map(([key, scope]) => ({ key, scope }))}
          emptyText="You have no permissions yet."
        />
      </section>
    </>
  );
}

const NBSP = ' ';

/**
 * A KPI sub-line with an optional warning badge (e.g. "2 locked", "More failures than sign-ins"). The tile's sub-line is
 * one truncated line and the five-column tiles are narrow, so the badge comes first: the plain text is what gets cut,
 * never the warning. The full line is in the tooltip.
 */
function SubLine({ text, note, tone }: { text: string; note?: string; tone: BadgeTone }) {
  return (
    <span title={note ? `${note} · ${text}` : text}>
      {note && (
        <>
          <Badge tone={tone}>{note}</Badge>{' '}
        </>
      )}
      {text}
    </span>
  );
}

/** One status split (100% bar + legend) with its name and total, e.g. Roles: 4 active / 0 inactive. */
function StatusSplit({ label, total, to, parts }: { label: string; total: number; to?: string; parts: Slice[] }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        {to ? (
          <Link to={to} className="font-medium text-brand-700 hover:underline">
            {label}
          </Link>
        ) : (
          <span className="font-medium text-slate-700">{label}</span>
        )}
        <span className="text-slate-500">
          <span className="font-semibold text-slate-900 tabular-nums">{nf.format(total)}</span> in total
        </span>
      </div>
      <SplitBar title={`${label} by status`} parts={parts} />
    </div>
  );
}
