import { useMemo, useState } from 'react';
import { Download, X } from 'lucide-react';
import { invoicesApi, type AdminInvoice, type ExportFormat, type InvoiceType } from '@/api/commerce.api';
import { errorMessage } from '@/api/errors';
import { tiersApi } from '@/api/tiers.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { useOpenParam } from '@/pages/support/ticketParts';
import {
  AREA_RESULT_LABEL,
  AREA_RESULTS,
  AreaResultBadge,
  COMPANY_NAME,
  INVOICE_STATE_LABEL,
  InvoiceStateBadge,
  money,
  PAYMENT_MODE_CODES,
  PAYMENT_MODE_LABEL,
  paymentModeLabel,
  PaymentStatusBadge,
} from './commerceParts';
import { InvoiceDetailModal, NO_INVOICE_ACCESS } from './InvoiceDetailModal';

const FILTERS = [
  'type',
  'state',
  'distributorId',
  'tierId',
  'supplierType',
  'supplierId',
  'farmerId',
  'areaResult',
  'paymentMode',
  'from',
  'to',
] as const;
/** Filters that only exist on one tab; cleared when the tab changes. */
const POI_ONLY = ['supplierType', 'supplierId'];
const FSI_ONLY = ['farmerId', 'areaResult'];
const TAB_LABEL: Record<InvoiceType, string> = { POI: 'Product Order Invoices', FSI: 'Farmer Sales Invoices' };

const typeOf = (raw: string | undefined): InvoiceType => (raw === 'FSI' ? 'FSI' : 'POI');

/**
 * Commerce → Invoices (Admin Panel DA21). Two tabs (`?type=POI|FSI`): Product Order Invoices and Farmer Sales
 * Invoices. Filters: bill date, distributor (distributors:list), tier (tiers:list), supplier (POI), farmer
 * (FSI: search; `farmerId` from a link), payment mode, state, area result (FSI). Export CSV / Excel
 * (invoices:export). A row opens the invoice dialog (invoices:view); `?open=<invoiceId>` (the bell, other
 * screens) opens it on load. Route guard: invoices:list.
 */
