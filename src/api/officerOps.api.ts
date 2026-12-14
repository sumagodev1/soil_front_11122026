import { http, api } from './client';
import type { FarmerRef } from './schedules.api';
import type { RequestType, TicketStatus } from './support.api';
import { exportFileName, type ExportFormat, type NamedRef, type Person, type TaskFile, type TaskOfficerRef } from './tasks.api';
import type { FarmerPriority } from './visits.api';

/**
 * Officer operations (build step 18b): Critical Farmer Management (§9.8, A13), Weekly Distributor Reports (§9.9, A14)
 * and Employee Recognition (§9.10, A15).
 * RBAC modules (actions):
 *  - `critical_farmers`  list / view / create (= Mark Priority) / edit (= Change Priority, reason, linked ticket, Admin
 *                        Remarks) / approve (= Review follow-ups: Mark Resolved, Return to Pending) / export.
 *                        OWN scope = the farmer was created by the caller.
 *  - `weekly_reports`    list / view (incl. Download) / approve (= Mark Reviewed, Request Clarification) / export.
 *                        OWN scope = the Officer was created by the caller.
 *  - `recognitions`      list / view / create (= Preview + Send). OWN scope = sent by the caller.
 * Dates: `…At` are ISO date-times (UTC); `from` / `to` are IST dates `YYYY-MM-DD` (from ≤ to, else 422 body.to).
 * Visits / enquiries are in visits.api.ts.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type { FarmerPriority };

// ── Critical farmers (A13) ──────────────────────────────────────────────────

/** PENDING (marked / returned) → FOLLOW_UP_DONE (the Officer recorded a follow-up) → RESOLVED (admin). */
export type FollowUpStatus = 'PENDING' | 'FOLLOW_UP_DONE' | 'RESOLVED';
/** VISIT = an Officer visit recorded as a Critical Farmer follow-up; CALL / OTHER = O6.3. */
export type FollowUpType = 'VISIT' | 'CALL' | 'OTHER';
export type PriorityEventKind = 'MARKED' | 'PRIORITY_CHANGED' | 'DETAILS_UPDATED' | 'FOLLOW_UP' | 'RESOLVED' | 'RETURNED_TO_PENDING';

/** The optional Farmer App complaint / query linked to the priority (any ticket of the farmer). */
export interface PriorityTicketRef {
  id: string;
  ticketNo: string;
  requestType: RequestType;
  type: NamedRef;
  subject: string;
  status: TicketStatus;
}

/** One row of GET /critical-farmers (a farmer with a priority record; default list = HIGH and CRITICAL). */
export interface CriticalFarmer {
  farmerId: string;
  farmer: FarmerRef;
  /** The responsible Officer = the farmer's current selected Officer; null = "No Officer assigned". */
  officer: TaskOfficerRef | null;
  priority: FarmerPriority;
  /** 10–500 (mandatory for HIGH / CRITICAL). */
  reason: string | null;
  ticket: PriorityTicketRef | null;
  followUpStatus: FollowUpStatus;
  /** Latest priority change or follow-up. */
  lastActivityAt: string;
  markedAt: string;
  markedBy: Person | null;
  /** ≤ 500; shown to the Officer (O6.2). Never the admin private notes. */
  adminRemarks: string | null;
  followUpCount: number;
  updatedAt: string;
}

export interface PriorityFollowUp {
  id: string;
  type: FollowUpType;
  /** 10–500 for CALL / OTHER; VISIT: null (see the visit). */
  details: string | null;
  officer: TaskOfficerRef;
  /** VISIT: the Officer visit (open it at /field/officer-visits?open=<visitId>). */
  visitId: string | null;
  /** Remarks of the admin action that reviewed this follow-up (Resolve / Return to Pending), written once. */
  adminRemarks: string | null;
  at: string;
}

export interface PriorityEvent {
  id: string;
  event: PriorityEventKind;
  fromPriority: FarmerPriority | null;
  toPriority: FarmerPriority | null;
  fromStatus: FollowUpStatus | null;
  toStatus: FollowUpStatus | null;
  /** Reason / remarks / follow-up details of the event. */
  note: string | null;
  by: { name: string; kind: 'ADMIN' | 'OFFICER' | 'SYSTEM' } | null;
  at: string;
}

