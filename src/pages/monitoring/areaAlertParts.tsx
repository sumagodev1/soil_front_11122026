import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
  AREA_ALERT_REVIEW_LABEL,
  AREA_ALERT_TYPE_LABEL,
  type AreaAlert,
  type AreaAlertReviewStatus,
  type AreaAlertSale,
  type AreaAlertType,
  type MonitoringDistributorRef,
} from '@/api/monitoring.api';
import { distributorsApi } from '@/api/profiles.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import type { Column } from '@/components/common/DataTable';
import { Select } from '@/components/common/Select';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { money } from '@/pages/commerce/commerceParts';
import type { DetailError } from '@/pages/support/ticketParts';

/** Shared bits of Area Alerts (DA13, Admin Panel §8.5, build step 19): labels, badges, the list columns and filters. */

export const NO_AREA_ALERT_ACCESS = 'You do not have access to this alert';
export const REVIEW_NOTE = 'Reviewing never changes or cancels the sale.';

const TYPE_TONE: Record<AreaAlertType, BadgeTone> = { OUTSIDE_AREA: 'red', AREA_NOT_VERIFIED: 'amber', CROSS_AREA: 'brand' };
const REVIEW_TONE: Record<AreaAlertReviewStatus, BadgeTone> = { NEW: 'blue', REVIEWED: 'green' };

export function AreaAlertTypeBadge({ type }: { type: AreaAlertType }) {
  return <Badge tone={TYPE_TONE[type] ?? 'gray'}>{AREA_ALERT_TYPE_LABEL[type] ?? type}</Badge>;
}
export function ReviewStatusBadge({ status }: { status: AreaAlertReviewStatus }) {
  return <Badge tone={REVIEW_TONE[status] ?? 'gray'}>{AREA_ALERT_REVIEW_LABEL[status] ?? status}</Badge>;
}

/** Distributor link target: the Distributors list searched by the code (there is no Distributor page route). */
export const distributorHref = (code: string) => `/profiles/distributors?search=${encodeURIComponent(code)}`;
/** The sale's invoice in the Invoices screen. */
export const invoiceHref = (invoiceId: string) => `/commerce/invoices?open=${encodeURIComponent(invoiceId)}`;

/** "DST-000001 · Business" with the owner and tier underneath. */
export function DistributorRefView({ d, linked = false }: { d: MonitoringDistributorRef; linked?: boolean }) {
  return (
    <span className="block">
      {linked ? (
        <Link to={distributorHref(d.code)} className="font-medium text-brand-700 underline">
          {d.businessName}
        </Link>
      ) : (
        <span className="font-medium text-slate-900">{d.businessName}</span>
      )}{' '}
      <span className="font-mono text-xs text-slate-500">{d.code}</span>
      <span className="block text-xs text-slate-500">
        {d.ownerName}
        {d.tier ? ` · ${d.tier.name}` : ''}
      </span>
    </span>
  );
}

/** One line per sale of the alert: the alert's sale, then (Cross-Area) the related sale, separated by a rule. */
function PerSale({ a, render }: { a: AreaAlert; render: (s: AreaAlertSale) => ReactNode }) {
  if (!a.relatedSale) return <>{render(a.sale)}</>;
  return (
    <div className="space-y-1.5">
      <div>{render(a.sale)}</div>
      <div className="border-t border-dashed border-slate-200 pt-1.5">{render(a.relatedSale)}</div>
    </div>
  );
}

/** "Area assigned to" as "Business (DST-…)" names. */
export const areaOwners = (a: Pick<AreaAlert, 'areaAssignedTo'>) => a.areaAssignedTo.map((d) => `${d.businessName} (${d.code})`).join(', ');

