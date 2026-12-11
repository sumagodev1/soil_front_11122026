import { http, api } from './client';
import type { AreaResult, InvoiceState } from './commerce.api';
import type { FarmerRef } from './schedules.api';
import { exportFileName, type ExportFormat, type NamedRef, type Person } from './tasks.api';

/**
 * Monitoring (build step 19): Area Alerts (DA13, Admin Panel §8.5), Crop Results (§6.7, Farmer App Module 18),
 * Dealer Enquiries (§6.8, Farmer App Module 19), Farmer Ranking (§6.9) and the farmer record's Crop results / Usage
 * tabs. The Distributor Location Map (DA12) stays in profiles.api.ts (`distributorsApi.map`, extended in this step).
 * RBAC modules (actions):
 *  - `area_alerts`      list / view / approve (= Review: set New / Reviewed with remarks) / export.
 *                       OWN scope = the selling Distributor (either Distributor of a Cross-Area alert) was created by the caller.
 *  - `crop_results`     list / view / export (view-only: admins never change a submission). OWN = the farmer was created by the caller.
 *  - `dealer_enquiries` "Dealer Enquiries (Dealership)": list / view / edit (= Update Status + Admin Remarks) / export.
 *                       OWN = the farmer was created by the caller.
 *  - `farmer_ranking`   "Farmer Ranking & Usage": list (ranking + the farmer record Usage tab) / export.
 *                       OWN = the farmer was created by the caller.
 * Dates: `…At` are ISO date-times (UTC); `from` / `to` are IST dates `YYYY-MM-DD` (from ≤ to, else 422 body.to
 * "End date cannot be earlier than start date."). Lists return `{ data, meta }` (meta = page, limit, total, totalPages).
 * `locationId` filters (LocationFilter, needs locations:list) match the farmer's village when it is that location or
 * lies under it (State / Division / District / Taluka / Village). Exports: same filters, ≤ 10 000 rows (more → 422
 * "Too many rows to export (N). Narrow the filters to 10,000 or fewer."), IST date-times, no photos.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type { FarmerRef };

/** A Distributor as shown in monitoring lists (current values). */
export interface MonitoringDistributorRef {
  id: string;
  /** DST-000001 */
  code: string;
  businessName: string;
  ownerName: string;
  tier: NamedRef | null;
}

/** The farmer's current Officer (live). */
export interface MonitoringOfficerRef {
  id: string;
  /** OFF-000001 */
  code: string;
  name: string;
}

// ── Area Alerts (DA13) ──────────────────────────────────────────────────────

/** OUTSIDE_AREA / AREA_NOT_VERIFIED: one per farmer sale with that area result; CROSS_AREA: a pair of sales (A in B's area and B in A's). */
export type AreaAlertType = 'OUTSIDE_AREA' | 'AREA_NOT_VERIFIED' | 'CROSS_AREA';
export const AREA_ALERT_TYPES: AreaAlertType[] = ['OUTSIDE_AREA', 'AREA_NOT_VERIFIED', 'CROSS_AREA'];
export const AREA_ALERT_TYPE_LABEL: Record<AreaAlertType, string> = {
  OUTSIDE_AREA: 'Outside Area',
  AREA_NOT_VERIFIED: 'Area Not Verified',
  CROSS_AREA: 'Cross-Area Sales',
};

export type AreaAlertReviewStatus = 'NEW' | 'REVIEWED';
export const AREA_ALERT_REVIEW_LABEL: Record<AreaAlertReviewStatus, string> = { NEW: 'New', REVIEWED: 'Reviewed' };

/** Admin Remarks on an alert: optional, ≤ 500 (proposed in DA13). */
export const AREA_ALERT_REMARKS_MAX = 500;

/** One farmer sale referenced by an alert. Everything is as stored with the sale (never recomputed). */
export interface AreaAlertSale {
  saleId: string;
  /** FS-YYYYMMDD-NNNN */
  saleNo: string;
  /** Sale confirmation time (= the alert date). */
  saleAt: string;
  /** Sale total in rupees (2 decimals). */
  amount: number;
  areaResult: AreaResult;
  distributor: MonitoringDistributorRef;
  farmer: { id: string; code: string; name: string };
  /** The farmer's village at the sale ("Village, Taluka, District"); null when it was missing. */
  village: { id: string; name: string; path: string } | null;
  /**
   * The sale's Farmer Sales Invoice: the ACTIVE one, else the latest (a cancelled-and-reissued sale shows its reissue).
   * Open it with `/commerce/invoices?open=<id>` (needs invoices:list + invoices:view).
   */
  invoice: { id: string; billNo: string; state: InvoiceState } | null;
}

