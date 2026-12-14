import { http, api } from './client';
import type { FarmerRef } from './schedules.api';
import {
  exportFileName,
  type ExportFormat,
  type LivePhoto,
  type NamedRef,
  type Person,
  type TaskDistributorRef,
  type TaskOfficerRef,
  type VillageRef,
} from './tasks.api';

/**
 * Visits (build step 18b): Distributor farm visits, farmer visit requests (Farmer App Module 17) and Distributor visit
 * requests to seniors — Admin Panel §6.6, §8.8, DA24 (view-only for admins) — and Officer visits, admin-assigned visits
 * and Farmer Enquiries — §9.6–9.7, A11–A12.
 * RBAC modules (actions):
 *  - `farm_visits`     list / view / export (DA24 + the Farmer Visit Requests menu; view-only: no create / edit).
 *                      OWN scope = the Distributor (of the visit / request; requester or recipient) was created by the caller.
 *  - `officer_visits`  "Officer Visits & Enquiries": list / view / create (= Assign Visit) / edit (= Add Admin Remarks,
 *                      Cancel Assigned Visit, Close Enquiry) / export. OWN scope = the Officer was created by the caller.
 * Dates: `…At` are ISO date-times (UTC); `visitDate` / `dueDate` / `preferredDate` / `plannedVisitDate` / `from` / `to`
 * are IST dates `YYYY-MM-DD` (from ≤ to, else 422 body.to "End date cannot be earlier than start date.").
 * Visits are free of cost: there is no fee / charge / payment field anywhere.
 * Critical farmers, weekly reports and recognition are in officerOps.api.ts.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type { FarmerRef };

/** Where a visit was recorded compared with the farmer's saved farm pin (Settings → Visits → Location Mismatch distance). */
export type LocationFlag = 'OK' | 'LOCATION_MISMATCH' | 'NOT_APPLICABLE';

/** Farmer priority (Critical Farmer Management, A13); NORMAL = no priority. */
export type FarmerPriority = 'NORMAL' | 'HIGH' | 'CRITICAL';

/** A live-camera visit photo with its distance from the farmer's saved farm pin (null when the farmer has no pin). */
export interface VisitPhoto extends LivePhoto {
  distanceFromFarmM: number | null;
}

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** Where the visit was recorded (= its first photo). */
export interface VisitLocation extends GeoPoint {
  accuracyM: number;
  /** Officer visits: the address the app derived (C13), when sent; Distributor visits: always null. */
  address: string | null;
}

// ── Distributor farm visits (DA24 tab 1) ────────────────────────────────────

/** One row of GET /farm-visits (a Distributor's verified farm visit, D11.3). Immutable. */
export interface FarmVisit {
  id: string;
  /** Server time of the save (no back-dating). */
  visitedAt: string;
  distributor: TaskDistributorRef;
  farmer: FarmerRef;
  /** Distributor visit purpose (master `visit_purpose_distributor`). */
  purpose: NamedRef;
  photoCount: number;
  /** First photo (open it with ImageThumb / filesApi). */
  thumbnailKey: string | null;
  /** Distance of the visit location (first photo) from the farm pin; null = no pin. */
  distanceFromFarmM: number | null;
  locationFlag: LocationFlag;
  /** The farmer visit request this visit completed, if any. */
  farmerRequestId: string | null;
  /** The Distributor task copy it was recorded for (D11.3 taskId), if any. */
  taskId: string | null;
  /** The task copy whose completion report links this visit (D10.3 farmVisitId), if any. */
  linkedTaskId: string | null;
}

export interface FarmVisitDetail extends FarmVisit {
  /** ≤ 500. */
  remarks: string | null;
  /** 1–3 live-camera photos (FARM_VISIT_PHOTO). */
  photos: VisitPhoto[];
  location: VisitLocation;
  /** The farmer's saved farm pin used for the distance (null = Not Applicable). */
  farmLocation: GeoPoint | null;
  /** The Location Mismatch distance in force when the visit was saved (metres). */
  mismatchThresholdM: number;
  /** The task copy (recorded for, or linked by its report): open it at /field/distributor-tasks?open=<batchId>&distributor=<distributorId>. */
  task: { id: string; batchId: string; title: string } | null;
  farmerRequest: { id: string; visitDate: string; status: FarmerVisitStatus } | null;
}

export interface FarmVisitCounts {
  /** Distributor farm visits saved today (IST). */
  visitsToday: number;
  mismatchesToday: number;
  mismatchesLast7Days: number;
  /** Farmer visit requests now SCHEDULED / NOT_COMPLETED. */
  scheduledRequests: number;
  notCompletedRequests: number;
  /** Distributor visit requests now PENDING. */
  pendingDistributorRequests: number;
}

