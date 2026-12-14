import { http, api } from './client';

/**
 * Distributor commerce (Admin Panel §8.6, DA18–DA21; Distributor App Modules 8–10; build step 17): orders placed
 * with SCT Vedic Main Company or an upstream Distributor, Product Order Invoices (POI) and Farmer Sales Invoices
 * (FSI), payment records, payment modes, and the farmer record's purchase history.
 * RBAC modules:
 *  - `orders`   list / view / export; edit = accept / reject orders placed with SCT Vedic Main Company;
 *               approve = override: accept / reject orders placed with an upstream Distributor (proposed).
 *  - `invoices` list / view (incl. the printable document) / export; approve = Cancel & Reissue.
 *  - `payments` list / view / export; edit = payment modes; approve = Reverse Payment.
 * OWN scope = the record's distributor(s) were created by the caller: orders and POIs — the buyer's OR the
 * supplier distributor's createdById; FSIs — the seller's; payments follow their order / sale.
 * Money is a number with 2 decimals (rupees). No tax anywhere; GST number is display only.
 * Drafts (status DRAFT) are never returned by the admin API.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };

export type OrderStatus = 'DRAFT' | 'SUBMITTED' | 'ACCEPTED' | 'INVOICED' | 'REJECTED' | 'CANCELLED';
/** Statuses an admin can see (drafts belong to the buyer only). */
export type AdminOrderStatus = Exclude<OrderStatus, 'DRAFT'>;
export type SupplierType = 'COMPANY' | 'DISTRIBUTOR';
export type PaymentMode = 'CASH' | 'ONLINE';
export type OnlineType = 'UPI' | 'CARD';
/** The three switchable payment modes of DA20 (Cash, Online – UPI, Online – Card). */
export type PaymentModeCode = 'CASH' | 'UPI' | 'CARD';
export type InvoiceType = 'POI' | 'FSI';
export type InvoiceState = 'ACTIVE' | 'CANCELLED';
export type AreaResult = 'WITHIN_AREA' | 'OUTSIDE_AREA' | 'AREA_NOT_VERIFIED';
/** PAID = recorded with the transaction (always); REVERSED = an admin recorded a reversal (original kept). */
export type PaymentStatus = 'PAID' | 'REVERSED';
export type PaymentKind = 'PRODUCT_ORDER' | 'FARMER_SALE';
export type OrderActorKind = 'BUYER' | 'SUPPLIER' | 'ADMIN' | 'SYSTEM';
export type OrderAction = 'ACCEPT' | 'REJECT';
export type ExportFormat = 'csv' | 'xlsx';

/** Live distributor reference (current name / tier), for lists and links to the distributor. */
export interface DistributorRef {
  id: string;
  /** DST-000001 */
  code: string;
  businessName: string;
  ownerName: string;
  tier: { id: string; name: string } | null;
  mobile: string;
}

/** SCT Vedic Main Company (distributor null, name from the `company.name` setting or "SCT Vedic Main Company") or a Distributor. */
export interface OrderSupplier {
  type: SupplierType;
  distributor: DistributorRef | null;
  name: string;
}

export interface PaymentBrief {
  id: string;
  mode: PaymentMode;
  onlineType: OnlineType | null;
  amount: number;
  status: PaymentStatus;
}

export interface InvoiceRef {
  id: string;
  type: InvoiceType;
  /** POI/SCT/2026-27/000118 (older bills: POI/2026-27/000118) */
  billNo: string;
  state: InvoiceState;
}

/** One row of GET /orders. */
export interface AdminOrder {
  id: string;
  /** ORD-YYYYMMDD-NNNN (IST date of submission). */
  orderNo: string;
  /** Submission time. */
  orderDate: string;
  status: AdminOrderStatus;
  buyer: DistributorRef;
  /** The buyer's tier when the order was submitted (its price applies). */
  buyerTierName: string;
  supplier: OrderSupplier;
  totalAmount: number;
  itemCount: number;
  payment: PaymentBrief;
  /** The ACTIVE invoice (or the latest one when all are cancelled); null before acceptance. */
  invoice: InvoiceRef | null;
  /** Division of the delivery locations. */
  division: { id: string; name: string } | null;
  updatedAt: string;
}

export interface OrderLine {
  id: string;
  productId: string;
  packId: string;
  productName: string;
  /** "1 L", "5 kg" */
  unitPackSize: string;
  quantity: number;
  /** The buyer tier's price, snapshotted at submission. */
  rate: number;
  amount: number;
}

