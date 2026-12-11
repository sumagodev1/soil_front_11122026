import { useMemo, useState } from 'react';
import { Settings2 } from 'lucide-react';
import { paymentsApi, type AdminPayment, type PaymentModeCode } from '@/api/commerce.api';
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
import { formatDateTime } from '@/lib/format';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { money, PAYMENT_MODE_CODES, PAYMENT_MODE_LABEL, PAYMENT_STATUS_LABEL, paymentModeLabel, PaymentStatusBadge } from './commerceParts';
import { DistributorCell, ExportMenu, NO_PAYMENT_ACCESS, runExport } from './orderParts';
import { PaymentDetailModal } from './PaymentDetailModal';
import { PaymentModesModal } from './PaymentModesModal';

const FILTERS = ['distributorId', 'invoiceType', 'mode', 'status', 'from', 'to'] as const;

/** The list's filters and search, without paging and sort (for the summary). */
const summaryQuery = (params: { search: string; filters: Record<string, string> }) => {
  const q: Record<string, string> = {};
  if (params.search) q.search = params.search;
  for (const [k, v] of Object.entries(params.filters)) if (v) q[k] = v;
  return q;
};

function SummaryCard({ label, count, amount }: { label: string; count: number | undefined; amount: number | undefined }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3" role="group" aria-label={label}>
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold text-slate-900 tabular-nums">{amount === undefined ? '—' : money(amount)}</p>
      <p className="text-xs text-slate-500 tabular-nums">
        {count === undefined ? '—' : count} {count === 1 ? 'payment' : 'payments'}
      </p>
    </div>
  );
}

/**
 * Commerce → Payments (Admin Panel DA20): payment records of Distributor orders and farmer sales. Summary cards
 * (all payments, by mode, reversed) for the current filters; filters date, distributor, invoice type, mode, status,
 * search; Export CSV / Excel (payments:export); "Payment modes" (view with payments:list, change with payments:edit).
 * Rows open PaymentDetailModal (payments:view; Reverse Payment with payments:approve); `?open=<paymentId>`.
 * No pending / due / outstanding figures exist: a payment is recorded with its order or sale.
 * Route guard: payments:list.
 */
