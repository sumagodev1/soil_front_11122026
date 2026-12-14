import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ordersApi, type AdminOrder, type AdminOrderStatus } from '@/api/commerce.api';
import { tiersApi } from '@/api/tiers.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import {
  ADMIN_ORDER_STATUSES,
  COMPANY_NAME,
  money,
  ORDER_STATUS_LABEL,
  OrderStatusBadge,
  PAYMENT_MODE_CODES,
  PAYMENT_MODE_LABEL,
  paymentModeLabel,
} from './commerceParts';
import { OrderDetailModal } from './OrderDetailModal';
import { DistributorCell, ExportMenu, NO_ORDER_ACCESS, runExport, useDivisions } from './orderParts';

type Tab = 'company' | 'all';
const FILTERS = [
  'tab',
  'status',
  'buyerId',
  'supplierType',
  'supplierId',
  'tierId',
  'divisionId',
  'locationId',
  'paymentMode',
  'from',
  'to',
] as const;
/** Kept when the filters are cleared: the tab is not a filter. */
const KEEP = ['tab'];
/** Filters that mean nothing on the "to process" tab (always Company + Submitted). */
const ALL_TAB_ONLY = ['status', 'supplierType', 'supplierId'];
/** An empty sort order removes it from the URL, so the tab's default applies. */
const RESET_ORDER = '' as unknown as 'desc';

/**
 * Commerce → Orders (Admin Panel DA18). Tabs "Orders to SCT Vedic (to process)" (Company orders waiting, newest
 * first; badge = counts.companyToProcess) and "All Orders" (newest first). Filters: date, buyer, supplier, tier,
 * delivery Division, buyer location, status (All Orders), payment mode, search. Export CSV / Excel (orders:export).
 * Rows open OrderDetailModal (orders:view); `?open=<orderId>` (bell / other screens) opens an order.
 * Route guard: orders:list.
 */