export interface OrderDeliveryLocation {
  /** 1–3 */
  seq: number;
  locationName: string;
  village: { id: string; name: string };
  /** "Village, Taluka, District, Division" */
  villagePath: string;
  address: string;
  contactPerson: string;
  contactNumber: string;
  location: { latitude: number; longitude: number } | null;
  deliveryNote: string | null;
}

export interface OrderTimelineItem {
  status: OrderStatus;
  at: string;
  actorKind: OrderActorKind;
  /** Admin user or the distributor's linked user (name); null for SYSTEM. */
  actor: Person | null;
  /** Rejection / cancellation reason, or "Processed by SCT Admin on behalf of the supplier" for an override. */
  note: string | null;
}

export interface PaymentReversal {
  reason: string;
  amount: number;
  at: string;
  by: Person | null;
}

export interface PaymentDetailBrief extends PaymentBrief {
  transactionReference: string | null;
  recordedAt: string;
  recordedBy: Person | null;
  reversal: PaymentReversal | null;
}

/** GET /orders/:id */
export interface AdminOrderDetail extends AdminOrder {
  remarks: string | null;
  lines: OrderLine[];
  deliveryLocations: OrderDeliveryLocation[];
  payment: PaymentDetailBrief;
  /** Oldest first: SUBMITTED, then ACCEPTED + INVOICED, or REJECTED / CANCELLED. */
  timeline: OrderTimelineItem[];
  rejectionReason: string | null;
  cancelReason: string | null;
  /** Every invoice of the order (cancelled originals and reissues), newest first. */
  invoices: InvoiceRef[];
  /**
   * What the caller may do now: ACCEPT / REJECT while SUBMITTED — Company orders with orders:edit, upstream
   * Distributor orders with orders:approve (override). Empty otherwise.
   */
  allowedActions: OrderAction[];
  /** Why the order is view-only for the caller, e.g. "Placed with an upstream Distributor – view only." (null when actions are allowed or the order is final). */
  viewOnlyReason: string | null;
}

export interface OrderCounts {
  /** Company orders in SUBMITTED (the "Orders to SCT Vedic" tab). */
  companyToProcess: number;
  submitted: number;
  invoiced: number;
  rejected: number;
  cancelled: number;
}

// ------------------------------------------------------------------------------------------------ invoices

/** A party block of the invoice snapshot. gstNumber is omitted when not entered. */
export interface InvoiceParty {
  type: SupplierType;
  firmName: string;
  name: string;
  /** Tier name; "SCT Vedic Main Company" for the company. */
  role: string;
  mobile: string;
  licenseNumber: string | null;
  gstNumber?: string;
  address?: string;
}

/** The frozen invoice content (exactly what the printable document shows). Never changes after issue. */
export interface InvoiceDocument {
  type: InvoiceType;
  /** "PRODUCT ORDER INVOICE – Distributor Purchase Invoice" / "FARMER SALES INVOICE – Distributor to Farmer Sale" */
  title: string;
  billNo: string;
  billDateTime: string;
  orderNo: string | null;
  farmerSaleNo: string | null;
  /** From the company.* / invoice.* settings at issue time (SCT supplies the values). */
  company: { name: string; address: string; gstin: string | null; supportPhone: string; helplineHours: string; logoUrl: string | null };
  /** POI: the supplier (company or Distributor); FSI: the selling Distributor ("Sold By"). */
  seller: InvoiceParty;
  /** POI only: the buying Distributor. */
  buyer: InvoiceParty | null;
  /** FSI only ("Sold To"): full name and complete mobile (never masked). */
  soldTo: { farmerName: string; farmerCode: string; mobile: string; village: string; farmName: string | null } | null;
  lines: { productName: string; quantity: number; unitPackSize: string; rate: number; amount: number }[];
  totalAmount: number;
  /** POI only. */
  deliveryLocations:
    | {
        seq: number;
        locationName: string;
        village: string;
        address: string;
        contactPerson: string;
        contactNumber: string;
        deliveryNote: string | null;
      }[]
    | null;
  payment: { mode: PaymentMode; onlineType: OnlineType | null; amountPaid: number; transactionReference: string | null; status: 'PAID' };
  footer: { signatory: string; terms: string; contact: string };
  /** Bill number of the cancelled invoice this one replaces. */
  reissueOf: string | null;
}

/** One row of GET /invoices. */
export interface AdminInvoice {
  id: string;
  type: InvoiceType;
  billNo: string;
  billDate: string;
  state: InvoiceState;
  /** POI: the supplier; FSI: the selling Distributor. */
  seller: OrderSupplier;
  /** POI: the buying Distributor; null for FSI. */
  buyer: DistributorRef | null;
  /** FSI: the farmer; null for POI. */
  farmer: { id: string; code: string; name: string; mobile: string; village: string } | null;
  orderId: string | null;
  orderNo: string | null;
  saleId: string | null;
  saleNo: string | null;
  totalAmount: number;
  payment: PaymentBrief;
  /** FSI only: stored with the sale on the sale date. */
  areaResult: AreaResult | null;
  reissuedFrom: { id: string; billNo: string } | null;
  reissuedTo: { id: string; billNo: string } | null;
}