export function InvoicesPage() {
  const { can } = useCan();
  const list = useListQuery<AdminInvoice>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : invoicesApi.list({ ...q, type: typeOf(q.type as string | undefined) }, signal),
    defaultSort: { sortBy: 'billDate', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const type = typeOf(f.type);
  const poi = type === 'POI';
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const canView = can('invoices:view');
  const canDistributors = can('distributors:list');

  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  const { openId, setOpenId, close } = useOpenParam(canView, NO_INVOICE_ACCESS);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  function switchTab(next: InvoiceType) {
    if (next === type) return;
    const clear = Object.fromEntries((next === 'POI' ? FSI_ONLY : POI_ONLY).map((k) => [k, '']));
    setFilter({ ...clear, type: next === 'POI' ? '' : next });
  }

  async function exportAs(format: ExportFormat) {
    const query: Record<string, string> = { type, sortBy: params.sortBy, sortOrder: params.sortOrder };
    if (params.search) query.search = params.search;
    for (const [k, v] of Object.entries(f)) if (v && k !== 'type') query[k] = v;
    setExporting(format);
    try {
      await invoicesApi.export(query, format);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(null);
    }
  }

  const columns = useMemo<Column<AdminInvoice>[]>(() => {
    const cols: Column<AdminInvoice>[] = [
      {
        key: 'billNo',
        header: 'Bill Number',
        cell: (i) => (
          <div className="min-w-40">
            <p className="font-mono text-sm font-medium text-slate-900">{i.billNo}</p>
            <p className="font-mono text-xs text-slate-500">{i.orderNo ?? i.saleNo}</p>
          </div>
        ),
      },
      {
        key: 'billDate',
        header: 'Date',
        sortKey: 'billDate',
        cell: (i) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(i.billDate)}</span>,
      },
      {
        key: 'seller',
        header: poi ? 'Seller' : 'Sold by',
        cell: (i) =>
          i.seller.distributor ? (
            <div className="min-w-36">
              <p className="font-medium text-slate-900">{i.seller.distributor.businessName}</p>
              <p className="text-xs text-slate-500">
                <span className="font-mono">{i.seller.distributor.code}</span>
                {i.seller.distributor.tier ? ` · ${i.seller.distributor.tier.name}` : ''}
              </p>
            </div>
          ) : (
            <span className="font-medium text-slate-900">{i.seller.name || COMPANY_NAME}</span>
          ),
      },
      {
        key: 'party',
        header: poi ? 'Buyer' : 'Farmer',
        cell: (i) =>
          i.buyer ? (
            <div className="min-w-36">
              <p className="font-medium text-slate-900">{i.buyer.businessName}</p>
              <p className="text-xs text-slate-500">
                <span className="font-mono">{i.buyer.code}</span>
                {i.buyer.tier ? ` · ${i.buyer.tier.name}` : ''}
              </p>
            </div>
          ) : i.farmer ? (
            <div className="min-w-36">
              <p className="font-medium text-slate-900">{i.farmer.name}</p>
              <p className="text-xs text-slate-500">
                <span className="font-mono">{i.farmer.code}</span> · {i.farmer.village}
              </p>
            </div>
          ) : (
            '—'
          ),
      },
      {
        key: 'totalAmount',
        header: 'Total',
        sortKey: 'totalAmount',
        className: 'text-right tabular-nums whitespace-nowrap',
        headerClassName: 'text-right',
        cell: (i) => money(i.totalAmount),
      },
      {
        key: 'payment',
        header: 'Payment',
        cell: (i) => (
          <div className="min-w-28">
            <PaymentStatusBadge status={i.payment.status} />
            <p className="mt-0.5 text-xs text-slate-500">{paymentModeLabel(i.payment.mode, i.payment.onlineType)}</p>
          </div>
        ),
      },
    ];
    if (!poi)
      cols.push({
        key: 'areaResult',
        header: 'Area result',
        cell: (i) => (i.areaResult ? <AreaResultBadge result={i.areaResult} /> : '—'),
      });
    cols.push({
      key: 'state',
      header: 'State',
      cell: (i) => (
        <div className="min-w-28">
          <InvoiceStateBadge state={i.state} />
          {i.reissuedFrom && <p className="mt-0.5 text-xs text-slate-500">Reissue of {i.reissuedFrom.billNo}</p>}
          {i.reissuedTo && <p className="mt-0.5 text-xs text-slate-500">Reissued as {i.reissuedTo.billNo}</p>}
        </div>
      ),
    });
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (i) => (
          // A real button so keyboard and screen-reader users can open the invoice (the row click is mouse-only).
          <Button
            type="button"
            variant="secondary"
            className="px-2.5 py-1"
            aria-label={`Open invoice ${i.billNo}`}
            onClick={() => setOpenId(i.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [poi, canView, setOpenId]);

  const filtered = list.hasFilters(['type']);
  const supplierPicked = rows.find((i) => i.seller.distributor?.id === f.supplierId)?.seller.distributor ?? undefined;
  const distributorPicked = rows.flatMap((i) => [i.buyer, i.seller.distributor]).find((d) => d && d.id === f.distributorId) ?? undefined;

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Product Order Invoices of distributor orders and Farmer Sales Invoices of distributor sales to farmers."
        actions={
          can('invoices:export') && (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                loading={exporting === 'csv'}
                disabled={!!exporting || rangeBad}
                title={rangeBad ? `Bill date: ${BAD_RANGE_MESSAGE.toLowerCase()}` : undefined}
                onClick={() => void exportAs('csv')}
              >
                <Download className="size-4" /> Export CSV
              </Button>
              <Button
                variant="secondary"
                loading={exporting === 'xlsx'}
                disabled={!!exporting || rangeBad}
                title={rangeBad ? `Bill date: ${BAD_RANGE_MESSAGE.toLowerCase()}` : undefined}
                onClick={() => void exportAs('xlsx')}
              >
                <Download className="size-4" /> Export Excel
              </Button>
            </div>
          )
        }
      />

      <Tabs<InvoiceType>
        value={type}
        onChange={switchTab}
        items={[
          { value: 'POI', label: TAB_LABEL.POI },
          { value: 'FSI', label: TAB_LABEL.FSI },
        ]}
      />

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-80"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder={poi ? 'Search bill no, order ID, seller or buyer' : 'Search bill no, sale ID, farmer name, Farmer ID or mobile'}
        />
        <DateRange label="Bill date" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {canDistributors && (
          <DistributorPicker
            className="w-64"
            value={f.distributorId ?? ''}
            knownLabel={distributorPicked}
            onChange={(distributorId) => setFilter({ distributorId })}
          />
        )}
        {can('tiers:list') && (
          <Select
            searchable
            className="w-44"
            aria-label={poi ? "Buyer's tier" : "Seller's tier"}
            placeholder="All tiers"
            options={[
              ...(tiers.data ?? []).map((t) => ({ value: t.id, label: t.isActive ? t.name : `${t.name} (inactive)` })),
              ...(f.tierId && tiers.data && !tiers.data.some((t) => t.id === f.tierId) ? [{ value: f.tierId, label: 'Chosen tier' }] : []),
            ]}
            value={f.tierId}
            onChange={(e) => setFilter({ tierId: e.target.value })}
          />
        )}
        {poi && (
          <Select
            className="w-52"
            aria-label="Supplier"
            placeholder="All suppliers"
            options={[
              { value: 'COMPANY', label: COMPANY_NAME },
              { value: 'DISTRIBUTOR', label: 'Upstream distributors' },
            ]}
            value={f.supplierType}
            onChange={(e) => setFilter({ supplierType: e.target.value, ...(e.target.value !== 'DISTRIBUTOR' ? { supplierId: '' } : {}) })}
          />
        )}
        {poi && f.supplierType === 'DISTRIBUTOR' && canDistributors && (
          <div role="group" aria-label="Supplier distributor" className="w-64">
            <DistributorPicker
              value={f.supplierId ?? ''}
              knownLabel={supplierPicked}
              onChange={(supplierId) => setFilter({ supplierId })}
            />
          </div>
        )}
        {!poi && (
          <Select
            className="w-44"
            aria-label="Area result"
            placeholder="Any area result"
            options={AREA_RESULTS.map((a) => ({ value: a, label: AREA_RESULT_LABEL[a] }))}
            value={f.areaResult}
            onChange={(e) => setFilter({ areaResult: e.target.value })}
          />
        )}
        <Select
          className="w-44"
          aria-label="Payment mode"
          placeholder="All payment modes"
          options={PAYMENT_MODE_CODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))}
          value={f.paymentMode}
          onChange={(e) => setFilter({ paymentMode: e.target.value })}
        />
        <Select
          className="w-36"
          aria-label="State"
          placeholder="Any state"
          options={(['ACTIVE', 'CANCELLED'] as const).map((s) => ({ value: s, label: INVOICE_STATE_LABEL[s] }))}
          value={f.state}
          onChange={(e) => setFilter({ state: e.target.value })}
        />
        {!poi && f.farmerId && (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-800">
            One farmer
            <button
              type="button"
              aria-label="Clear farmer filter"
              className="rounded p-0.5 hover:bg-brand-100"
              onClick={() => setFilter({ farmerId: '' })}
            >
              <X className="size-3.5" />
            </button>
          </span>
        )}
        <ResetFiltersButton active={filtered} onClick={() => list.clearFilters(['type'])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(i) => i.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (i) => setOpenId(i.id) : undefined}
        rowClassName={(i) => (i.state === 'CANCELLED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No invoices found' : `No ${TAB_LABEL[type]} yet`}
        emptyText={
          rangeBad
            ? `Bill date: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : poi
                ? 'An invoice is issued when an order is accepted.'
                : 'An invoice is issued with every distributor sale to a farmer.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <InvoiceDetailModal invoiceId={openId} onClose={close} onChanged={reload} />
    </>
  );
}
