import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { IndianRupee, ShoppingCart, Store, Wallet, type LucideIcon } from 'lucide-react';
import { DASHBOARD_WIDGET_PERMISSIONS, sctDashboardApi, type AccountStatusCounts, type DistributorDashboard } from '@/api/dashboard.api';
import { AREA_ALERT_TYPE_LABEL, type AreaAlertType } from '@/api/monitoring.api';
import { tiersApi } from '@/api/tiers.api';
import { DonutChart, SplitBar, STATUS } from '@/components/charts/Charts';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import {
  ADMIN_ORDER_STATUSES,
  AREA_RESULT_LABEL,
  AREA_RESULTS,
  ORDER_STATUS_LABEL,
  PAYMENT_MODE_LABEL,
} from '@/pages/commerce/commerceParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import {
  BarList,
  DashboardError,
  DashboardFilterBar,
  FigureGrid,
  fmt,
  KpiTile,
  money,
  SalesTrendChart,
  SkeletonTiles,
  StatFigure,
  useDashboardFilters,
  useDashboardLink,
  useFillPeriod,
  WidgetCard,
  type DashboardLinkFn,
} from './dashboardParts';
import { DistributorMapWidget } from './DistributorMapWidget';

/**
 * Dashboard → Distributors (DA01): period (default the current IST month), Role (tiers:list) and location filters;
 * each widget only when the server returned it; the small Distributor map with distributors:list.
 */
export function DistributorDashboardView() {
  const { can } = useCan();
  const f = useDashboardFilters({ tierId: '', locationId: '' });
  const dash = useAsync(() => sctDashboardApi.distributors(f.query), [f.seq]);
  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  useFillPeriod(f, dash.data?.period);
  const showMap = DASHBOARD_WIDGET_PERMISSIONS.distributors.map.every(can);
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
        {can('tiers:list') && (
          <Select
            searchable
            className="w-44"
            aria-label="Role"
            placeholder="All roles"
            options={[...(tiers.data ?? [])]
              .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
              .map((t) => ({ value: t.id, label: t.isActive ? t.name : `${t.name} (inactive)` }))}
            value={f.draft.tierId}
            onChange={(e) => f.set('tierId', e.target.value)}
          />
        )}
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
          <DistributorWidgets d={dash.data} />
        </div>
      )}
      {showMap && (
        <div className="mt-6">
          <DistributorMapWidget tierId={f.applied.tierId} locationId={f.applied.locationId} />
        </div>
      )}
    </>
  );
}

const compactMoney = (n: number) => `₹${new Intl.NumberFormat('en-IN', { notation: 'compact', maximumFractionDigits: 1 }).format(n)}`;

/** Account states of the network donut (STATUS colours, each a pre-filtered list). */
const NETWORK_STATES: { key: keyof Omit<AccountStatusCounts, 'total'>; label: string; status: string; color: string }[] = [
  { key: 'active', label: 'Active', status: 'ACTIVE', color: STATUS.good },
  { key: 'pendingActivation', label: 'Pending activation', status: 'PENDING_ACTIVATION', color: STATUS.warning },
  { key: 'suspended', label: 'Suspended', status: 'SUSPENDED', color: STATUS.serious },
  { key: 'deactivated', label: 'Deactivated', status: 'DEACTIVATED', color: STATUS.neutral },
];

const ORDER_STATUS_COLOR: Record<(typeof ADMIN_ORDER_STATUSES)[number], string> = {
  SUBMITTED: STATUS.warning,
  ACCEPTED: STATUS.info,
  INVOICED: STATUS.good,
  REJECTED: STATUS.critical,
  CANCELLED: STATUS.neutral,
};

const AREA_RESULT_COLOR: Record<(typeof AREA_RESULTS)[number], string> = {
  WITHIN_AREA: STATUS.good,
  OUTSIDE_AREA: STATUS.critical,
  AREA_NOT_VERIFIED: STATUS.warning,
};

interface Kpi {
  label: string;
  value: ReactNode;
  sub: string;
  to?: string;
  tone: 'green' | 'orange' | 'blue' | 'red';
  icon: LucideIcon;
}

/**
 * The widgets (chart standard: part-to-whole → donut, over time → columns, ranking → ranked bars, single numbers →
 * KPI tiles / figures). Layout: KPI row; the sales trend (2 columns) with the sales-by-area donut; the network with the
 * orders donut; three rows of chart cards; the figure-only cards last.
 */
