import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Activity, KeyRound, LogIn, MonitorSmartphone, ShieldCheck, UsersRound, type LucideIcon } from 'lucide-react';
import { dashboardApi } from '@/api/audit.api';
import { DASHBOARD_VIEW_LABEL, DASHBOARD_VIEWS, DASHBOARD_WIDGET_PERMISSIONS, type DashboardView } from '@/api/dashboard.api';
import { useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Spinner } from '@/components/common/Spinner';
import { Tabs } from '@/components/common/Tabs';
import { PermissionSummary } from '@/components/access/PermissionSummary';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, timeAgo } from '@/lib/format';
import { actionLabel, actionTone } from '../audit/auditFormat';
import { holdsAnyWidget } from './dashboardParts';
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

/** Overview: the RBAC starter dashboard (tiles, sign-in chart, recent activity, your access), unchanged. */
function OverviewView() {
  const { roles, permissions, isSuperAdmin } = useAppSelector((s) => s.access);
  const { can, canAll } = useCan();
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);

  const stats = useAsync(() => dashboardApi.stats(), []);
  const activity = useAsync(() => dashboardApi.loginActivity(range), [range]);
  const showRecent = canAll(['dashboard:view', 'audit_logs:list']);
  const recent = useAsync(() => dashboardApi.recentActivity(8), [], showRecent);
  const s = stats.data;

  return (
    <>
      {stats.error && (
        <div className="mb-4">
          <Alert tone="error">{stats.error}</Alert>
        </div>
      )}

      {/* Stat tiles: a single number each, so no chart. */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Tile
          loading={stats.loading}
          icon={UsersRound}
          tone="green"
          label="Users"
          to={can('users:list') ? '/users' : undefined}
          value={s && compact(s.users.total)}
          sub={s && `${nf.format(s.users.active)} active · ${nf.format(s.users.inactive)} inactive`}
          note={s && (s.users.locked > 0 ? `${s.users.locked} locked` : s.users.newToday > 0 ? `${s.users.newToday} new today` : undefined)}
          noteTone={s && s.users.locked > 0 ? 'amber' : 'green'}
        />
        <Tile
          loading={stats.loading}
          icon={ShieldCheck}
          tone="orange"
          label="Roles"
          to={can('roles:list') ? '/roles' : undefined}
          value={s && compact(s.roles.total)}
          sub={s && `${nf.format(s.roles.active)} active · ${nf.format(s.roles.inactive)} inactive`}
        />
        <Tile
          loading={stats.loading}
          icon={KeyRound}
          tone="green"
          label="Permissions"
          to={can('permissions:list') ? '/permissions' : undefined}
          value={s && compact(s.permissions.total)}
          sub={s && `${nf.format(s.modules.total)} modules · ${nf.format(s.menus.total)} menu items`}
        />
        <Tile
          loading={stats.loading}
          icon={MonitorSmartphone}
          tone="orange"
          label="Active sessions"
          value={s && compact(s.sessions.active)}
          sub="Signed-in devices, all users"
        />
        <Tile
          loading={stats.loading}
          icon={LogIn}
          tone="green"
          label="Sign-ins today"
          to={can('audit_logs:list') ? '/audit-logs?tab=logins' : undefined}
          value={s && compact(s.logins.today.successful)}
          sub={s && `${nf.format(s.logins.today.failed)} failed attempt(s)`}
          note={
            s && s.logins.today.failed > 0 && s.logins.today.failed >= s.logins.today.successful ? 'More failures than sign-ins' : undefined
          }
          noteTone="red"
        />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 xl:grid-cols-3">
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">Sign-in activity</h2>
              <p className="text-xs text-slate-500">Attempts per day, by result</p>
            </div>
            <div
              className="inline-flex rounded-lg bg-brand-50 p-0.5 ring-1 ring-brand-100 text-xs font-medium"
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

        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-base font-semibold">
              <Activity className="size-4 text-accent-500" aria-hidden /> Recent activity
            </h2>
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
            <ol className="space-y-3">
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
      </div>

      <section className="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold">Your access</h2>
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

const TILE_TONES = {
  green: { icon: 'bg-brand-50 text-brand-600 ring-brand-100', bar: 'from-brand-400 to-brand-500' },
  orange: { icon: 'bg-accent-50 text-accent-600 ring-accent-100', bar: 'from-accent-400 to-accent-500' },
} as const;

function Tile({
  icon: Icon,
  tone = 'green',
  label,
  value,
  sub,
  note,
  noteTone = 'gray',
  to,
  loading,
}: {
  icon: LucideIcon;
  tone?: keyof typeof TILE_TONES;
  label: string;
  value: string | null | undefined;
  sub: string | null | undefined;
  note?: string | false | null;
  noteTone?: 'gray' | 'green' | 'amber' | 'red' | null;
  to?: string;
  loading?: boolean;
}) {
  const body = (
    <>
      <span className={`absolute inset-x-0 top-0 h-1 bg-linear-to-r ${TILE_TONES[tone].bar}`} aria-hidden />
      <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
        <span className={`flex size-9 items-center justify-center rounded-lg ring-1 ${TILE_TONES[tone].icon}`}>
          <Icon className="size-[1.125rem]" aria-hidden />
        </span>
        {label}
      </div>
      <p className="mt-2 text-3xl font-semibold text-slate-900">
        {value ?? (loading ? <span className="inline-block h-8 w-16 animate-pulse rounded bg-slate-100" /> : '—')}
      </p>
      <p className="mt-1 truncate text-xs text-slate-500">{sub ?? ' '}</p>
      {note && (
        <div className="mt-2">
          <Badge tone={noteTone ?? 'gray'}>{note}</Badge>
        </div>
      )}
    </>
  );
  const cls = 'relative block overflow-hidden rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200';
  return to ? (
    <Link to={to} className={`${cls} transition hover:-translate-y-0.5 hover:shadow-md hover:ring-brand-300`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
