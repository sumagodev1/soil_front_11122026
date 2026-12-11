import { Link } from 'react-router';
import { DASHBOARD_WIDGET_PERMISSIONS, sctDashboardApi, type AccountStatusCounts, type DistributorDashboard } from '@/api/dashboard.api';
import { AREA_ALERT_TYPE_LABEL, type AreaAlertType } from '@/api/monitoring.api';
import { tiersApi } from '@/api/tiers.api';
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
  money,
  percent,
  SalesTrendChart,
  SkeletonTiles,
  StatFigure,
  StatusChips,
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

const STATUS_COLUMNS: { key: keyof Omit<AccountStatusCounts, 'total'>; label: string; status: string }[] = [
  { key: 'active', label: 'Active', status: 'ACTIVE' },
  { key: 'pendingActivation', label: 'Pending activation', status: 'PENDING_ACTIVATION' },
  { key: 'suspended', label: 'Suspended', status: 'SUSPENDED' },
  { key: 'deactivated', label: 'Deactivated', status: 'DEACTIVATED' },
];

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

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
      {d.network && (
        <WidgetCard title="Distributor network (role-wise)" className="xl:col-span-2" to={tr('/profiles/distributors')}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500">
                  <th className="py-1 pr-3 font-medium">Role</th>
                  <th className="py-1 pr-3 text-right font-medium">Total</th>
                  {STATUS_COLUMNS.map((c) => (
                    <th key={c.key} className="py-1 pr-3 text-right font-medium">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {d.network.byTier.map((r) => {
                  const to = link('/profiles/distributors', { tierId: r.tier.id });
                  return (
                    <tr key={r.tier.id}>
                      <td className="py-1.5 pr-3">
                        {to ? (
                          <Link to={to} className="font-medium text-brand-700 hover:underline">
                            {r.tier.name}
                          </Link>
                        ) : (
                          r.tier.name
                        )}
                      </td>
                      <td className="py-1.5 pr-3 text-right font-semibold tabular-nums">{fmt(r.total)}</td>
                      {STATUS_COLUMNS.map((c) => (
                        <td key={c.key} className="py-1.5 pr-3 text-right tabular-nums">
                          {fmt(r[c.key])}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 border-t border-slate-100 pt-3">
            <FigureGrid cols={4}>
              <StatFigure value={d.network.totals.total} label="All distributors" to={tr('/profiles/distributors')} />
              {STATUS_COLUMNS.map((c) => (
                <StatFigure
                  key={c.key}
                  value={d.network!.totals[c.key]}
                  label={c.label}
                  tone={c.key === 'active' ? 'green' : c.key === 'pendingActivation' ? 'orange' : 'gray'}
                  to={tr('/profiles/distributors', { status: c.status })}
                />
              ))}
            </FigureGrid>
          </div>
        </WidgetCard>
      )}
      {d.verification && (
        <WidgetCard title="Verification and activation" note="Now" to={tr('/profiles/distributor-verification')}>
          <FigureGrid cols={2}>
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
      {d.farmersLinked && (
        <WidgetCard title="Farmers linked to distributors" note="Top 10 distributors by farmers">
          <FigureGrid cols={2}>
            <StatFigure value={d.farmersLinked.totalFarmers} label="Farmers linked" />
            <StatFigure
              value={d.farmersLinked.withoutDistributor}
              label="Without a distributor"
              tone="red"
              to={link('/profiles/unassigned-farmers', { missing: 'distributor' })}
            />
          </FigureGrid>
          <div className="mt-3">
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
      {d.orders && (
        <WidgetCard title="Product orders" note="Submitted in the period" to={tl('/commerce/orders', { tab: 'all', from, to })}>
          <FigureGrid cols={2}>
            <StatFigure value={d.orders.count} label="Orders" to={tl('/commerce/orders', { tab: 'all', from, to })} />
            <StatFigure value={money(d.orders.value)} label="Order value" />
          </FigureGrid>
          <div className="mt-2">
            <BarList
              rows={ADMIN_ORDER_STATUSES.map((s) => ({
                key: s,
                label: ORDER_STATUS_LABEL[s],
                value: d.orders!.byStatus[s] ?? 0,
                to: tl('/commerce/orders', { tab: 'all', from, to, status: s }),
              }))}
            />
          </div>
          <div className="mt-2">
            <StatFigure
              value={d.orders.toProcess}
              label="Orders to process (SCT Vedic)"
              tone="orange"
              to={link('/commerce/orders', { tab: 'company' })}
            />
          </div>
        </WidgetCard>
      )}
      {d.farmerSales && (
        <WidgetCard
          title="Sales trend (farmer sales)"
          note="Last 6 months"
          className="xl:col-span-2"
          to={tr('/commerce/invoices', { type: 'FSI', from, to })}
        >
          <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
            <SalesTrendChart trend={d.farmerSales.trend} />
            <div>
              <FigureGrid cols={2}>
                <StatFigure
                  value={d.farmerSales.count}
                  label="Sales in the period"
                  to={tr('/commerce/invoices', { type: 'FSI', from, to })}
                />
                <StatFigure value={money(d.farmerSales.value)} label="Sales value" />
              </FigureGrid>
              <div className="mt-2">
                <BarList
                  rows={AREA_RESULTS.map((a) => ({
                    key: a,
                    label: AREA_RESULT_LABEL[a],
                    value: d.farmerSales!.byArea[a] ?? 0,
                    to: tr('/commerce/invoices', { type: 'FSI', from, to, areaResult: a }),
                  }))}
                />
              </div>
            </div>
          </div>
        </WidgetCard>
      )}
      {d.invoices && (
        <WidgetCard title="Invoices" note="Issued in the period (active bills)" to={tr('/commerce/invoices', { from, to })}>
          <FigureGrid cols={2}>
            <StatFigure
              value={d.invoices.poi.count}
              label="Product order invoices"
              to={tr('/commerce/invoices', { type: 'POI', from, to })}
            />
            <StatFigure value={money(d.invoices.poi.value)} label="POI value" />
            <StatFigure
              value={d.invoices.fsi.count}
              label="Farmer sales invoices"
              to={tr('/commerce/invoices', { type: 'FSI', from, to })}
            />
            <StatFigure value={money(d.invoices.fsi.value)} label="FSI value" />
            <StatFigure
              value={d.invoices.cancelled}
              label="Cancelled since"
              tone="red"
              to={tr('/commerce/invoices', { from, to, state: 'CANCELLED' })}
            />
          </FigureGrid>
        </WidgetCard>
      )}
      {d.payments && (
        <WidgetCard title="Payments" note="Recorded in the period" to={link('/commerce/payments', { from, to })}>
          <FigureGrid cols={2}>
            <StatFigure value={d.payments.count} label="Payments" to={link('/commerce/payments', { from, to })} />
            <StatFigure value={money(d.payments.amount)} label="Amount" />
          </FigureGrid>
          <div className="mt-2">
            <BarList
              rows={d.payments.byMode.map((m) => ({
                key: m.mode,
                label: PAYMENT_MODE_LABEL[m.mode] ?? m.mode,
                sub: `${fmt(m.count)} · ${percent(m.percent)}`,
                value: m.amount,
                display: money(m.amount),
                to: link('/commerce/payments', { mode: m.mode, from, to }),
              }))}
              empty="No payments in the period."
            />
          </div>
          <div className="mt-2">
            <StatFigure
              value={`${fmt(d.payments.reversed.count)} · ${money(d.payments.reversed.amount)}`}
              label="Reversed in the period"
              tone="red"
              to={link('/commerce/payments', { status: 'REVERSED', from, to })}
            />
          </div>
        </WidgetCard>
      )}
      {d.products && (
        <WidgetCard title="Products" to={link('/catalogue/products')}>
          <FigureGrid>
            <StatFigure value={d.products.active} label="Active" tone="green" to={link('/catalogue/products', { status: 'active' })} />
            <StatFigure value={d.products.inactive} label="Inactive" tone="gray" to={link('/catalogue/products', { status: 'inactive' })} />
            <StatFigure
              value={d.products.pricingIncomplete}
              label="Pricing incomplete"
              tone="amber"
              to={link('/catalogue/products', { pricing: 'incomplete' })}
            />
          </FigureGrid>
        </WidgetCard>
      )}
      {d.tasks && (
        <WidgetCard title="Distributor tasks" note="Due in the period" to={link('/field/distributor-tasks', { from, to })}>
          <StatusChips
            items={[
              { status: 'pending', label: 'Pending', value: d.tasks.pending, to: link('/field/distributor-tasks', { from, to }) },
              {
                status: 'overdue',
                label: 'Overdue',
                value: d.tasks.overdue,
                to: link('/field/distributor-tasks', { from, to, hasOverdue: true }),
              },
              { status: 'completed', label: 'Completed', value: d.tasks.completed, to: link('/field/distributor-tasks', { from, to }) },
              {
                status: 'completedLate',
                label: 'Completed late',
                value: d.tasks.completedLate,
                to: link('/field/distributor-tasks', { from, to }),
              },
              { status: 'cancelled', label: 'Cancelled', value: d.tasks.cancelled },
            ]}
          />
          <div className="mt-3">
            <StatFigure
              value={d.tasks.toReview}
              label="Reports to review"
              tone="orange"
              to={link('/field/distributor-tasks', { toReview: true })}
            />
          </div>
        </WidgetCard>
      )}
      {d.farmVisits && (
        <WidgetCard title="Farm visits" note="Made in the period" to={tl('/field/farm-visits', { tab: 'visits', from, to })}>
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
        <WidgetCard title="Visit requests" to={tl('/field/farm-visits', { tab: 'farmer-requests' })}>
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
        <WidgetCard title="Educational completion" to={link('/content/distributor-learning')}>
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
      {d.meetings && <MeetingsCard d={d} link={link} />}
      {d.queries && (
        <WidgetCard title="Distributor queries" note="Now" to={link('/support/distributor-queries')}>
          <FigureGrid cols={2}>
            <StatFigure value={d.queries.open} label="Open" tone="red" to={link('/support/distributor-queries', { status: 'OPEN' })} />
            <StatFigure
              value={d.queries.replied}
              label="Replied"
              tone="blue"
              to={link('/support/distributor-queries', { status: 'REPLIED' })}
            />
          </FigureGrid>
        </WidgetCard>
      )}
      {d.areaAlerts && (
        <WidgetCard title="Area alerts" to={tl('/monitoring/area-alerts', { reviewStatus: 'NEW' })}>
          <FigureGrid cols={2}>
            <StatFigure value={d.areaAlerts.new} label="New" tone="red" to={tl('/monitoring/area-alerts', { reviewStatus: 'NEW' })} />
            <StatFigure value={d.areaAlerts.inPeriod} label="In the period" to={tl('/monitoring/area-alerts', { from, to })} />
          </FigureGrid>
          <div className="mt-2">
            <BarList
              rows={(Object.keys(AREA_ALERT_TYPE_LABEL) as AreaAlertType[]).map((t) => ({
                key: t,
                label: AREA_ALERT_TYPE_LABEL[t],
                value: d.areaAlerts!.newByType[t] ?? 0,
                to: tl('/monitoring/area-alerts', { reviewStatus: 'NEW', type: t }),
              }))}
            />
          </div>
        </WidgetCard>
      )}
    </div>
  );
}

function MeetingsCard({ d, link }: { d: DistributorDashboard; link: DashboardLinkFn }) {
  const m = d.meetings!;
  const upcoming = link('/engagement/meetings', { app: 'DISTRIBUTOR', period: 'UPCOMING' });
  const past = link('/engagement/meetings', { app: 'DISTRIBUTOR', period: 'PAST' });
  return (
    <WidgetCard title="Distributor meetings" to={upcoming}>
      <StatFigure value={m.upcoming} label="Upcoming meetings" tone="blue" to={upcoming} />
      {m.next.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm">
          {m.next.map((n) => (
            <li key={n.id} className="flex justify-between gap-3">
              <span className="truncate text-slate-800">{n.title}</span>
              <span className="shrink-0 text-xs text-slate-500">{formatDateTime(n.startAt)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-3 border-t border-slate-100 pt-3">
        <p className="text-xs font-medium text-slate-500">Last meeting</p>
        {m.last ? (
          <>
            <p className="mt-1 truncate text-sm text-slate-800">
              {past ? (
                <Link to={past} className="font-medium text-brand-700 hover:underline">
                  {m.last.title}
                </Link>
              ) : (
                m.last.title
              )}{' '}
              <span className="text-xs text-slate-500">{formatDateTime(m.last.startAt)}</span>
            </p>
            <FigureGrid>
              <StatFigure value={m.last.targeted} label="Invited" />
              <StatFigure value={m.last.joined} label="Joined" tone="green" />
              <StatFigure value={m.last.notJoined} label="Not joined" tone="red" />
            </FigureGrid>
          </>
        ) : (
          <p className="mt-1 text-sm text-slate-500">No meeting has ended yet.</p>
        )}
      </div>
    </WidgetCard>
  );
}