function DistributorWidgets({ d }: { d: DistributorDashboard }) {
  const link = useDashboardLink();
  const { from, to } = d.period;
  const tierId = d.filters.tierId ?? undefined;
  const locationId = d.filters.locationId ?? undefined;
  /** Lists with Role + location filters. */
  const tl: DashboardLinkFn = (path, params) => link(path, { ...params, tierId, locationId });
  /** Lists with a Role filter only. */
  const tr: DashboardLinkFn = (path, params) => link(path, { ...params, tierId });
  /** Lists with a location filter only. */
  const lo: DashboardLinkFn = (path, params) => link(path, { ...params, locationId });

  const kpis = (
    [
      d.network && {
        label: 'Distributors',
        value: d.network.totals.total,
        sub: `${fmt(d.network.totals.active)} active · ${fmt(d.network.totals.pendingActivation)} pending activation`,
        to: tr('/profiles/distributors'),
        tone: 'green',
        icon: Store,
      },
      d.orders && {
        label: 'Orders',
        value: d.orders.count,
        sub: `${money(d.orders.value)} order value`,
        to: tl('/commerce/orders', { tab: 'all', from, to }),
        tone: 'blue',
        icon: ShoppingCart,
      },
      d.farmerSales && {
        label: 'Farmer sales',
        value: money(d.farmerSales.value),
        sub: `${fmt(d.farmerSales.count)} sales in the period`,
        to: tr('/commerce/invoices', { type: 'FSI', from, to }),
        tone: 'orange',
        icon: IndianRupee,
      },
      d.payments && {
        label: 'Payments received',
        value: money(d.payments.amount),
        sub: `${fmt(d.payments.count)} payments in the period`,
        to: link('/commerce/payments', { from, to }),
        tone: 'green',
        icon: Wallet,
      },
    ] as (Kpi | null)[]
  ).filter((k): k is Kpi => !!k);

  return (
    <div className="space-y-6">
      {kpis.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="Key figures">
          {kpis.map((k) => (
            <KpiTile key={k.label} label={k.label} value={k.value} sub={k.sub} to={k.to} tone={k.tone} icon={k.icon} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {d.farmerSales && (
          <WidgetCard
            title="Sales trend (farmer sales)"
            note="Last 6 months · sales value per month"
            className="xl:col-span-2"
            to={tr('/commerce/invoices', { type: 'FSI', from, to })}
          >
            <SalesTrendChart trend={d.farmerSales.trend} />
          </WidgetCard>
        )}
        {d.farmerSales && (
          <WidgetCard title="Farmer sales by area" note="In the period" to={tr('/commerce/invoices', { type: 'FSI', from, to })}>
            <DonutChart
              title="Farmer sales by area"
              centerLabel="sales"
              legendPosition="bottom"
              empty="No farmer sales in the period."
              slices={AREA_RESULTS.map((a) => ({
                key: a,
                label: AREA_RESULT_LABEL[a],
                value: d.farmerSales!.byArea[a] ?? 0,
                color: AREA_RESULT_COLOR[a],
                to: tr('/commerce/invoices', { type: 'FSI', from, to, areaResult: a }),
              }))}
            />
          </WidgetCard>
        )}

        {d.network && (
          <WidgetCard title="Distributor network (role-wise)" note="Now" className="xl:col-span-2" to={tr('/profiles/distributors')}>
            <div className="grid items-start gap-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
              <DonutChart
                title="Distributors by status"
                centerLabel="distributors"
                legendPosition="bottom"
                empty="No distributors yet."
                slices={NETWORK_STATES.map((s) => ({
                  key: s.key,
                  label: s.label,
                  value: d.network!.totals[s.key],
                  color: s.color,
                  to: tr('/profiles/distributors', { status: s.status }),
                }))}
              />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Distributors by role and status</caption>
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      <th className="py-2 pr-3 font-medium">Role</th>
                      <th className="py-2 pr-3 text-right font-medium">Total</th>
                      {NETWORK_STATES.map((c) => (
                        <th key={c.key} className="py-2 pr-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-2 rounded-sm" style={{ background: c.color }} aria-hidden />
                            {c.label}
                          </span>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {d.network.byTier.map((r) => {
                      const to = link('/profiles/distributors', { tierId: r.tier.id });
                      return (
                        <tr key={r.tier.id} className="hover:bg-slate-50">
                          <td className="py-2 pr-3">
                            {to ? (
                              <Link to={to} className="font-medium text-brand-700 hover:underline">
                                {r.tier.name}
                              </Link>
                            ) : (
                              r.tier.name
                            )}
                          </td>
                          <td className="py-2 pr-3 text-right font-semibold tabular-nums">{fmt(r.total)}</td>
                          {NETWORK_STATES.map((c) => (
                            <td key={c.key} className="py-2 pr-3 text-right text-slate-700 tabular-nums">
                              {fmt(r[c.key])}
                            </td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {d.network.byTier.length === 0 && <p className="mt-2 text-sm text-slate-500">No roles to show.</p>}
              </div>
            </div>
          </WidgetCard>
        )}
        {d.orders && (
          <WidgetCard
            title="Product orders"
            note="Submitted in the period · by status"
            to={tl('/commerce/orders', { tab: 'all', from, to })}
          >
            <DonutChart
              title="Product orders by status"
              centerLabel="orders"
              legendPosition="bottom"
              empty="No orders in the period."
              slices={ADMIN_ORDER_STATUSES.map((s) => ({
                key: s,
                label: ORDER_STATUS_LABEL[s],
                value: d.orders!.byStatus[s] ?? 0,
                color: ORDER_STATUS_COLOR[s],
                to: tl('/commerce/orders', { tab: 'all', from, to, status: s }),
              }))}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <FigureGrid cols={2}>
                <StatFigure
                  value={d.orders.toProcess}
                  label="Orders to process (SCT Vedic)"
                  tone="orange"
                  to={link('/commerce/orders', { tab: 'company' })}
                />
                <StatFigure value={money(d.orders.value)} label="Order value" />
              </FigureGrid>
            </div>
          </WidgetCard>
        )}

        {d.invoices && (
          <WidgetCard title="Invoices" note="In the period · active bills issued" to={tr('/commerce/invoices', { from, to })}>
            <DonutChart
              title="Invoices by type"
              centerLabel="invoices"
              legendPosition="bottom"
              empty="No invoices in the period."
              slices={[
                {
                  key: 'POI',
                  label: 'Product order invoices',
                  value: d.invoices.poi.count,
                  to: tr('/commerce/invoices', { type: 'POI', from, to }),
                },
                {
                  key: 'FSI',
                  label: 'Farmer sales invoices',
                  value: d.invoices.fsi.count,
                  to: tr('/commerce/invoices', { type: 'FSI', from, to }),
                },
              ]}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <FigureGrid cols={3}>
                <StatFigure value={money(d.invoices.poi.value)} label="POI value" />
                <StatFigure value={money(d.invoices.fsi.value)} label="FSI value" />
                <StatFigure
                  value={d.invoices.cancelled}
                  label="Cancelled since"
                  tone="red"
                  to={tr('/commerce/invoices', { from, to, state: 'CANCELLED' })}
                />
              </FigureGrid>
            </div>
          </WidgetCard>
        )}
        {d.payments && (
          <WidgetCard
            title="Payments"
            note="Recorded in the period · amount by mode (number of payments)"
            to={link('/commerce/payments', { from, to })}
          >
            <DonutChart
              title="Payments by mode"
              centerValue={compactMoney(d.payments.amount)}
              centerLabel="received"
              legendPosition="bottom"
              empty="No payments in the period."
              slices={d.payments.byMode.map((m) => ({
                key: m.mode,
                label: PAYMENT_MODE_LABEL[m.mode] ?? m.mode,
                sub: `${fmt(m.count)} ${m.count === 1 ? 'payment' : 'payments'}`,
                value: m.amount,
                display: money(m.amount),
                to: link('/commerce/payments', { mode: m.mode, from, to }),
              }))}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <StatFigure
                value={`${fmt(d.payments.reversed.count)} · ${money(d.payments.reversed.amount)}`}
                label="Reversed in the period"
                tone="red"
                to={link('/commerce/payments', { status: 'REVERSED', from, to })}
              />
            </div>
          </WidgetCard>
        )}
        {d.farmersLinked && (
          <WidgetCard title="Farmers linked to distributors" note="Now · top 10 distributors by farmers">
            <FigureGrid cols={2}>
              <StatFigure value={d.farmersLinked.totalFarmers} label="Farmers linked" />
              <StatFigure
                value={d.farmersLinked.withoutDistributor}
                label="Without a distributor"
                tone="red"
                to={link('/profiles/unassigned-farmers', { missing: 'distributor' })}
              />
            </FigureGrid>
            <div className="mt-3 border-t border-slate-100 pt-3">
              <BarList
                rows={d.farmersLinked.top.map((r) => ({
                  key: r.distributor.id,
                  label: r.distributor.businessName,
                  sub: [r.distributor.code, r.distributor.tier?.name].filter(Boolean).join(' · '),
                  value: r.farmers,
                  to: link('/profiles/farmers', { distributorId: r.distributor.id }),
                }))}
                empty="No farmers linked yet."
              />
            </div>
          </WidgetCard>
        )}

        {d.tasks && (
          <WidgetCard title="Distributor tasks" note="Due in the period · by status" to={link('/field/distributor-tasks', { from, to })}>
            <DonutChart
              title="Distributor tasks by status"
              centerLabel="tasks"
              legendPosition="bottom"
              empty="No tasks due in the period."
              slices={[
                {
                  key: 'completed',
                  label: 'Completed',
                  value: d.tasks.completed,
                  color: STATUS.good,
                  to: link('/field/distributor-tasks', { from, to }),
                },
                {
                  key: 'completedLate',
                  label: 'Completed late',
                  value: d.tasks.completedLate,
                  color: STATUS.serious,
                  to: link('/field/distributor-tasks', { from, to }),
                },
                {
                  key: 'pending',
                  label: 'Pending',
                  value: d.tasks.pending,
                  color: STATUS.info,
                  to: link('/field/distributor-tasks', { from, to }),
                },
                {
                  key: 'overdue',
                  label: 'Overdue',
                  value: d.tasks.overdue,
                  color: STATUS.critical,
                  to: link('/field/distributor-tasks', { from, to, hasOverdue: true }),
                },
                { key: 'cancelled', label: 'Cancelled', value: d.tasks.cancelled, color: STATUS.neutral },
              ]}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <StatFigure
                value={d.tasks.toReview}
                label="Reports to review"
                tone="orange"
                to={link('/field/distributor-tasks', { toReview: true })}
              />
            </div>
          </WidgetCard>
        )}
        {d.areaAlerts && (
          <WidgetCard title="Area alerts" note="New alerts now · by type" to={tl('/monitoring/area-alerts', { reviewStatus: 'NEW' })}>
            <DonutChart
              title="New area alerts by type"
              centerLabel="new"
              legendPosition="bottom"
              empty="No new area alerts."
              slices={(Object.keys(AREA_ALERT_TYPE_LABEL) as AreaAlertType[]).map((t) => ({
                key: t,
                label: AREA_ALERT_TYPE_LABEL[t],
                value: d.areaAlerts!.newByType[t] ?? 0,
                to: tl('/monitoring/area-alerts', { reviewStatus: 'NEW', type: t }),
              }))}
            />
            <div className="mt-3 border-t border-slate-100 pt-2">
              <FigureGrid cols={2}>
                <StatFigure value={d.areaAlerts.new} label="New" tone="red" to={tl('/monitoring/area-alerts', { reviewStatus: 'NEW' })} />
                <StatFigure value={d.areaAlerts.inPeriod} label="In the period" to={tl('/monitoring/area-alerts', { from, to })} />
              </FigureGrid>
            </div>
          </WidgetCard>
        )}
        {d.meetings && <MeetingsCard d={d} link={link} />}

        {d.verification && (
          <WidgetCard title="Verification and activation" note="Now" to={tr('/profiles/distributor-verification')}>
            <FigureGrid>
              <StatFigure
                value={d.verification.pendingVerification}
                label="Pending verification"
                tone="orange"
                to={tr('/profiles/distributor-verification')}
              />
              <StatFigure
                value={d.verification.pendingActivation}
                label="Pending activation"
                tone="amber"
                to={tr('/profiles/distributors', { status: 'PENDING_ACTIVATION' })}
              />
              <StatFigure
                value={d.verification.pendingChangeRequests}
                label="Profile change requests"
                to={link('/profiles/distributor-verification', { tab: 'changes' })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.products && (
          <WidgetCard title="Products" note="Now" to={link('/catalogue/products')}>
            <SplitBar
              title="Products by status"
              parts={[
                {
                  key: 'active',
                  label: 'Active',
                  value: d.products.active,
                  color: STATUS.good,
                  to: link('/catalogue/products', { status: 'active' }),
                },
                {
                  key: 'inactive',
                  label: 'Inactive',
                  value: d.products.inactive,
                  color: STATUS.neutral,
                  to: link('/catalogue/products', { status: 'inactive' }),
                },
              ]}
            />
            <div className="mt-2">
              <StatFigure
                value={d.products.pricingIncomplete}
                label="Pricing incomplete"
                tone="amber"
                to={link('/catalogue/products', { pricing: 'incomplete' })}
              />
            </div>
          </WidgetCard>
        )}
        {d.queries && (
          <WidgetCard title="Distributor queries" note="Now · not yet closed" to={link('/support/distributor-queries')}>
            <SplitBar
              title="Distributor queries by status"
              parts={[
                {
                  key: 'open',
                  label: 'Open',
                  value: d.queries.open,
                  color: STATUS.critical,
                  to: link('/support/distributor-queries', { status: 'OPEN' }),
                },
                {
                  key: 'replied',
                  label: 'Replied',
                  value: d.queries.replied,
                  color: STATUS.info,
                  to: link('/support/distributor-queries', { status: 'REPLIED' }),
                },
              ]}
            />
          </WidgetCard>
        )}
        {d.farmVisits && (
          <WidgetCard title="Farm visits" note="In the period · visits made" to={tl('/field/farm-visits', { tab: 'visits', from, to })}>
            <FigureGrid cols={2}>
              <StatFigure value={d.farmVisits.visits} label="Visits" to={tl('/field/farm-visits', { tab: 'visits', from, to })} />
              <StatFigure
                value={d.farmVisits.locationMismatch}
                label="Location mismatch"
                tone="red"
                to={tl('/field/farm-visits', { tab: 'visits', from, to, locationFlag: 'LOCATION_MISMATCH' })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.visitRequests && (
          <WidgetCard title="Visit requests" note="Now" to={tl('/field/farm-visits', { tab: 'farmer-requests' })}>
            <FigureGrid>
              <StatFigure
                value={d.visitRequests.scheduled}
                label="Farmer requests scheduled"
                tone="blue"
                to={tl('/field/farm-visits', { tab: 'farmer-requests', status: 'SCHEDULED' })}
              />
              <StatFigure
                value={d.visitRequests.notCompletedInPeriod}
                label="Not completed in the period"
                tone="red"
                to={tl('/field/farm-visits', { tab: 'farmer-requests', status: 'NOT_COMPLETED', from, to })}
              />
              <StatFigure
                value={d.visitRequests.seniorPending}
                label="Senior visit requests pending"
                tone="orange"
                to={lo('/field/farm-visits', { tab: 'distributor-requests', status: 'PENDING' })}
              />
            </FigureGrid>
          </WidgetCard>
        )}
        {d.learning && (
          <WidgetCard title="Educational completion" note="In the period · notes pending now" to={link('/content/distributor-learning')}>
            <FigureGrid>
              <StatFigure
                value={d.learning.videosCompleted}
                label="Videos completed"
                tone="green"
                to={link('/content/distributor-learning')}
              />
              <StatFigure
                value={d.learning.summaryNotesPending}
                label="Summary notes pending"
                tone="amber"
                to={link('/content/distributor-learning')}
              />
              <StatFigure value={d.learning.articlesRead} label="Articles read" to={link('/content/distributor-learning')} />
            </FigureGrid>
          </WidgetCard>
        )}
      </div>
    </div>
  );
}

function MeetingsCard({ d, link }: { d: DistributorDashboard; link: DashboardLinkFn }) {
  const m = d.meetings!;
  const upcoming = link('/engagement/meetings', { app: 'DISTRIBUTOR', period: 'UPCOMING' });
  const past = link('/engagement/meetings', { app: 'DISTRIBUTOR', period: 'PAST' });
  return (
    <WidgetCard title="Distributor meetings" note="Now · participation in the last meeting" to={upcoming}>
      <p className="text-xs font-medium text-slate-500">Last meeting</p>
      {m.last ? (
        <>
          <p className="mt-1 mb-2 truncate text-sm text-slate-800">
            {past ? (
              <Link to={past} className="font-medium text-brand-700 hover:underline">
                {m.last.title}
              </Link>
            ) : (
              m.last.title
            )}{' '}
            <span className="text-xs text-slate-500">{formatDateTime(m.last.startAt)}</span>
          </p>
          <DonutChart
            title="Last meeting participation"
            centerValue={fmt(m.last.targeted)}
            centerLabel="invited"
            legendPosition="bottom"
            empty="No one was invited."
            slices={[
              { key: 'joined', label: 'Joined', value: m.last.joined, color: STATUS.good },
              { key: 'notJoined', label: 'Not joined', value: m.last.notJoined, color: STATUS.critical },
            ]}
          />
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-500">No meeting has ended yet.</p>
      )}
      <div className="mt-3 border-t border-slate-100 pt-2">
        <StatFigure value={m.upcoming} label="Upcoming meetings" tone="blue" to={upcoming} />
        {m.next.length > 0 && (
          <ul className="mt-1 space-y-1 px-3 text-sm">
            {m.next.map((n) => (
              <li key={n.id} className="flex justify-between gap-3">
                <span className="truncate text-slate-800">{n.title}</span>
                <span className="shrink-0 text-xs text-slate-500">{formatDateTime(n.startAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </WidgetCard>
  );
}