/** One row of GET /area-alerts. Reviewing never changes or cancels the sale. */
export interface AreaAlert {
  id: string;
  type: AreaAlertType;
  reviewStatus: AreaAlertReviewStatus;
  /** Admin Remarks (≤ 500), kept when the alert is set back to New. */
  remarks: string | null;
  /** Set while REVIEWED. */
  reviewedAt: string | null;
  reviewedBy: Person | null;
  createdAt: string;
  updatedAt: string;
  /** The sale that raised the alert (Cross-Area: the later sale, by `sale.distributor`). */
  sale: AreaAlertSale;
  /**
   * "Area assigned to": Distributors (other than the seller) whose assigned areas covered the farmer's village when the
   * sale was confirmed (snapshot). [] for AREA_NOT_VERIFIED and for alerts of sales made before step 19.
   */
  areaAssignedTo: { id: string; code: string; businessName: string }[];
  /** CROSS_AREA only: the earlier sale by the other Distributor (within Settings → Area alerts → Cross-area window). */
  relatedSale: AreaAlertSale | null;
}

export interface AreaAlertDetail extends AreaAlert {
  /** Other alerts on the same sale(s) (e.g. the OUTSIDE_AREA alert of a Cross-Area pair), newest first. */
  linkedAlerts: { id: string; type: AreaAlertType; reviewStatus: AreaAlertReviewStatus; saleNo: string; saleAt: string }[];
}

/** Counts over the caller's scope (all dates). */
export interface AreaAlertCounts {
  new: number;
  reviewed: number;
  byType: Record<AreaAlertType, { new: number; total: number }>;
}

export interface AreaAlertReviewInput {
  reviewStatus: AreaAlertReviewStatus;
  /** ≤ 500 (trimmed); '' clears them; omitted keeps the stored remarks. */
  remarks?: string;
  /** updatedAt the dialog was opened with; mismatch → 409 "This alert was changed by someone else. Reload it and try again." */
  expectedUpdatedAt?: string;
}

// ── Crop Results (§6.7) ─────────────────────────────────────────────────────

/** `deleted` list filter: all (default), exclude, only. */
export type DeletedFilter = 'exclude' | 'only';

/** One row of GET /crop-results. */
export interface CropResult {
  id: string;
  /** Server time of the submission (not editable). */
  submittedAt: string;
  farmer: FarmerRef;
  /** The farmer's current Officer / Distributor. */
  officer: MonitoringOfficerRef | null;
  distributor: MonitoringDistributorRef | null;
  /** The plantation's crop; null for "Other Crop". */
  crop: NamedRef | null;
  /** "Other Crop" name (≤ 60) when no plantation was chosen. */
  otherCropName: string | null;
  /** "Crop · Farm (dd/mm/yyyy)"; null for Other Crop or a plantation since deleted. */
  plantation: { id: string; label: string } | null;
  photoCount: number;
  /** First photo (ImageThumb / filesApi). */
  thumbnailKey: string;
  productCount: number;
  /** Set when the farmer deleted it in the app (hidden from the farmer, kept here: "Deleted by farmer"). */
  deletedByFarmerAt: string | null;
}

export interface CropResultDetail extends CropResult {
  /** 1–5 CROP_RESULT_PHOTO keys, in the farmer's order. */
  photoKeys: string[];
  /** SCT Products Used (current names; inactive products still listed). */
  products: NamedRef[];
  /** Result Description (≤ 500). */
  description: string | null;
  plantationInfo: { id: string; cropName: string; variety: string | null; farmName: string; plantationDate: string } | null;
}

export interface CropResultOptions {
  /** Crops for the filter (active crops, plus any crop already used by a submission), by name. Use cropId 'OTHER' for Other Crop. */
  crops: NamedRef[];
}

// ── Dealer Enquiries (§6.8) ─────────────────────────────────────────────────