/** Columns of the Area Alerts list. `onOpen` absent (no area_alerts:view) = no Open buttons. */
export function areaAlertColumns({ onOpen }: { onOpen?: (id: string) => void }): Column<AreaAlert>[] {
  const cols: Column<AreaAlert>[] = [
    { key: 'type', header: 'Alert', cell: (a) => <AreaAlertTypeBadge type={a.type} /> },
    {
      key: 'saleAt',
      header: 'Sale date',
      sortKey: 'saleAt',
      cell: (a) => <PerSale a={a} render={(s) => <span className="whitespace-nowrap text-slate-700">{formatDateTime(s.saleAt)}</span>} />,
    },
    {
      key: 'distributor',
      header: 'Distributor',
      cell: (a) => (
        <div className="min-w-44 text-sm">
          <PerSale a={a} render={(s) => <DistributorRefView d={s.distributor} />} />
        </div>
      ),
    },
    {
      key: 'farmer',
      header: 'Farmer',
      cell: (a) => (
        <div className="min-w-36 text-sm">
          <PerSale
            a={a}
            render={(s) => (
              <span className="block">
                <span className="font-medium text-slate-900">{s.farmer.name}</span>
                <span className="block font-mono text-xs text-slate-500">{s.farmer.code}</span>
              </span>
            )}
          />
        </div>
      ),
    },
    {
      key: 'village',
      header: 'Farmer village',
      cell: (a) => (
        <div className="min-w-36 text-sm text-slate-700">
          <PerSale
            a={a}
            render={(s) =>
              s.village ? (
                <span className="line-clamp-2" title={s.village.path}>
                  {s.village.path}
                </span>
              ) : (
                <span className="text-slate-400">Not recorded</span>
              )
            }
          />
        </div>
      ),
    },
    {
      key: 'areaAssignedTo',
      header: 'Area assigned to',
      cell: (a) =>
        a.areaAssignedTo.length ? (
          <ul className="min-w-36 text-sm text-slate-700">
            {a.areaAssignedTo.map((d) => (
              <li key={d.id}>
                {d.businessName} <span className="font-mono text-xs text-slate-500">{d.code}</span>
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'billNo',
      header: 'Bill no',
      cell: (a) => (
        <div className="text-sm">
          <PerSale
            a={a}
            render={(s) => (
              <span className="block">
                <span className="font-mono text-slate-900">{s.invoice?.billNo ?? '—'}</span>
                <span className="block font-mono text-xs text-slate-500">{s.saleNo}</span>
              </span>
            )}
          />
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      className: 'text-right tabular-nums',
      headerClassName: 'text-right',
      cell: (a) => <PerSale a={a} render={(s) => <span className="whitespace-nowrap">{money(s.amount)}</span>} />,
    },
    { key: 'reviewStatus', header: 'Review', cell: (a) => <ReviewStatusBadge status={a.reviewStatus} /> },
  ];
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (a) => (
        // A real button so keyboard and screen-reader users can open the alert (the row click is mouse-only).
        <Button
          type="button"
          variant="ghost"
          className="px-2 py-1"
          aria-label={`Open ${AREA_ALERT_TYPE_LABEL[a.type] ?? a.type} alert for sale ${a.sale.saleNo}`}
          onClick={() => onOpen(a.id)}
        >
          Open
        </Button>
      ),
    });
  return cols;
}

/**
 * Distributor filter (either Distributor of the alert); needs distributors:list. Unlike the schedules filter it has no
 * "None" choice: every alert has a Distributor.
 */
export function AlertDistributorFilter({
  value,
  onChange,
  enabled,
  label = 'Distributor',
}: {
  value: string;
  onChange: (v: string) => void;
  enabled: boolean;
  label?: string;
}) {
  const distributors = useAsync(() => distributorsApi.options(), [], enabled);
  if (!enabled) return null;
  return (
    <Select
      searchable
      className="w-52"
      aria-label={label}
      placeholder="All distributors"
      options={[
        ...(distributors.data ?? []).map((d) => ({ value: d.id, label: `${d.businessName} (${d.code})` })),
        ...(value && !distributors.data?.some((d) => d.id === value) ? [{ value, label: 'Chosen distributor' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * Closes a detail dialog whose record cannot be shown: 403 (no access) with `deniedMessage`, 404 (not found or out of
 * the caller's scope) with the server's message.
 */
export function useCloseOnDenied(error: DetailError | null, deniedMessage: string, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (error?.status !== 403 && error?.status !== 404) return;
    toast.error(error.status === 403 ? deniedMessage : error.message);
    onCloseRef.current();
  }, [error, deniedMessage]);
}