export interface CriticalFarmerDetail extends CriticalFarmer {
  /** Newest first. */
  followUps: PriorityFollowUp[];
  /** View History: priority changes and follow-ups, oldest first. */
  history: PriorityEvent[];
}

export interface CriticalFarmerCounts {
  /** Farmers now CRITICAL / HIGH. */
  critical: number;
  high: number;
  /** HIGH / CRITICAL farmers by follow-up status. */
  pending: number;
  followUpDone: number;
  resolved: number;
  /** HIGH / CRITICAL farmers with no selected Officer. */
  noOfficer: number;
}

/** Farmer lookup for Mark Priority ("Any farmer": live farmers, scope applied). */
export interface PriorityFarmerOption extends FarmerRef {
  officer: { id: string; code: string; name: string } | null;
  /** Current priority (NORMAL when none). */
  priority: FarmerPriority;
}

export interface MarkPriorityInput {
  farmerId: string;
  priority: Exclude<FarmerPriority, 'NORMAL'>;
  /** 10–500. */
  reason: string;
  /** One of the farmer's tickets, or null. */
  ticketId?: string | null;
  /** ≤ 500. */
  adminRemarks?: string | null;
}

export interface ChangePriorityInput {
  priority: FarmerPriority;
  /** 10–500, mandatory for HIGH / CRITICAL; optional ≤ 500 for NORMAL. */
  reason?: string | null;
  ticketId?: string | null;
  adminRemarks?: string | null;
  expectedUpdatedAt?: string;
}

// ── Weekly Distributor Reports (A14) ────────────────────────────────────────

/** SUBMITTED → REVIEWED or CLARIFICATION_REQUIRED (→ REVIEWED). Reports are never edited or deleted. */
export type WeeklyReportStatus = 'SUBMITTED' | 'REVIEWED' | 'CLARIFICATION_REQUIRED';

export interface WeeklyReport {
  id: string;
  officer: TaskOfficerRef;
  submittedAt: string;
  /** 1–5 (WEEKLY_REPORT_DOC). */
  fileCount: number;
  /** Distributors mapped to the Officer at submission (may be 0). */
  coveredDistributorCount: number;
  status: WeeklyReportStatus;
  reviewedAt: string | null;
  clarificationAt: string | null;
}

export interface WeeklyReportReviewNote {
  remarks: string | null;
  by: Person | null;
  at: string;
}

export interface WeeklyReportDetail extends WeeklyReport {
  files: TaskFile[];
  /** ≤ 2000. */
  additionalInformation: string | null;
  /** Snapshot at submission (current names). */
  coveredDistributors: { id: string; code: string; businessName: string; tier: NamedRef | null }[];
  /** Mark Reviewed (remarks optional ≤ 500). */
  review: WeeklyReportReviewNote | null;
  /** Request Clarification (remarks 10–500), retained on the report. */
  clarification: WeeklyReportReviewNote | null;
  updatedAt: string;
}

/** Download all: short-lived links (a few minutes). Single files: filesApi.open(fileKey). */
export interface WeeklyReportFileLink extends TaskFile {
  url: string;
}

export interface WeeklyReportCounts {
  submitted: number;
  reviewed: number;
  clarificationRequired: number;
}

// ── Recognition (A15) ───────────────────────────────────────────────────────

export type RecognitionCategory = 'EMPLOYEE_OF_THE_MONTH' | 'EMPLOYEE_OF_THE_QUARTER' | 'EMPLOYEE_OF_THE_YEAR';
/** Who receives the announcement (independent of the recognised Officer): every ACTIVE officer, or the selected ones (1–500). */
export type RecognitionRecipients = { mode: 'ALL' } | { mode: 'SELECTED'; officerIds: string[] };

