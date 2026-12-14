import { api, http } from './client';
import type { Farmer, ProfileStatus } from './profiles.api';

/**
 * Farmer Management (Admin Panel §6.1–6.2, build step 13): farmer record, unassigned queue,
 * reassignment with history, activity history, private notes, my videos, documents.
 * RBAC modules: `farmers` (list / view / create / edit / delete / export) and `farmer_notes` (view / create / edit).
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type FarmerLanguage = 'en' | 'hi' | 'mr';
export type Person = { id: string; name: string };

/** GET /farmers/:id — the list item plus the record fields of step 13. */
export interface FarmerDetail extends Farmer {
  photoKey: string | null;
  whatsappConfirmed: boolean | null;
  whatsappConfirmedAt: string | null;
  address: string | null;
  farmAddress: string | null;
  /** Set by the Farmer App at registration; read-only here. */
  consentAt: string | null;
  language: FarmerLanguage | null;
  /** Registered within the `farmer.newBadgeDays` setting (default 7). Also on list items. */
  isNew: boolean;
  lastLoginAt: string | null;
}

/** Extra fields accepted by POST /farmers and PUT /farmers/:id. */
export interface FarmerRecordInput {
  photoKey?: string | null;
  whatsappConfirmed?: boolean | null;
  address?: string | null;
  farmAddress?: string | null;
  language?: FarmerLanguage | null;
}

export type UnassignedReason =
  'NO_OFFICER' | 'OFFICER_INACTIVE' | 'OFFICER_OUT_OF_AREA' | 'NO_DISTRIBUTOR' | 'DISTRIBUTOR_INACTIVE' | 'DISTRIBUTOR_OUT_OF_AREA';

export interface UnassignedFarmer {
  id: string;
  code: string;
  name: string;
  mobile: string;
  villageId: string;
  villagePath: string;
  source: 'MANUAL' | 'APP';
  status: ProfileStatus;
  isNew: boolean;
  createdAt: string;
  officer: { id: string; code: string; name: string; status: ProfileStatus } | null;
  distributor: { id: string; code: string; businessName: string; accountStatus: string } | null;
  reasons: UnassignedReason[];
}

export interface AssignmentOptions {
  village: { id: string; name: string; path: string };
  /** ACTIVE officers whose Districts include the village (officers with no Districts are included, marked anyDistrict). */
  officers: { id: string; code: string; name: string; districts: string[]; anyDistrict: boolean }[];
  /** ACTIVE distributors at a tier that can add farmers, whose areas cover the village. */
  distributors: { id: string; code: string; businessName: string; tier: { code: string; name: string } }[];
}

export interface ReassignInput {
  officerId?: string;
  distributorId?: string;
  /** 5–500 characters. */
  reason: string;
  expectedUpdatedAt?: string;
}
export interface BulkAssignInput {
  /** 1–100 distinct ids. */
  farmerIds: string[];
  officerId?: string;
  distributorId?: string;
  reason: string;
}
export interface BulkAssignResult {
  batchId: string;
  updated: number;
  /** Farmers that already had the chosen officer / distributor. */
  skipped: number;
}

export type AssignmentKind = 'OFFICER' | 'DISTRIBUTOR';
/** FARMER_APP: the farmer changed their own Officer / Distributor in the Farmer App (changedBy is then the farmer's login). */
export type AssignmentSource = 'CREATE' | 'EDIT' | 'REASSIGN' | 'BULK_ASSIGN' | 'OFFICER_DEACTIVATION' | 'RESTORE' | 'OTHER' | 'FARMER_APP';
export interface AssignmentChange {
  id: string;
  kind: AssignmentKind;
  from: { id: string; code: string; name: string } | null;
  to: { id: string; code: string; name: string } | null;
  reason: string | null;
  source: AssignmentSource;
  batchId: string | null;
  changedBy: Person | null;
  createdAt: string;
}

export type ActivityType =
  | 'REGISTERED'
  | 'PROFILE_UPDATED'
  | 'STATUS_CHANGED'
  | 'USER_LINKED'
  | 'DELETED'
  | 'RESTORED'
  | 'OFFICER_CHANGED'
  | 'DISTRIBUTOR_CHANGED'
  | 'DOCUMENT_ADDED'
  | 'VIDEO_ADDED'
  | 'VIDEO_UPDATED'
  | 'VIDEO_REMOVED'
  | 'FIRST_LOGIN'
  | 'CONTENT_OPENED'
  | 'CONTENT_COMPLETED'
  | 'PLANTATION_REGISTERED'
  | 'PLANTATION_HARVESTED'
  | 'PLANTATION_CORRECTED'
  | 'ACTIVITY_COMPLETED'
  | 'ACTIVITY_MISSED'
  | 'LATE_REGISTRATION'
  | 'FOLLOW_UP_REMARK'
  | 'CROP_RESULT_SUBMITTED'
  | 'CROP_RESULT_DELETED'
  | 'DEALER_ENQUIRY_SUBMITTED'
  | 'DEALER_ENQUIRY_STATUS_CHANGED';
export interface ActivityEvent {
  /** Unique within the timeline (e.g. "audit:<id>", "assign:<id>"). */
  id: string;
  type: ActivityType;
  at: string;
  /** Plain-English sentence, e.g. "Officer changed from Ravi Patil to Sunil More". */
  title: string;
  actor: Person | null;
  data: Record<string, unknown>;
}
export interface EducationCounts {
  total: number;
  completed: number;
  inProgress: number;
  notStarted: number;
}
export interface JourneySummary {
  registeredAt: string;
  source: 'MANUAL' | 'APP';
  firstLoginAt: string | null;
  lastLoginAt: string | null;
  /** Needs plantations (later step): always null for now. */
  plantationDate: string | null;
  /** Needs schedules (step 14): always null for now. */
  schedule: { completed: number; missed: number; upcoming: number; compliancePercent: number | null } | null;
  /** null when the farmer has no app login. */
  education: { videos: EducationCounts; articles: EducationCounts } | null;
}
export interface FarmerActivity {
  summary: JourneySummary;
  /** Newest first. */
  events: ActivityEvent[];
  /**
   * Opaque paging cursor ("<ISO at>|<event id>", following the at desc, id desc order): pass it back
   * unchanged as `before` to load older events. Do not parse it as a date. null when there are none.
   */
  nextBefore: string | null;
}