export function OrdersPage() {
  const { can } = useCan();
  const [search] = useSearchParams();
  const tab: Tab = search.get('tab') === 'all' ? 'all' : 'company';
  const list = useListQuery<AdminOrder>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal) => {
      if (badRange(q.from as string | undefined, q.to as string | undefined)) return Promise.resolve({ data: [] });
      const query: Record<string, string | number> = { ...q, tab };
      if (tab === 'company') for (const k of ALL_TAB_ONLY) delete query[k];
      return ordersApi.list(query, signal);
    },
    // Both tabs: the newest order first (the column header can still sort oldest first).
    defaultSort: { sortBy: 'orderDate', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);

  const canView = can('orders:view');
  const canDistributors = can('distributors:list');
  const canLocations = can('locations:list');
  const counts = useAsync(() => ordersApi.counts(), []);
  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  const divisions = useDivisions(canLocations);
  const [locationKey, setLocationKey] = useState(0);

  const { openId, setOpenId, close } = useOpenParam(canView, NO_ORDER_ACCESS);
  const changed = () => {
    reload();
    void counts.reload();
  };

  const switchTab = (next: Tab) => {
    if (next === tab) return;
    // Each tab has its own default sort; filters of the All Orders tab only are dropped.
    setParams({
      sortBy: '',
      sortOrder: RESET_ORDER,
      filters: { tab: next === 'all' ? 'all' : '', ...(next === 'company' ? Object.fromEntries(ALL_TAB_ONLY.map((k) => [k, ''])) : {}) },
    });
  };

  const clearAll = () => {
    list.clearFilters(KEEP);
    setLocationKey((k) => k + 1);
  };

  const supplierChoice = f.supplierType === 'COMPANY' ? 'COMPANY' : f.supplierType === 'DISTRIBUTOR' ? 'DISTRIBUTOR' : '';

  const columns = useMemo<Column<AdminOrder>[]>(
    () => [
      {
        key: 'orderNo',
        header: 'Order ID',
        cell: (o) => <span className="font-mono text-sm whitespace-nowrap text-slate-900">{o.orderNo}</span>,
      },
      {
        key: 'orderDate',
        header: 'Date',
        sortKey: 'orderDate',
        cell: (o) => <span className="text-sm whitespace-nowrap">{formatDateTime(o.orderDate)}</span>,
      },
      { key: 'buyer', header: 'Buyer', cell: (o) => <DistributorCell d={o.buyer} tierName={o.buyerTierName} /> },
      {
        key: 'supplier',
        header: 'Supplier',
        cell: (o) =>
          o.supplier.distributor ? (
            <DistributorCell d={o.supplier.distributor} />
          ) : (
            <span className="text-sm font-medium text-slate-900">{o.supplier.name || COMPANY_NAME}</span>
          ),
      },
      {
        key: 'totalAmount',
        header: 'Total',
        sortKey: 'totalAmount',
        className: 'text-right',
        headerClassName: 'text-right',
        cell: (o) => (
          <div className="text-right whitespace-nowrap">
            <p className="text-sm font-medium tabular-nums">{money(o.totalAmount)}</p>
            <p className="text-xs text-slate-500">
              {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}
            </p>
          </div>
        ),
      },
      {
        key: 'payment',
        header: 'Payment',
        cell: (o) => (
          <div className="text-sm whitespace-nowrap">
            {paymentModeLabel(o.payment.mode, o.payment.onlineType)}
            {o.payment.status === 'REVERSED' && (
              <span className="ml-1">
                <Badge tone="red">Reversed</Badge>
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (o) => (
          <div className="space-y-0.5">
            <OrderStatusBadge status={o.status} />
            {o.invoice && <p className="font-mono text-xs text-slate-500">{o.invoice.billNo}</p>}
          </div>
        ),
      },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (o: AdminOrder) => (
                // A real button so keyboard and screen-reader users can open the order (the row click is mouse-only).
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open order ${o.orderNo}`}
                  onClick={() => setOpenId(o.id)}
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

  const toProcess = counts.data?.companyToProcess;
  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: 'company', label: 'Orders to SCT Vedic (to process)', count: toProcess },
    { value: 'all', label: 'All Orders' },
  ];
  const filtered = list.hasFilters(KEEP);

  return (
    <>
      <PageHeader
        title="Orders"
        description="Orders placed by Distributors with SCT Vedic Main Company and with upstream Distributors. Accept or reject the orders waiting for SCT Vedic."
        actions={
          can('orders:export') && (
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Order date"
              onExport={(format) => {
                const q: Record<string, string> = { ...exportQuery(params), tab };
                if (tab === 'company') for (const k of ALL_TAB_ONLY) delete q[k];
                return runExport(() => ordersApi.export(q, format));
              }}
            />
          )
        }
      />

      <div role="tablist" aria-label="Order lists" className="mb-4 flex gap-1 border-b border-slate-200">
        {tabs.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={t.value === tab}
            onClick={() => switchTab(t.value)}
            className={cn(
              '-mb-px inline-flex items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition',
              t.value === tab ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
            )}
          >
            {t.label}
            {t.value === 'company' && (
              <span
                className={cn(
                  'rounded-full px-2 py-0.5 text-xs tabular-nums',
                  toProcess ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600',
                )}
                aria-label={toProcess === undefined ? undefined : `${toProcess} to process`}
              >
                {toProcess ?? (counts.error ? '–' : '…')}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'all' && (
        <div className="mb-3">
          <MultiToggle
            label="Status"
            values={ADMIN_ORDER_STATUSES}
            labels={ORDER_STATUS_LABEL as Record<AdminOrderStatus, string>}
            selected={parseList<AdminOrderStatus>(f.status, ADMIN_ORDER_STATUSES)}
            onChange={(next) => setFilter({ status: next.join(',') })}
          />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(s) => setParams({ search: s })}
          placeholder="Search order ID, buyer, code or mobile"
        />
        <DateRange label="Order date" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <Select
          className="w-44"
          aria-label="Payment mode"
          placeholder="All payment modes"
          options={PAYMENT_MODE_CODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))}
          value={f.paymentMode}
          onChange={(e) => setFilter({ paymentMode: e.target.value })}
        />
        {can('tiers:list') && (
          <Select
            searchable
            className="w-44"
            aria-label="Buyer tier"
            placeholder="All tiers"
            options={[
              ...(tiers.data ?? []).map((t) => ({ value: t.id, label: t.isActive ? t.name : `${t.name} (inactive)` })),
              ...(f.tierId && !tiers.data?.some((t) => t.id === f.tierId) ? [{ value: f.tierId, label: 'Chosen tier' }] : []),
            ]}
            value={f.tierId}
            onChange={(e) => setFilter({ tierId: e.target.value })}
          />
        )}
        {canLocations && (
          <Select
            searchable
            className="w-44"
            aria-label="Delivery division"
            placeholder="All divisions"
            options={[
              ...(divisions.data ?? []).map((d) => ({ value: d.id, label: d.name })),
              ...(f.divisionId && !divisions.data?.some((d) => d.id === f.divisionId)
                ? [{ value: f.divisionId, label: 'Chosen division' }]
                : []),
            ]}
            value={f.divisionId}
            onChange={(e) => setFilter({ divisionId: e.target.value })}
          />
        )}
        <ResetFiltersButton active={filtered} onClick={clearAll} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {canDistributors && (
          <div className="flex items-center gap-2" role="group" aria-label="Buyer">
            <span className="text-sm text-slate-600">Buyer</span>
            <DistributorPicker
              className="w-64"
              value={f.buyerId ?? ''}
              knownLabel={rows.find((o) => o.buyer.id === f.buyerId)?.buyer}
              onChange={(buyerId) => setFilter({ buyerId })}
            />
          </div>
        )}
        {tab === 'all' && (
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Supplier">
            <span className="text-sm text-slate-600">Supplier</span>
            <Select
              className="w-56"
              aria-label="Supplier type"
              placeholder="Any supplier"
              options={[
                { value: 'COMPANY', label: COMPANY_NAME },
                { value: 'DISTRIBUTOR', label: 'Upstream Distributors' },
              ]}
              value={supplierChoice}
              onChange={(e) => setFilter({ supplierType: e.target.value, supplierId: '' })}
            />
            {canDistributors && supplierChoice === 'DISTRIBUTOR' && (
              <DistributorPicker
                className="w-64"
                value={f.supplierId ?? ''}
                knownLabel={rows.find((o) => o.supplier.distributor?.id === f.supplierId)?.supplier.distributor ?? undefined}
                onChange={(supplierId) => setFilter({ supplierId, supplierType: 'DISTRIBUTOR' })}
              />
            )}
          </div>
        )}
      </div>
      {canLocations && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="text-sm text-slate-600">Buyer location</span>
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(o) => o.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (o) => setOpenId(o.id) : undefined}
        rowClassName={(o) => (o.status === 'CANCELLED' || o.status === 'REJECTED' ? 'text-slate-500' : '')}
        emptyTitle={
          rangeBad ? 'Check the dates' : filtered ? 'No orders found' : tab === 'company' ? 'No orders to process' : 'No orders yet'
        }
        emptyText={
          rangeBad
            ? `Order date: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : tab === 'company'
                ? 'Orders placed with SCT Vedic Main Company appear here until they are accepted or rejected.'
                : 'Orders appear here when Distributors place them in the Distributor App.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <OrderDetailModal orderId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
