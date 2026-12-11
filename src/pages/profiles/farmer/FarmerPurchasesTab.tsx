import { useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { farmerPurchasesApi, type FarmerPurchase } from '@/api/commerce.api';
import { DataTable, type Column } from '@/components/common/DataTable';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { AreaResultBadge, InvoiceStateBadge, money, PaymentStatusBadge } from '@/pages/commerce/commerceParts';

const invoicePath = (invoiceId: string) => `/commerce/invoices?open=${encodeURIComponent(invoiceId)}`;

/**
 * Farmer record → Purchases tab (Admin Panel DA14 purchase history, GET /farmers/:id/purchases; farmers:view and
 * invoices:list): the farmer's Farmer Sales Invoices, newest first, cancelled ones included. With invoices:view a
 * purchase opens its invoice on the Invoices screen.
 */
export function FarmerPurchasesTab({ farmerId }: { farmerId: string }) {
  const { can } = useCan();
  const canView = can('invoices:view');
  const navigate = useNavigate();
  const list = useAsync(() => farmerPurchasesApi.list(farmerId), [farmerId]);

  const columns = useMemo<Column<FarmerPurchase>[]>(
    () => [
      {
        key: 'billNo',
        header: 'Bill No',
        cell: (p) => (
          <div className="min-w-40">
            {canView ? (
              <Link
                to={invoicePath(p.invoiceId)}
                className="font-mono text-sm font-medium text-slate-900 hover:underline focus-visible:underline"
                aria-label={`Open invoice ${p.billNo}`}
              >
                {p.billNo}
              </Link>
            ) : (
              <span className="font-mono text-sm font-medium text-slate-900">{p.billNo}</span>
            )}
            <p className="font-mono text-xs text-slate-500">{p.saleNo}</p>
          </div>
        ),
      },
      {
        key: 'billDate',
        header: 'Date',
        cell: (p) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(p.billDate)}</span>,
      },
      {
        key: 'seller',
        header: 'Sold by',
        cell: (p) => (
          <div className="min-w-36">
            <p className="font-medium text-slate-900">{p.seller.businessName}</p>
            <p className="font-mono text-xs text-slate-500">{p.seller.code}</p>
          </div>
        ),
      },
      {
        key: 'totalAmount',
        header: 'Total',
        className: 'text-right tabular-nums whitespace-nowrap',
        headerClassName: 'text-right',
        cell: (p) => (
          <div>
            <p>{money(p.totalAmount)}</p>
            <p className="text-xs text-slate-500">
              {p.lineCount} item{p.lineCount === 1 ? '' : 's'}
            </p>
          </div>
        ),
      },
      { key: 'areaResult', header: 'Area result', cell: (p) => <AreaResultBadge result={p.areaResult} /> },
      { key: 'payment', header: 'Payment', cell: (p) => <PaymentStatusBadge status={p.paymentStatus} /> },
      { key: 'state', header: 'State', cell: (p) => <InvoiceStateBadge state={p.state} /> },
    ],
    [canView],
  );

  return (
    <DataTable
      columns={columns}
      rows={list.data ?? []}
      rowKey={(p) => p.invoiceId}
      loading={list.loading}
      error={list.error}
      onRetry={() => void list.reload()}
      onRowClick={canView ? (p) => navigate(invoicePath(p.invoiceId)) : undefined}
      rowClassName={(p) => (p.state === 'CANCELLED' ? 'text-slate-500' : '')}
      emptyTitle="No purchases yet."
      emptyText="Products sold to this farmer by a distributor appear here with their Farmer Sales Invoice."
    />
  );
}
