import type {
  AdminOrderStatus,
  AreaResult,
  InvoiceState,
  InvoiceType,
  OnlineType,
  OrderStatus,
  PaymentMode,
  PaymentModeCode,
  PaymentStatus,
} from '@/api/commerce.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';

/**
 * Shared, FROZEN commerce helpers (step 17 contract): labels, badges and money formatting used by both the
 * Orders / Payments screens (FE-1) and the Invoices screens + farmer Purchases tab (FE-2). Neither engineer
 * edits this file; a screen-specific helper lives in that screen's own file.
 */

/** "₹9,400.00"; "—" for null. */
export const money = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const COMPANY_NAME = 'SCT Vedic Main Company';

export const ADMIN_ORDER_STATUSES: AdminOrderStatus[] = ['SUBMITTED', 'ACCEPTED', 'INVOICED', 'REJECTED', 'CANCELLED'];
export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  ACCEPTED: 'Accepted',
  INVOICED: 'Invoiced',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
const ORDER_TONE: Record<OrderStatus, BadgeTone> = {
  DRAFT: 'gray',
  SUBMITTED: 'amber',
  ACCEPTED: 'blue',
  INVOICED: 'green',
  REJECTED: 'red',
  CANCELLED: 'gray',
};
export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return <Badge tone={ORDER_TONE[status]}>{ORDER_STATUS_LABEL[status]}</Badge>;
}

export const INVOICE_TYPE_LABEL: Record<InvoiceType, string> = { POI: 'Product Order Invoice', FSI: 'Farmer Sales Invoice' };
export const INVOICE_STATE_LABEL: Record<InvoiceState, string> = { ACTIVE: 'Active', CANCELLED: 'Cancelled' };
export function InvoiceStateBadge({ state }: { state: InvoiceState }) {
  return <Badge tone={state === 'ACTIVE' ? 'green' : 'gray'}>{INVOICE_STATE_LABEL[state]}</Badge>;
}

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = { PAID: 'Paid', REVERSED: 'Reversed' };
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return <Badge tone={status === 'PAID' ? 'green' : 'red'}>{PAYMENT_STATUS_LABEL[status]}</Badge>;
}

export const PAYMENT_MODE_CODES: PaymentModeCode[] = ['CASH', 'UPI', 'CARD'];
export const PAYMENT_MODE_LABEL: Record<PaymentModeCode, string> = { CASH: 'Cash', UPI: 'Online – UPI', CARD: 'Online – Card' };
/** "Cash", "Online – UPI", "Online – Card". */
export const paymentModeLabel = (mode: PaymentMode, onlineType: OnlineType | null) =>
  mode === 'CASH' ? 'Cash' : onlineType ? PAYMENT_MODE_LABEL[onlineType] : 'Online';

export const AREA_RESULTS: AreaResult[] = ['WITHIN_AREA', 'OUTSIDE_AREA', 'AREA_NOT_VERIFIED'];
export const AREA_RESULT_LABEL: Record<AreaResult, string> = {
  WITHIN_AREA: 'Within Area',
  OUTSIDE_AREA: 'Outside Area',
  AREA_NOT_VERIFIED: 'Area Not Verified',
};
export function AreaResultBadge({ result }: { result: AreaResult }) {
  return <Badge tone={result === 'WITHIN_AREA' ? 'green' : result === 'OUTSIDE_AREA' ? 'red' : 'amber'}>{AREA_RESULT_LABEL[result]}</Badge>;
}

/** Reject / cancel-reissue / reversal reason length (spec "proposed 10–250"). */
export const REASON_MIN = 10;
export const REASON_MAX = 250;