export interface RecognitionInput {
  category: RecognitionCategory;
  /** The recognised Officer (ACTIVE). */
  officerId: string;
  /** 1–50, e.g. "November 2026". */
  period: string;
  /** 5–100. */
  title: string;
  /** 10–1000. */
  message: string;
  /** ≤ 250, information only (no payment). */
  rewardDetails?: string | null;
  recipients: RecognitionRecipients;
}

/** The announcement as Officers see it (O07). */
export interface RecognitionAnnouncement {
  category: RecognitionCategory;
  title: string;
  message: string;
  recognisedEmployee: { id: string; name: string; photoKey: string | null; position: string | null };
  period: string;
  rewardDetails: string | null;
  /** null in a preview. */
  sentAt: string | null;
  sentBy: string;
}

export interface RecognitionPreview {
  announcement: RecognitionAnnouncement;
  /** ACTIVE officers in the recipients. */
  recipientCount: number;
  /** Of those, with an app login (they get the notification). */
  reachable: number;
  withoutLogin: number;
}

/** One row of GET /recognitions (history). Sent recognitions are never edited or deleted. */
export interface Recognition {
  id: string;
  category: RecognitionCategory;
  officer: TaskOfficerRef;
  period: string;
  title: string;
  recipientsMode: RecognitionRecipients['mode'];
  recipientCount: number;
  /** Recipients who opened it (notification read or announcement opened). */
  readCount: number;
  sentAt: string;
  sentBy: Person | null;
}

export interface RecognitionDetail extends Recognition {
  message: string;
  rewardDetails: string | null;
  announcement: RecognitionAnnouncement;
  recipients: { officer: TaskOfficerRef; hasLogin: boolean; readAt: string | null }[];
}