export type DealerEnquiryStatus = 'NEW' | 'UNDER_REVIEW' | 'CONTACTED' | 'APPROVED' | 'REJECTED';
export const DEALER_ENQUIRY_STATUSES: DealerEnquiryStatus[] = ['NEW', 'UNDER_REVIEW', 'CONTACTED', 'APPROVED', 'REJECTED'];
export const DEALER_ENQUIRY_STATUS_LABEL: Record<DealerEnquiryStatus, string> = {
  NEW: 'New',
  UNDER_REVIEW: 'Under Review',
  CONTACTED: 'Contacted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
/** Active statuses: only one active enquiry per mobile number. APPROVED / REJECTED are final. */
export const ACTIVE_DEALER_STATUSES: DealerEnquiryStatus[] = ['NEW', 'UNDER_REVIEW', 'CONTACTED'];
/**
 * Allowed status changes (server rule; anything else → 409 "An enquiry that is <from> cannot be moved to <to>.").
 * Saving the same status with new remarks only updates the remarks.
 */
export const DEALER_NEXT_STATUSES: Record<DealerEnquiryStatus, DealerEnquiryStatus[]> = {
  NEW: ['UNDER_REVIEW', 'CONTACTED', 'APPROVED', 'REJECTED'],
  UNDER_REVIEW: ['CONTACTED', 'APPROVED', 'REJECTED'],
  CONTACTED: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  APPROVED: [],
  REJECTED: [],
};
export const DEALER_REMARKS_MAX = 500;

export type NearestDistributor = 'WITHIN_50_KM' | 'MORE_THAN_50_KM';
export const NEAREST_DISTRIBUTOR_LABEL: Record<NearestDistributor, string> = {
  WITHIN_50_KM: 'Within 50 km',
  MORE_THAN_50_KM: 'More than 50 km',
};
/** The four fixed questions (Farmer App F58), in order; also the "answers" filters. */
export const DEALER_QUESTIONS = [
  { key: 'existingSctUser', label: 'Are you an existing SCT user?' },
  { key: 'farmerLicense', label: 'Do you have a Farmer License?' },
  { key: 'krushisevaLicense', label: 'Do you have a KrushiSeva License?' },
  { key: 'nearestDistributor', label: 'How far is the nearest SCT Vedic distributor?' },
] as const;

export interface DealerAnswers {
  existingSctUser: boolean;
  farmerLicense: boolean;
  krushisevaLicense: boolean;
  nearestDistributor: NearestDistributor;
}

/** One row of GET /dealer-enquiries. Applicant details are a snapshot taken at submission. */
export interface DealerEnquiry {
  id: string;
  /** SCT-DLR-YYYYMMDD-XXXX (IST submission date). */
  enquiryNo: string;
  submittedAt: string;
  status: DealerEnquiryStatus;
  /** Full 10-digit mobile (Call applicant: `tel:+91<mobile>`). */
  applicant: { name: string; mobile: string };
  district: NamedRef | null;
  taluka: NamedRef | null;
  village: NamedRef | null;
  /** Link `/profiles/farmers/<id>` with farmers:view; `deleted` = the farmer record was deleted since. */
  farmer: { id: string; code: string; name: string; deleted: boolean };
  answers: DealerAnswers;
  /** Admin Remarks (≤ 500): Admin Panel only, never returned to the app. */
  adminRemarks: string | null;
  /** Last status change (= submittedAt while NEW). */
  statusChangedAt: string;
  updatedAt: string;
}

export interface DealerEnquiryEvent {
  id: string;
  /** null on the first entry (submission). */
  fromStatus: DealerEnquiryStatus | null;
  toStatus: DealerEnquiryStatus;
  /** Remarks saved with that change (admin changes only). */
  remarks: string | null;
  actorKind: 'FARMER' | 'ADMIN';
  /** The admin user; null for the farmer's submission. */
  actor: Person | null;
  at: string;
}

export interface DealerEnquiryDetail extends DealerEnquiry {
  /** Status history, oldest first (every status change with user and time). */
  history: DealerEnquiryEvent[];
  /** = DEALER_NEXT_STATUSES[status]; [] when final. */
  allowedStatuses: DealerEnquiryStatus[];
  /** Earlier enquiries of the same mobile, newest first. */
  previous: { id: string; enquiryNo: string; status: DealerEnquiryStatus; submittedAt: string }[];
}

export type DealerEnquiryCounts = Record<DealerEnquiryStatus, number> & { total: number };

export interface DealerStatusInput {
  status: DealerEnquiryStatus;
  /** ≤ 500; omitted keeps the stored remarks, '' clears them. */
  remarks?: string;
  /** mismatch → 409 "This enquiry was changed by someone else. Reload it and try again." */
  expectedUpdatedAt?: string;
}

// ── Farmer Ranking (§6.9) & Usage ───────────────────────────────────────────

export type RankingBy = 'visits' | 'time';
export const RANKING_BY_LABEL: Record<RankingBy, string> = { visits: 'Most Frequent Visitors', time: 'Maximum Time Spent' };
export type RankingPeriod = 'today' | 'last7' | 'last30' | 'thisMonth' | 'custom' | 'all';
export const RANKING_PERIODS: RankingPeriod[] = ['today', 'last7', 'last30', 'thisMonth', 'custom', 'all'];
export const RANKING_PERIOD_LABEL: Record<RankingPeriod, string> = {
  today: 'Today',
  last7: 'Last 7 Days',
  last30: 'Last 30 Days',
  thisMonth: 'This Month',
  custom: 'Custom range',
  all: 'All Time',
};

/** One ranked farmer. Only ACTIVE, live farmers with at least one counted visit in the period appear. */
export interface RankingRow {
  /** Standard competition rank (1, 1, 3): equal values share a rank. */
  rank: number;
  farmer: FarmerRef & { photoKey: string | null };
  officer: MonitoringOfficerRef | null;
  distributor: MonitoringDistributorRef | null;
  /** Counted visits (sessions ≥ the minimum session) in the period. */
  visits: number;
  /** Counted time in seconds (each session capped at the session cap). Show as "h m". */
  totalTimeSec: number;
  /** round(totalTimeSec / visits). */
  avgTimeSec: number;
  /** End of the farmer's latest session (any period). */
  lastActiveAt: string | null;
}

export interface UsageTotals {
  visits: number;
  totalTimeSec: number;
  avgTimeSec: number;
}

export interface UsageSession {
  id: string;
  startedAt: string;
  endedAt: string;
  /** Time on screen reported by the app. */
  foregroundSec: number;
  /** false = shorter than the minimum session when it was received (not a visit). */
  counted: boolean;
  /** Time counted for ranking (capped). */
  countedSec: number;
}

export type ContactAction = 'CALL' | 'WHATSAPP' | 'DIRECTIONS';
export const CONTACT_ACTION_LABEL: Record<ContactAction, string> = { CALL: 'Call', WHATSAPP: 'WhatsApp', DIRECTIONS: 'Directions' };

/** GET /farmers/:id/usage — the farmer record's Usage tab. */
export interface FarmerUsage {
  allTime: UsageTotals & { firstSessionAt: string | null; lastActiveAt: string | null };
  last30Days: UsageTotals;
  /** Current Settings → Ranking values (for the explanatory note). */
  rules: { newVisitGapMinutes: number; minSessionSeconds: number; sessionCapMinutes: number };
  /** Newest 50 sessions (counted or not). */
  sessions: UsageSession[];
  /** Newest 50 Distributor Locator taps (Call / WhatsApp / Directions). */
  contacts: { id: string; at: string; action: ContactAction; distributor: { id: string; code: string; businessName: string } }[];
}

// ── Downloads ───────────────────────────────────────────────────────────────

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

// ── API ─────────────────────────────────────────────────────────────────────

export const areaAlertsApi = {
  /** area_alerts:list. Counts over the caller's scope. */
  counts: () => one(api.get<AreaAlertCounts>('/area-alerts/counts')),
  /**
   * area_alerts:list (+OWN). Query: page, limit, search (sale no, bill no, distributor name / code, farmer name / code),
   * type (comma list of AreaAlertType), reviewStatus (NEW | REVIEWED), distributorId (either Distributor), tierId (the
   * tier of either Distributor), locationId (farmer's village at the sale is in it), from / to (sale IST date),
   * sortBy saleAt | createdAt (default saleAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AreaAlert[]>('/area-alerts', { params: query, signal }),
  /** area_alerts:export — same filters, `area-alerts-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/area-alerts/export', { ...query, format }, exportFileName('area-alerts', format)),
  /** area_alerts:view (+OWN). 404 "Area alert not found." out of scope. */
  get: (id: string) => one(api.get<AreaAlertDetail>(`/area-alerts/${id}`)),
  /**
   * area_alerts:approve (+OWN on view). Set New / Reviewed and the remarks; audited (old → new). The sale and its invoice
   * never change. Nothing changed → 200 with the alert as is.
   */
  review: (id: string, body: AreaAlertReviewInput) => one(api.patch<AreaAlertDetail>(`/area-alerts/${id}/review`, body)),
};

export const cropResultsApi = {
  /** crop_results:list. Filter options. */
  options: () => one(api.get<CropResultOptions>('/crop-results/options')),
  /**
   * crop_results:list (+OWN). Query: page, limit, search (farmer name / code / mobile, Other Crop name), cropId (uuid or
   * 'OTHER'), locationId, officerId (farmer's current Officer; 'none' = without one), distributorId (current Distributor;
   * 'none'), productId (lists it among the products used), deleted (exclude | only; default all), from / to (submitted IST
   * date), sortBy submittedAt (default), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<CropResult[]>('/crop-results', { params: query, signal }),
  /** crop_results:export — `crop-results-YYYYMMDD.csv|xlsx` (photo count, no photos). */
  export: (query: Query, format: ExportFormat) =>
    download('/crop-results/export', { ...query, format }, exportFileName('crop-results', format)),
  /** crop_results:view (+OWN). Deleted-by-farmer submissions included (flagged). */
  get: (id: string) => one(api.get<CropResultDetail>(`/crop-results/${id}`)),
  /** farmers:view (+OWN) AND crop_results:list. The farmer record's Crop results tab: all submissions (deleted ones flagged), newest first, ≤ 100. */
  forFarmer: (farmerId: string) => one(api.get<CropResult[]>(`/farmers/${farmerId}/crop-results`)),
};

export const dealerEnquiriesApi = {
  /** dealer_enquiries:list. Counts per status over the caller's scope. */
  counts: () => one(api.get<DealerEnquiryCounts>('/dealer-enquiries/counts')),
  /**
   * dealer_enquiries:list (+OWN). Query: page, limit, search (enquiry no, applicant name, mobile), status (comma list),
   * existingSctUser / farmerLicense / krushisevaLicense (YES | NO), nearestDistributor (WITHIN_50_KM | MORE_THAN_50_KM),
   * locationId (the enquiry's District / Taluka snapshot is that location or under it), from / to (submitted IST date),
   * sortBy submittedAt | statusChangedAt (default submittedAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<DealerEnquiry[]>('/dealer-enquiries', { params: query, signal }),
  /** dealer_enquiries:export — `dealer-enquiries-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/dealer-enquiries/export', { ...query, format }, exportFileName('dealer-enquiries', format)),
  /** dealer_enquiries:view (+OWN). */
  get: (id: string) => one(api.get<DealerEnquiryDetail>(`/dealer-enquiries/${id}`)),
  /** dealer_enquiries:edit (+OWN). Status change (history row + audit) and / or Admin Remarks (audit). */
  setStatus: (id: string, body: DealerStatusInput) => one(api.patch<DealerEnquiryDetail>(`/dealer-enquiries/${id}/status`, body)),
};

export const farmerRankingApi = {
  /**
   * farmer_ranking:list (+OWN). Query: by (visits | time, default visits), period (RankingPeriod, default last30),
   * from / to (required with period=custom, 422 body.from "Choose a date range."), locationId (farmer's current village),
   * officerId, distributorId (current), page, limit (default 20, ≤ 100). Rows in rank order (ties: total time / visits,
   * then name).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<RankingRow[]>('/farmer-ranking', { params: query, signal }),
  /** farmer_ranking:export — same filters, all ranked rows (≤ 10 000), `farmer-ranking-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/farmer-ranking/export', { ...query, format }, exportFileName('farmer-ranking', format)),
  /** farmers:view (+OWN) AND farmer_ranking:list. The farmer record's Usage tab (deactivated farmers included). */
  usage: (farmerId: string) => one(api.get<FarmerUsage>(`/farmers/${farmerId}/usage`)),
};