export function PaymentsPage() {
  const { can } = useCan();
  const list = useListQuery<AdminPayment>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : paymentsApi.list(q, signal),
    defaultSort: { sortBy: 'recordedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const canView = can('payments:view');

  const sq = summaryQuery(params);
  const summaryKey = JSON.stringify(sq);
  const summary = useAsync(() => paymentsApi.summary(sq), [summaryKey], !rangeBad);
  const [modesOpen, setModesOpen] = useState(false);
  const { openId, setOpenId, close } = useOpenParam(canView, NO_PAYMENT_ACCESS);
  const changed = () => {
    reload();
    void summary.reload();
  };

  const columns = useMemo<Column<AdminPayment>[]>(
    () => [
      {
        key: 'invoiceType',
        header: 'Invoice type',
        cell: (p) => (
          <span className="text-sm whitespace-nowrap" title={p.kind === 'PRODUCT_ORDER' ? 'Distributor order' : 'Farmer sale'}>
            {p.invoiceType ?? (p.kind === 'PRODUCT_ORDER' ? 'Order' : 'Sale')}
          </span>
        ),
      },
      {
        key: 'ref',
        header: 'Bill No / Order ID',
        cell: (p) => (
          <div className="font-mono text-sm whitespace-nowrap">
            <p className="text-slate-900">{p.billNo ?? p.orderNo ?? p.saleNo}</p>
            {p.billNo && (p.orderNo || p.saleNo) && <p className="text-xs text-slate-500">{p.orderNo ?? p.saleNo}</p>}
          </div>
        ),
      },
      { key: 'distributor', header: 'Distributor', cell: (p) => <DistributorCell d={p.distributor} /> },
      {
        key: 'mode',
        header: 'Mode',
        cell: (p) => <span className="text-sm whitespace-nowrap">{paymentModeLabel(p.mode, p.onlineType)}</span>,
      },
      {
        key: 'amount',
        header: 'Amount',
        sortKey: 'amount',
        className: 'text-right',
        headerClassName: 'text-right',
        cell: (p) => <span className="text-sm font-medium whitespace-nowrap tabular-nums">{money(p.amount)}</span>,
      },
      {
        key: 'reference',
        header: 'Reference',
        cell: (p) => <span className="font-mono text-xs break-all">{p.transactionReference ?? '—'}</span>,
      },
      { key: 'recordedBy', header: 'Recorded by', cell: (p) => <span className="text-sm">{p.recordedBy?.name ?? '—'}</span> },
      {
        key: 'recordedAt',
        header: 'Date',
        sortKey: 'recordedAt',
        cell: (p) => <span className="text-sm whitespace-nowrap">{formatDateTime(p.recordedAt)}</span>,
      },
      { key: 'status', header: 'Status', cell: (p) => <PaymentStatusBadge status={p.status} /> },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (p: AdminPayment) => (
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open payment ${p.billNo ?? p.orderNo ?? p.saleNo ?? ''}`.trim()}
                  onClick={() => setOpenId(p.id)}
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

  const s = rangeBad ? null : summary.data;
  const filtered = list.hasFilters([]);

  return (
    <>
      <PageHeader
        title="Payments"
        description="Payments recorded with Distributor orders and farmer sales. Refunds are made outside the app; a reversal is recorded here."
        actions={
          <>
            <Button variant="secondary" onClick={() => setModesOpen(true)}>
              <Settings2 className="size-4" /> Payment modes
            </Button>
            {can('payments:export') && (
              <ExportMenu
                rangeBad={rangeBad}
                rangeLabel="Date"
                onExport={(format) => runExport(() => paymentsApi.export(exportQuery(params), format))}
              />
            )}
          </>
        }
      />

      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Payment summary" role="region">
        <SummaryCard label="All payments" count={s?.count} amount={s?.amount} />
        {PAYMENT_MODE_CODES.map((m: PaymentModeCode) => (
          <SummaryCard key={m} label={PAYMENT_MODE_LABEL[m]} count={s?.byMode[m]?.count} amount={s?.byMode[m]?.amount} />
        ))}
        <SummaryCard label="Reversed" count={s?.reversed.count} amount={s?.reversed.amount} />
      </div>
      {summary.error && !rangeBad && <p className="-mt-2 mb-3 text-xs text-red-600">Could not load the summary: {summary.error}</p>}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search bill / order no, reference, distributor or farmer"
        />
        <DateRange label="Date" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {can('distributors:list') && (
          <DistributorPicker
            className="w-64"
            value={f.distributorId ?? ''}
            knownLabel={rows.find((p) => p.distributor.id === f.distributorId)?.distributor}
            onChange={(distributorId) => setFilter({ distributorId })}
          />
        )}
        <Select
          className="w-52"
          aria-label="Invoice type"
          placeholder="All invoice types"
          options={[
            { value: 'POI', label: 'Product Order Invoice (POI)' },
            { value: 'FSI', label: 'Farmer Sales Invoice (FSI)' },
          ]}
          value={f.invoiceType}
          onChange={(e) => setFilter({ invoiceType: e.target.value })}
        />
        <Select
          className="w-44"
          aria-label="Payment mode"
          placeholder="All modes"
          options={PAYMENT_MODE_CODES.map((m) => ({ value: m, label: PAYMENT_MODE_LABEL[m] }))}
          value={f.mode}
          onChange={(e) => setFilter({ mode: e.target.value })}
        />
        <Select
          className="w-36"
          aria-label="Status"
          placeholder="All statuses"
          options={(['PAID', 'REVERSED'] as const).map((v) => ({ value: v, label: PAYMENT_STATUS_LABEL[v] }))}
          value={f.status}
          onChange={(e) => setFilter({ status: e.target.value })}
        />
        <ResetFiltersButton active={filtered} onClick={() => list.clearFilters([])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(p) => p.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(x) => setParams(x)}
        onRowClick={canView ? (p) => setOpenId(p.id) : undefined}
        rowClassName={(p) => (p.status === 'REVERSED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No payments found' : 'No payments yet'}
        emptyText={
          rangeBad
            ? `Date: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Payments appear here when Distributors place orders or record farmer sales.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <PaymentDetailModal paymentId={openId} onClose={close} onChanged={changed} />
      <PaymentModesModal open={modesOpen} onClose={() => setModesOpen(false)} />
    </>
  );
}