export interface FarmVisitOptions {
  /** Distributor visit purposes (all values; inactive ones flagged, they still appear on old visits). */
  purposes: (NamedRef & { isActive: boolean })[];
  /** Visit request purposes (master `visit_request_purpose`). */
  requestPurposes: (NamedRef & { isActive: boolean })[];
  /** Active Distributor roles (tiers). */
  tiers: NamedRef[];
}

// ── Farmer visit requests (Farmer App Module 17; DA24 tab 2; §6.6) ──────────

/**
 * SCHEDULED → VISIT_DONE (the first of farmer / Distributor marks Done, on or after the visit date); NOT_COMPLETED =
 * neither marked Done within Settings → visits.notCompletedGraceDays after the visit date (can still be marked Done →
 * VISIT_DONE); CANCELLED = the farmer cancelled before the visit date, or the farmer's Distributor changed (Open Point C5:
 * the scheduled visit is cancelled, the farmer schedules again).
 */
export type FarmerVisitStatus = 'SCHEDULED' | 'VISIT_DONE' | 'NOT_COMPLETED' | 'CANCELLED';
/** FARMER = cancelled in the Farmer App; SYSTEM = cancelled because the farmer's Distributor changed. */
export type VisitCancelledBy = 'FARMER' | 'SYSTEM';

export interface FarmerVisitRequest {
  id: string;
  farmer: FarmerRef;
  /** The Distributor the visit was scheduled with (the farmer's Distributor at that time). */
  distributor: TaskDistributorRef;
  visitDate: string;
  /** e.g. "Saturday". */
  visitDay: string;
  /** ≤ 200. */
  note: string | null;
  status: FarmerVisitStatus;
  /** When the farmer scheduled it. */
  scheduledOn: string;
  farmerDoneAt: string | null;
  distributorDoneAt: string | null;
  notCompletedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: VisitCancelledBy | null;
  /** e.g. "Distributor changed". */
  cancelReason: string | null;
}

export interface FarmerVisitRequestDetail extends FarmerVisitRequest {
  /** The farmer's Visit Done (F11.5): optional remark ≤ 200 and ≤ 3 photos (VISIT_DONE_PHOTO, camera or gallery). */
  farmerDone: { at: string; remark: string | null; photoKeys: string[] } | null;
  /** The Distributor's Visit Done = the farm visit recorded for this request (D11.3 farmerRequestId). */
  distributorDone: {
    at: string;
    visitId: string;
    purpose: NamedRef;
    remarks: string | null;
    photos: VisitPhoto[];
    locationFlag: LocationFlag;
    distanceFromFarmM: number | null;
  } | null;
}

// ── Distributor visit requests to seniors (Distributor App Module 14; DA24 tab 3) ──

/** PENDING → ACCEPTED (planned date) → COMPLETED; or REJECTED (reason) / CANCELLED (requester, while PENDING). */
export type DistributorVisitRequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED';