export interface PrivateNote {
  id: string;
  body: string;
  createdBy: Person | null;
  createdAt: string;
  updatedBy: Person | null;
  updatedAt: string;
  edited: boolean;
  /** The caller may edit it (farmer_notes:edit with ALL scope, or OWN scope and the author). */
  canEdit: boolean;
}
export interface PrivateNoteVersion {
  id: string;
  /** The text before this edit. */
  body: string;
  editedBy: Person | null;
  editedAt: string;
}

export interface FarmerVideo {
  id: string;
  url: string;
  videoId: string;
  title: string;
  thumbnailUrl: string;
  addedBy: Person | null;
  createdAt: string;
  updatedAt: string;
}
export interface VideoPreview {
  videoId: string;
  /** Canonical https://www.youtube.com/watch?v=<id>. */
  url: string;
  /** null when the title could not be fetched; the admin then types one. */
  title: string | null;
  thumbnailUrl: string;
}

export type DocumentType = 'SOIL_REPORT' | 'PRODUCT_BILL' | 'FARM_PHOTO';
export interface FarmerDocument {
  id: string;
  type: DocumentType;
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** IST date of the upload, YYYY-MM-DD (photos are grouped by it). */
  uploadDate: string;
  reportDate: string | null;
  labName: string | null;
  purchaseDate: string | null;
  note: string | null;
  uploadedBy: Person | null;
  uploadedByFarmer: boolean;
  /** The farmer removed it from the app; the admin still sees it. */
  hiddenByFarmerAt: string | null;
  createdAt: string;
}
export interface DocumentInput {
  type: DocumentType;
  /** Upload purpose = type. SOIL_REPORT ≤ 5, others ≤ 10. */
  fileKeys: string[];
  reportDate?: string | null;
  labName?: string | null;
  purchaseDate?: string | null;
  note?: string | null;
}

export const farmerManagementApi = {
  get: (id: string) => one(api.get<FarmerDetail>(`/farmers/${id}`)),
  unassigned: (query: Query, signal?: AbortSignal) => api.get<UnassignedFarmer[]>('/farmers/unassigned', { params: query, signal }),
  /**
   * The CSV text of GET /farmers/export. No responseType override: axios then still parses JSON error
   * bodies (so TOKEN_EXPIRED refresh-and-retry and server messages work), while the CSV body, not being
   * JSON, comes back as the raw string.
   */
  exportCsv: (query: Query): Promise<string> =>
    http
      .get<unknown>('/farmers/export', { params: { ...query, format: 'csv' }, headers: { Accept: 'text/csv, application/json' } })
      .then((r) => (typeof r.data === 'string' ? r.data : r.data == null ? '' : JSON.stringify(r.data))),
  assignmentOptions: (id: string) => one(api.get<AssignmentOptions>(`/farmers/${id}/assignment-options`)),
  reassign: (id: string, body: ReassignInput) => one(api.post<FarmerDetail>(`/farmers/${id}/reassign`, body)),
  bulkAssign: (body: BulkAssignInput) => one(api.post<BulkAssignResult>('/farmers/assign-bulk', body)),
  assignments: (id: string) => one(api.get<AssignmentChange[]>(`/farmers/${id}/assignments`)),
  /** `before`: the opaque `nextBefore` cursor of the previous page (a plain ISO datetime is also accepted). */
  activity: (id: string, query: { before?: string; limit?: number } = {}) =>
    one(api.get<FarmerActivity>(`/farmers/${id}/activity`, { params: query })),

  notes: (id: string) => one(api.get<PrivateNote[]>(`/farmers/${id}/private-notes`)),
  addNote: (id: string, body: string) => one(api.post<PrivateNote>(`/farmers/${id}/private-notes`, { body })),
  editNote: (id: string, noteId: string, body: { body: string; expectedUpdatedAt?: string }) =>
    one(api.put<PrivateNote>(`/farmers/${id}/private-notes/${noteId}`, body)),
  noteVersions: (id: string, noteId: string) => one(api.get<PrivateNoteVersion[]>(`/farmers/${id}/private-notes/${noteId}/versions`)),

  videos: (id: string) => one(api.get<FarmerVideo[]>(`/farmers/${id}/videos`)),
  previewVideo: (url: string) => one(api.post<VideoPreview>('/farmers/videos/preview', { url })),
  addVideo: (id: string, body: { url: string; title?: string }) => one(api.post<FarmerVideo>(`/farmers/${id}/videos`, body)),
  editVideo: (id: string, videoId: string, body: { url?: string; title?: string }) =>
    one(api.put<FarmerVideo>(`/farmers/${id}/videos/${videoId}`, body)),
  removeVideo: (id: string, videoId: string) => api.delete<null>(`/farmers/${id}/videos/${videoId}`),

  documents: (id: string, type?: DocumentType) => one(api.get<FarmerDocument[]>(`/farmers/${id}/documents`, { params: { type } })),
  addDocuments: (id: string, body: DocumentInput) => one(api.post<FarmerDocument[]>(`/farmers/${id}/documents`, body)),
};