/** GET /invoices/:id */
export interface AdminInvoiceDetail extends AdminInvoice {
  document: InvoiceDocument;
  cancelledAt: string | null;
  cancelledBy: Person | null;
  cancelReason: string | null;
  createdAt: string;
  /** Cancel & Reissue allowed for the caller now (invoices:approve and state ACTIVE). */
  canCancelReissue: boolean;
}

export interface CancelReissueResult {
  cancelled: AdminInvoiceDetail;
  reissued: AdminInvoiceDetail;
}

// ------------------------------------------------------------------------------------------------ payments

/** One row of GET /payments. */
export interface AdminPayment {
  id: string;
  kind: PaymentKind;
  /** POI for an order once invoiced, FSI for a sale; null for an order not (yet) invoiced. */
  invoiceType: InvoiceType | null;
  invoiceId: string | null;
  billNo: string | null;
  orderId: string | null;
  orderNo: string | null;
  saleId: string | null;
  saleNo: string | null;
  /** The Distributor of the transaction: the buyer of an order, the seller of a farmer sale. */
  distributor: DistributorRef;
  payer: { type: 'DISTRIBUTOR' | 'FARMER'; id: string; code: string; name: string };
  payee: { type: SupplierType; id: string | null; name: string };
  mode: PaymentMode;
  onlineType: OnlineType | null;
  transactionReference: string | null;
  amount: number;
  status: PaymentStatus;
  recordedAt: string;
  /** The user who recorded it (the distributor's linked user). */
  recordedBy: Person | null;
  reversal: PaymentReversal | null;
}

/** GET /payments/:id */
export interface AdminPaymentDetail extends AdminPayment {
  orderStatus: AdminOrderStatus | null;
  invoiceState: InvoiceState | null;
  /** Reverse allowed for the caller now (payments:approve and not reversed). */
  canReverse: boolean;
}

export interface PaymentSummary {
  count: number;
  amount: number;
  byMode: Record<PaymentModeCode, { count: number; amount: number }>;
  reversed: { count: number; amount: number };
}

export interface PaymentModeSetting {
  mode: PaymentModeCode;
  /** "Cash", "Online – UPI", "Online – Card" */
  label: string;
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: Person | null;
}

/** Farmer record → Purchases tab (DA14 purchase history): the farmer's Farmer Sales Invoices. */
export interface FarmerPurchase {
  invoiceId: string;
  billNo: string;
  billDate: string;
  state: InvoiceState;
  saleId: string;
  saleNo: string;
  seller: { id: string; code: string; businessName: string };
  totalAmount: number;
  lineCount: number;
  areaResult: AreaResult;
  paymentStatus: PaymentStatus;
}

/**
 * The export file name the server sends (`<base>-YYYYMMDD.ext`, IST date). Used when the Content-Disposition header
 * cannot be read (API served from another origin without the header exposed through CORS).
 */
export function exportFileName(base: string, format: ExportFormat, now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(now)
    .reduce<Record<string, string>>((acc, p) => ({ ...acc, [p.type]: p.value }), {});
  return `${base}-${parts.year}${parts.month}${parts.day}.${format}`;
}