export interface DistributorVisitRequest {
  id: string;
  requester: TaskDistributorRef;
  /** The requester's direct parent when the request was sent (keeps the original recipient after hierarchy changes). */
  recipient: TaskDistributorRef;
  /** Master `visit_request_purpose`. */
  purpose: NamedRef;
  preferredDate: string;
  village: VillageRef;
  status: DistributorVisitRequestStatus;
  plannedVisitDate: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DistributorVisitRequestDetail extends DistributorVisitRequest {
  /** 10–500. */
  description: string;
  rejectReason: string | null;
  completionRemarks: string | null;
  /** Status changes, oldest first (from the stored timestamps). */
  history: { status: DistributorVisitRequestStatus; at: string }[];
}

// ── Officer visits & assigned visits (A12) ──────────────────────────────────

export type OfficerVisitType = 'EXISTING_FARMER' | 'NEW_FARMER_ENQUIRY' | 'ADMIN_ASSIGNED';
/** ASSIGNED → COMPLETED (a visit recorded for it); NOT_COMPLETED = no visit within Settings → officer.assignedVisitGraceDays
 * after the due date (still completable); CANCELLED (admin, or automatically when the farmer moves to another Officer /
 * the Officer is deactivated). */
export type AssignedVisitStatus = 'ASSIGNED' | 'COMPLETED' | 'NOT_COMPLETED' | 'CANCELLED';
export type AssignedVisitTarget = 'FARMER' | 'ENQUIRY';
/** OPEN (created) → VISITED (a visit recorded on it) → CLOSED (Officer or admin, with remarks). */
export type EnquiryStatus = 'OPEN' | 'VISITED' | 'CLOSED';

/** A Farmer Enquiry (a person who is not a registered farmer; never linked to a Farmer App account). */
export interface EnquiryRef {
  id: string;
  personName: string;
  mobile: string;
  /** Free-text village (≤ 100), or null. */
  village: string | null;
  /** "Taluka, District". */
  areaPath: string;
  status: EnquiryStatus;
}

/** One row of GET /officer-visits. Visit proof is never editable; admins add Admin Remarks only. */
export interface OfficerVisit {
  id: string;
  visitedAt: string;
  officer: TaskOfficerRef;
  visitType: OfficerVisitType;
  /** Exactly one of farmer / enquiry is set. */
  farmer: FarmerRef | null;
  enquiry: EnquiryRef | null;
  assignedVisitId: string | null;
  /** Officer visit purpose (master `visit_purpose_officer`). */
  purpose: NamedRef;
  /** Recorded as a Critical Farmer follow-up (O21 → O19). */
  criticalFollowUp: boolean;
  locationFlag: LocationFlag;
  distanceFromFarmM: number | null;
  photoCount: number;
  thumbnailKey: string | null;
  hasAdminRemarks: boolean;
}

export interface OfficerVisitDetail extends OfficerVisit {
  /** 10–1000. */
  activitiesPerformed: string;
  /** 10–500. */
  visitOutcome: string;
  nextFollowUpDate: string | null;
  /** ≤ 500. */
  remarks: string | null;
  photos: VisitPhoto[];
  location: VisitLocation;
  farmLocation: GeoPoint | null;
  mismatchThresholdM: number;
  /** ≤ 500; the only admin-editable part (audited). */
  adminRemarks: string | null;
  adminRemarksBy: Person | null;
  adminRemarksAt: string | null;
  updatedAt: string;
}

export interface AssignedVisit {
  id: string;
  officer: TaskOfficerRef;
  targetType: AssignedVisitTarget;
  farmer: FarmerRef | null;
  enquiry: EnquiryRef | null;
  dueDate: string;
  /** 10–500. */
  instructions: string;
  status: AssignedVisitStatus;
  assignedBy: Person | null;
  assignedAt: string;
  completedAt: string | null;
  /** The visit that completed it. */
  completedVisitId: string | null;
  notCompletedAt: string | null;
  cancelledAt: string | null;
  /** Admin cancel: null; automatic: who / why. */
  cancelledBy: Person | null;
  /** ≤ 300; automatic cancels: "Farmer moved to another Officer" / "Officer deactivated". */
  cancelReason: string | null;
  updatedAt: string;
}

export interface AssignVisitInput {
  /** An ACTIVE officer (422 body.officerId). */
  officerId: string;
  /** Exactly one of farmerId / enquiryId: the officer's own live farmer, or the officer's enquiry that is not CLOSED. */
  farmerId?: string | null;
  enquiryId?: string | null;
  /** Today (IST) or later. */
  dueDate: string;
  /** 10–500. */
  instructions: string;
}

/** Choices for the Assign Visit form (GET /assigned-visits/targets?officerId&search): the officer's own farmers and open enquiries. */
export interface AssignTargets {
  /** ≤ 20 live farmers whose Officer is the selected officer. */
  farmers: (FarmerRef & { priority: FarmerPriority })[];
  /** ≤ 20 of the officer's enquiries that are OPEN / VISITED. */
  enquiries: EnquiryRef[];
}

export interface OfficerVisitCounts {
  visitsToday: number;
  /** Monday–today (IST). */
  visitsThisWeek: number;
  mismatchesThisWeek: number;
  /** Assigned visits now ASSIGNED / NOT_COMPLETED. */
  assignedOpen: number;
  assignedNotCompleted: number;
  openEnquiries: number;
}

export interface OfficerVisitOptions {
  /** Officer visit purposes (all values; inactive flagged). */
  purposes: (NamedRef & { isActive: boolean })[];
  /** Active Officer Positions. */
  designations: NamedRef[];
  /** Districts covered by at least one live officer ("District, Division, State"). */
  districts: { id: string; name: string; path: string }[];
}

/** Officers for filters (every status, live) or the Assign Visit form (`activeOnly=true`). */
export interface FieldOfficer {
  id: string;
  code: string;
  name: string;
  status: TaskOfficerRef['status'];
  designation: NamedRef | null;
  districts: NamedRef[];
  /** Has an app login (gets notifications). */
  hasLogin: boolean;
}

// ── Farmer Enquiries (A11) ──────────────────────────────────────────────────

export interface FarmerEnquiry {
  id: string;
  officer: TaskOfficerRef;
  /** 2–100. */
  personName: string;
  mobile: string;
  district: NamedRef;
  taluka: NamedRef;
  village: string | null;
  status: EnquiryStatus;
  createdAt: string;
  visitCount: number;
  lastVisitAt: string | null;
  /** Assigned visits now ASSIGNED / NOT_COMPLETED. */
  openAssignedVisits: number;
}

export interface FarmerEnquiryDetail extends FarmerEnquiry {
  addressLandmark: string | null;
  cropsOfInterest: string | null;
  /** 10–500. */
  enquiryDetails: string;
  /** 10–300, when CLOSED. */
  closingRemarks: string | null;
  closedAt: string | null;
  closedBy: { name: string; kind: 'ADMIN' | 'OFFICER' } | null;
  /** Newest first. */
  visits: OfficerVisit[];
  assignedVisits: AssignedVisit[];
  updatedAt: string;
}

export interface EnquiryCounts {
  open: number;
  visited: number;
  closed: number;
}

// ── Farmer record → Visits tab ──────────────────────────────────────────────

/** GET /farmers/:id/visits (farmers:view +OWN). A part is null when the caller lacks its list permission. */
export interface FarmerVisits {
  /** farm_visits:list — the farmer's visit requests, newest visit date first. */
  requests: FarmerVisitRequest[] | null;
  /** farm_visits:list — Distributor farm visits to the farmer, newest first. */
  distributorVisits: FarmVisit[] | null;
  /** officer_visits:list — Officer visits to the farmer, newest first. */
  officerVisits: OfficerVisit[] | null;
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

export const farmVisitsApi = {
  /** farm_visits:list. Purposes and roles for filters. */
  options: () => one(api.get<FarmVisitOptions>('/farm-visits/options')),
  counts: () => one(api.get<FarmVisitCounts>('/farm-visits/counts')),
  /**
   * farm_visits:list. Query: page, limit, search (farmer name / code / mobile, distributor name / code), distributorId,
   * tierId, locationId (the farmer's village is in it), farmerId, purposeId, locationFlag (OK | LOCATION_MISMATCH |
   * NOT_APPLICABLE), from / to (visited IST date), sortBy visitedAt | distance (default visitedAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<FarmVisit[]>('/farm-visits', { params: query, signal }),
  /** farm_visits:export — same filters (≤ 10 000 rows), `farm-visits-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/farm-visits/export', { ...query, format }, exportFileName('farm-visits', format)),
  /** farm_visits:view (+OWN). View Visit: photos with location, accuracy, time, distance. */
  get: (id: string) => one(api.get<FarmVisitDetail>(`/farm-visits/${id}`)),
};

export const farmerVisitRequestsApi = {
  /**
   * farm_visits:list. Query: page, limit, search (farmer name / code / mobile, distributor name / code), distributorId,
   * tierId, locationId (farmer's village is in it: District / Taluka / Village), farmerId, status (comma list of
   * FarmerVisitStatus), from / to (visit date), sortBy visitDate | scheduledOn (default scheduledOn: newest first), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<FarmerVisitRequest[]>('/farmer-visit-requests', { params: query, signal }),
  /** farm_visits:export — `farmer-visit-requests-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/farmer-visit-requests/export', { ...query, format }, exportFileName('farmer-visit-requests', format)),
  /** farm_visits:view (+OWN). Both Visit Done confirmations and their photos. */
  get: (id: string) => one(api.get<FarmerVisitRequestDetail>(`/farmer-visit-requests/${id}`)),
};

export const distributorVisitRequestsApi = {
  /**
   * farm_visits:list. Query: page, limit, search (requester / recipient name / code), distributorId (requester OR
   * recipient), requesterId, recipientId, purposeId, status (comma list), locationId (village in it), from / to
   * (preferred date), sortBy preferredDate | createdAt (default createdAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) =>
    api.get<DistributorVisitRequest[]>('/distributor-visit-requests', { params: query, signal }),
  /** farm_visits:export — `distributor-visit-requests-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/distributor-visit-requests/export', { ...query, format }, exportFileName('distributor-visit-requests', format)),
  /** farm_visits:view (+OWN: requester or recipient created by the caller). */
  get: (id: string) => one(api.get<DistributorVisitRequestDetail>(`/distributor-visit-requests/${id}`)),
};

export const officerVisitsApi = {
  /** officer_visits:list. Purposes, positions and districts for filters. */
  options: () => one(api.get<OfficerVisitOptions>('/officer-visits/options')),
  /** officer_visits:list. Live officers (scope applied). Query: search, designationId, districtId, activeOnly (bool). Plain array ≤ 500. */
  officers: (query: Query = {}) => one(api.get<FieldOfficer[]>('/officer-visits/officers', { params: query })),
  counts: () => one(api.get<OfficerVisitCounts>('/officer-visits/counts')),
  /**
   * officer_visits:list. Query: page, limit, search (farmer / enquiry name or mobile, officer name / code), officerId,
   * designationId, visitType, purposeId, locationFlag, criticalFollowUp (bool), farmerId, enquiryId, from / to (visited
   * IST date), sortBy visitedAt | distance (default visitedAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<OfficerVisit[]>('/officer-visits', { params: query, signal }),
  /** officer_visits:export — `officer-visits-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/officer-visits/export', { ...query, format }, exportFileName('officer-visits', format)),
  /** officer_visits:view (+OWN). Photos, coordinates, accuracy, address, distance from the farm, Admin Remarks. */
  get: (id: string) => one(api.get<OfficerVisitDetail>(`/officer-visits/${id}`)),
  /**
   * officer_visits:edit (+OWN). Sets / replaces the Admin Remarks (≤ 500; '' clears them); audited old → new. Stale
   * expectedUpdatedAt → 409 "This visit was changed by someone else. Reload it and try again.". Proof never changes.
   */
  saveRemarks: (id: string, body: { adminRemarks: string; expectedUpdatedAt?: string }) =>
    one(api.post<OfficerVisitDetail>(`/officer-visits/${id}/remarks`, body)),
};

export const assignedVisitsApi = {
  /**
   * officer_visits:list. Query: page, limit, search (farmer / enquiry name or mobile, officer name / code), officerId,
   * status (comma list of AssignedVisitStatus), targetType, from / to (due date), sortBy dueDate | assignedAt (default
   * assignedAt: newest first), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AssignedVisit[]>('/assigned-visits', { params: query, signal }),
  /** officer_visits:export — `assigned-visits-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/assigned-visits/export', { ...query, format }, exportFileName('assigned-visits', format)),
  /** officer_visits:create. The selected officer's own farmers and open enquiries. Query: officerId (required), search. */
  targets: (query: Query) => one(api.get<AssignTargets>('/assigned-visits/targets', { params: query })),
  /** officer_visits:create (+OWN on the officer). The Officer is notified. 201. */
  create: (body: AssignVisitInput) => one(api.post<AssignedVisit>('/assigned-visits', body)),
  /** officer_visits:view (+OWN). */
  get: (id: string) => one(api.get<AssignedVisit>(`/assigned-visits/${id}`)),
  /** officer_visits:edit (+OWN). ASSIGNED / NOT_COMPLETED only (409 otherwise); reason ≤ 300 optional. The Officer is notified. */
  cancel: (id: string, body: { reason?: string } = {}) => one(api.post<AssignedVisit>(`/assigned-visits/${id}/cancel`, body)),
};

export const farmerEnquiriesApi = {
  counts: () => one(api.get<EnquiryCounts>('/farmer-enquiries/counts')),
  /**
   * officer_visits:list. Query: page, limit, search (person name, mobile, village), officerId, status (comma list of
   * EnquiryStatus), districtId, talukaId, from / to (created IST date), sortBy createdAt | lastVisitAt (default
   * createdAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<FarmerEnquiry[]>('/farmer-enquiries', { params: query, signal }),
  /** officer_visits:export — `farmer-enquiries-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/farmer-enquiries/export', { ...query, format }, exportFileName('farmer-enquiries', format)),
  /** officer_visits:view (+OWN). The enquiry with its visits and assigned visits. */
  get: (id: string) => one(api.get<FarmerEnquiryDetail>(`/farmer-enquiries/${id}`)),
  /** officer_visits:edit (+OWN). Closing Remarks 10–300; already CLOSED → 409. Open assigned visits on it are cancelled. */
  close: (id: string, body: { closingRemarks: string; expectedUpdatedAt?: string }) =>
    one(api.post<FarmerEnquiryDetail>(`/farmer-enquiries/${id}/close`, body)),
};

export const farmerVisitsApi = {
  /** farmers:view (+OWN). The farmer record's Visits tab; parts the caller may not list are null. */
  get: (farmerId: string) => one(api.get<FarmerVisits>(`/farmers/${farmerId}/visits`)),
};