/** ACTIVE officers for the recognised-employee lookup and the Selected Officers list. */
export interface RecognitionOfficer {
  id: string;
  code: string;
  name: string;
  photoKey: string | null;
  designation: NamedRef | null;
  districts: NamedRef[];
  hasLogin: boolean;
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

export const criticalFarmersApi = {
  counts: () => one(api.get<CriticalFarmerCounts>('/critical-farmers/counts')),
  /**
   * critical_farmers:list. Query: page, limit, search (farmer name / code / mobile), priority (comma list; default
   * HIGH,CRITICAL), followUpStatus (comma list), officerId (uuid, or 'none' = No Officer assigned), locationId (farmer's
   * village in it), from / to (marked IST date), sortBy lastActivityAt | markedAt | priority (default markedAt: newest first),
   * sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<CriticalFarmer[]>('/critical-farmers', { params: query, signal }),
  /** critical_farmers:export — same filters, `critical-farmers-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/critical-farmers/export', { ...query, format }, exportFileName('critical-farmers', format)),
  /** critical_farmers:create. Farmer lookup (any live farmer, scope applied). Query: search (≥ 2 chars). ≤ 20. */
  farmerOptions: (query: Query) => one(api.get<PriorityFarmerOption[]>('/critical-farmers/farmer-options', { params: query })),
  /** critical_farmers:list. The farmer's tickets (newest first, ≤ 50) for the Complaint / Query Reference. Query: farmerId. */
  ticketOptions: (query: Query) => one(api.get<PriorityTicketRef[]>('/critical-farmers/ticket-options', { params: query })),
  /**
   * critical_farmers:create (+OWN). Mark Priority (HIGH / CRITICAL, reason 10–500). The farmer already HIGH / CRITICAL →
   * 409 "This farmer already has a priority. Change it instead.". The responsible Officer is notified. 201.
   */
  mark: (body: MarkPriorityInput) => one(api.post<CriticalFarmerDetail>('/critical-farmers', body)),
  /** critical_farmers:view (+OWN). With follow-ups and View History. */
  get: (farmerId: string) => one(api.get<CriticalFarmerDetail>(`/critical-farmers/${farmerId}`)),
  /**
   * critical_farmers:edit (+OWN). Change Priority / reason / linked ticket / Admin Remarks. Into HIGH / CRITICAL from
   * NORMAL or from a RESOLVED follow-up → follow-up PENDING; to NORMAL → RESOLVED. The Officer is notified when the new
   * priority is HIGH / CRITICAL and differs from the old one. Stale expectedUpdatedAt → 409.
   */
  update: (farmerId: string, body: ChangePriorityInput) => one(api.patch<CriticalFarmerDetail>(`/critical-farmers/${farmerId}`, body)),
  /** critical_farmers:approve (+OWN on view). PENDING / FOLLOW_UP_DONE → RESOLVED; remarks optional ≤ 500. */
  resolve: (farmerId: string, body: { remarks?: string; expectedUpdatedAt?: string } = {}) =>
    one(api.post<CriticalFarmerDetail>(`/critical-farmers/${farmerId}/resolve`, body)),
  /** critical_farmers:approve (+OWN on view). FOLLOW_UP_DONE / RESOLVED → PENDING; remarks 10–500. The Officer is notified. */
  returnToPending: (farmerId: string, body: { remarks: string; expectedUpdatedAt?: string }) =>
    one(api.post<CriticalFarmerDetail>(`/critical-farmers/${farmerId}/return-to-pending`, body)),
};

export const weeklyReportsApi = {
  /** weekly_reports:list. Live officers of every status (scope applied), for the filter. */
  officers: () => one(api.get<{ id: string; code: string; name: string; status: TaskOfficerRef['status'] }[]>('/weekly-reports/officers')),
  counts: () => one(api.get<WeeklyReportCounts>('/weekly-reports/counts')),
  /**
   * weekly_reports:list. Query: page, limit, officerId, status (comma list of WeeklyReportStatus), distributorId (covered),
   * from / to (submitted IST date), search (officer name / code), sortBy submittedAt (default), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<WeeklyReport[]>('/weekly-reports', { params: query, signal }),
  /** weekly_reports:export — `weekly-reports-YYYYMMDD.csv|xlsx` (the register, not the files). */
  export: (query: Query, format: ExportFormat) =>
    download('/weekly-reports/export', { ...query, format }, exportFileName('weekly-reports', format)),
  /** weekly_reports:view (+OWN). */
  get: (id: string) => one(api.get<WeeklyReportDetail>(`/weekly-reports/${id}`)),
  /** weekly_reports:view (+OWN). Download all: short-lived links to every file. */
  files: (id: string) => one(api.get<{ files: WeeklyReportFileLink[] }>(`/weekly-reports/${id}/files`)),
  /** weekly_reports:approve (+OWN on view). SUBMITTED / CLARIFICATION_REQUIRED → REVIEWED; remarks optional ≤ 500. Officer notified. */
  review: (id: string, body: { remarks?: string; expectedUpdatedAt?: string } = {}) =>
    one(api.post<WeeklyReportDetail>(`/weekly-reports/${id}/review`, body)),
  /** weekly_reports:approve (+OWN on view). SUBMITTED → CLARIFICATION_REQUIRED; remarks 10–500 (kept on the report). Officer notified. */
  requestClarification: (id: string, body: { remarks: string; expectedUpdatedAt?: string }) =>
    one(api.post<WeeklyReportDetail>(`/weekly-reports/${id}/clarification`, body)),
};

export const recognitionsApi = {
  /** recognitions:list. ACTIVE officers (recognised employee + Selected Officers). Query: search, designationId, districtId. ≤ 500. */
  officers: (query: Query = {}) => one(api.get<RecognitionOfficer[]>('/recognitions/officers', { params: query })),
  /**
   * recognitions:list. History newest first. Query: page, limit, search (title, officer name / code), category, officerId
   * (recognised), from / to (sent IST date).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<Recognition[]>('/recognitions', { params: query, signal }),
  /** recognitions:create. Shows the announcement as Officers will see it, with the recipient count (nothing is saved). */
  preview: (body: RecognitionInput) => one(api.post<RecognitionPreview>('/recognitions/preview', body)),
  /** recognitions:create. Sends (push + in-app) to the recipients; no edits afterwards. 201. */
  send: (body: RecognitionInput) => one(api.post<RecognitionDetail>('/recognitions', body)),
  /** recognitions:view (+OWN). With the recipients and who read it. */
  get: (id: string) => one(api.get<RecognitionDetail>(`/recognitions/${id}`)),
};