/** Downloads a server export (CSV / Excel) through the authenticated client and hands it to the browser. */
async function download(url: string, query: Query, fallbackName: string): Promise<void> {
  const res = await http.get<Blob>(url, { params: query, responseType: 'blob', timeout: 120_000 });
  const disposition = String(res.headers?.['content-disposition'] ?? '');
  const name = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? fallbackName;
  const href = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

export const ordersApi = {
  /**
   * Query: page, limit, tab ('company' = supplier COMPANY and status SUBMITTED, i.e. Orders to SCT Vedic to process;
   * 'all' default), search (order no, buyer business / owner name, code, mobile), status (comma list of
   * AdminOrderStatus; ignored for tab=company), buyerId, supplierType (COMPANY | DISTRIBUTOR), supplierId (distributor),
   * tierId (buyer tier at submission), locationId (buyer's business village inside it), divisionId (delivery Division),
   * paymentMode (CASH | UPI | CARD), from / to (submission IST date, from ≤ to), sortBy orderDate | totalAmount
   * (default orderDate), sortOrder (default desc — newest first on both tabs).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AdminOrder[]>('/orders', { params: query, signal }),
  counts: () => one(api.get<OrderCounts>('/orders/counts')),
  /** orders:export — same filters (≤ 10 000 rows), `orders-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) => download('/orders/export', { ...query, format }, exportFileName('orders', format)),
  get: (id: string) => one(api.get<AdminOrderDetail>(`/orders/${id}`)),
  /**
   * SUBMITTED only (else 409). Company order: orders:edit; upstream Distributor order: orders:approve (override).
   * Generates the POI at once → INVOICED; buyer notified. 409 when the order changed since expectedUpdatedAt.
   */
  accept: (id: string, body: { expectedUpdatedAt?: string } = {}) => one(api.post<AdminOrderDetail>(`/orders/${id}/accept`, body)),
  /** reason 10–250 (mandatory). SUBMITTED only (else 409) → REJECTED; buyer notified (refund outside the app). */
  reject: (id: string, body: { reason: string; expectedUpdatedAt?: string }) =>
    one(api.post<AdminOrderDetail>(`/orders/${id}/reject`, body)),
};

export const invoicesApi = {
  /**
   * Query: page, limit, type (POI | FSI, required — the two tabs), search (bill no, order / sale no, seller / buyer /
   * farmer name, code, mobile), state (ACTIVE | CANCELLED), distributorId (POI: buyer or supplier; FSI: seller),
   * tierId (POI: buyer's tier; FSI: seller's tier), supplierType (POI), supplierId (POI), farmerId (FSI),
   * areaResult (FSI), paymentMode (CASH | UPI | CARD), from / to (bill IST date), sortBy billDate | totalAmount
   * (default billDate), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AdminInvoice[]>('/invoices', { params: query, signal }),
  /** invoices:export — same filters (≤ 10 000 rows), `invoices-poi-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/invoices/export', { ...query, format }, exportFileName(`invoices-${String(query.type ?? 'poi').toLowerCase()}`, format)),
  get: (id: string) => one(api.get<AdminInvoiceDetail>(`/invoices/${id}`)),
  /**
   * The printable invoice (official SCT format, self-contained HTML with inline CSS, A4, "CANCELLED" watermark on
   * a cancelled invoice). Print / Save as PDF from the browser (no server PDF library yet).
   */
  document: (id: string) =>
    http.get<string>(`/invoices/${id}/document`, { responseType: 'text', headers: { Accept: 'text/html' } }).then((r) => r.data),
  /** invoices:approve. reason 10–250. ACTIVE only (else 409). Original kept (CANCELLED) and linked; new Bill Number. */
  cancelReissue: (id: string, body: { reason: string }) => one(api.post<CancelReissueResult>(`/invoices/${id}/cancel-reissue`, body)),
};

export const paymentsApi = {
  /**
   * Query: page, limit, search (order / sale / bill no, transaction reference, distributor / farmer name, code,
   * mobile), kind (PRODUCT_ORDER | FARMER_SALE), invoiceType (POI | FSI), distributorId, tierId, mode (CASH | UPI |
   * CARD — UPI / CARD = ONLINE with that type), status (PAID | REVERSED), from / to (recorded IST date), sortBy
   * recordedAt | amount (default recordedAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AdminPayment[]>('/payments', { params: query, signal }),
  /** Totals for the same filters (no pending / due / outstanding figures exist). */
  summary: (query: Query) => one(api.get<PaymentSummary>('/payments/summary', { params: query })),
  /** payments:export — same filters (≤ 10 000 rows), `payments-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) => download('/payments/export', { ...query, format }, exportFileName('payments', format)),
  get: (id: string) => one(api.get<AdminPaymentDetail>(`/payments/${id}`)),
  /** payments:approve. reason 10–250. Already reversed → 409. Original kept; audit. */
  reverse: (id: string, body: { reason: string }) => one(api.post<AdminPaymentDetail>(`/payments/${id}/reverse`, body)),
};

export const paymentModesApi = {
  /** payments:list. Always the three modes, in the order CASH, UPI, CARD. */
  list: () => one(api.get<PaymentModeSetting[]>('/payment-modes')),
  /** payments:edit. At least one mode must stay enabled (422 body.modes). Applies to new orders / sales at once. */
  save: (modes: { mode: PaymentModeCode; enabled: boolean }[]) => one(api.put<PaymentModeSetting[]>('/payment-modes', { modes })),
};

/** Farmer record Purchases tab (farmers:view + ownership, and invoices:list). Plain array, newest first. */
export const farmerPurchasesApi = {
  list: (farmerId: string) => one(api.get<FarmerPurchase[]>(`/farmers/${farmerId}/purchases`)),
};
