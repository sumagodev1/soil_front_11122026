import { http, api } from './client';
import type { AccountStatus, ProfileStatus } from './profiles.api';

/**
 * Field work (Admin Panel §8.7 DA22–DA23, §9.5 A08–A10; build step 18a): Distributor tasks (one admin task → one copy
 * per Distributor, completion reports, review), Officer tasks (admin-assigned and officer-created), Officer task
 * report review and the automatic Officer Daily Work Report.
 * RBAC modules (actions):
 *  - `distributor_tasks`     list / view / create / edit (edit, cancel, send reminder) / approve (= Review: Mark Reviewed) / export.
 *  - `officer_tasks`         list / view / create / edit (edit, cancel, send reminder) / export.
 *  - `officer_task_reports`  list / view (incl. Download Evidence) / approve (= Review: Mark Reviewed) / export.
 *  - `officer_daily_reports` list / export.
 * OWN scope: distributor tasks — the admin task was created by the caller; officer tasks, reports and daily reports —
 * the Officer profile was created by the caller.
 * Dates: `…At` are ISO date-times (UTC); `from` / `to` query values are IST dates `YYYY-MM-DD` (from ≤ to, else 422 body.to).
 * Officer–Distributor mapping (A07) is in officerMapping.api.ts.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };
export type NamedRef = { id: string; name: string };
export type ExportFormat = 'csv' | 'xlsx';

/** Live-camera photo with where / when it was taken (Distributor task report, Officer completion photos). */
export interface LivePhoto {
  fileKey: string;
  latitude: number;
  longitude: number;
  accuracyM: number;
  capturedAt: string;
}

/** A stored file listed on a task (open it with filesApi.url / filesApi.open). */
export interface TaskFile {
  fileKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

/** Village with its path "Village, Taluka, District". */
export interface VillageRef {
  id: string;
  name: string;
  path: string;
}

/** Live distributor reference (current values). */
export interface TaskDistributorRef {
  id: string;
  /** DST-000001 */
  code: string;
  businessName: string;
  ownerName: string;
  tier: NamedRef | null;
  mobile: string;
  accountStatus: AccountStatus;
}

/** Live officer reference (current values; deactivated officers keep their history). */
export interface TaskOfficerRef {
  id: string;
  /** OFF-000001 */
  code: string;
  name: string;
  designation: NamedRef | null;
  status: ProfileStatus;
}

export type ReviewStatus = 'NOT_REVIEWED' | 'REVIEWED';

/** The admin's review of a submitted report (never changes the report or the task status). */
export interface TaskReview {
  status: ReviewStatus;
  /** ≤ 500, optional. */
  remarks: string | null;
  by: Person | null;
  at: string | null;
}

// ── Distributor tasks (DA22 / DA23) ─────────────────────────────────────────

/** Copy status. OVERDUE = due time passed without a report (server time); a report after that → COMPLETED_LATE. */
export type DistributorTaskStatus = 'PENDING' | 'OVERDUE' | 'COMPLETED' | 'COMPLETED_LATE' | 'CANCELLED';
/** Admin task state, derived from its copies: OPEN = at least one PENDING / OVERDUE copy; CLOSED = none open and
 * at least one completed; CANCELLED = every copy cancelled. */
export type DistributorTaskState = 'OPEN' | 'CLOSED' | 'CANCELLED';

/**
 * Who gets a copy (Active distributors only: account ACTIVE, not deleted). SELECTED: named distributors (1–2000).
 * FILTERED: by Role (tierIds) AND Division / Block / Village (locationIds: an assigned area overlaps the location);
 * at least one list non-empty. Resolved once at creation (snapshot); at most 2000 copies (422 body.audience).
 */
export type DistributorTaskAudience =
  { mode: 'SELECTED'; distributorIds: string[] } | { mode: 'FILTERED'; tierIds: string[]; locationIds: string[] };

export interface DistributorTaskCopyCounts {
  total: number;
  pending: number;
  overdue: number;
  completed: number;
  completedLate: number;
  cancelled: number;
  /** Completed copies whose report is NOT_REVIEWED. */
  toReview: number;
}

/** One row of GET /distributor-tasks (one admin task with its copy counts). */
export interface AdminDistributorTask {
  id: string;
  title: string;
  /** Distributor Task Type master value (Farmer Visit / Village Visit / Product Follow-up / Other …). */
  taskType: NamedRef;
  village: VillageRef | null;
  dueAt: string;
  photoRequired: boolean;
  state: DistributorTaskState;
  counts: DistributorTaskCopyCounts;
  createdBy: Person | null;
  createdAt: string;
  updatedAt: string;
  lastRemindedAt: string | null;
}

export interface AdminDistributorTaskDetail extends AdminDistributorTask {
  /** ≤ 1000. */
  instructions: string;
  /** The audience as chosen at creation. */
  audience: DistributorTaskAudience;
  /** e.g. "Selected: 12 distributors" or "Roles: Sr. FSC · Areas: Pune Division". */
  audienceLabel: string;
  updatedBy: Person | null;
}

/** One row of GET /distributor-tasks/:id/assignees (one Distributor's copy; DA23). */
export interface DistributorTaskAssignee {
  /** The copy id (= TASK_DETAILS taskId in the Distributor App). */
  taskId: string;
  distributor: TaskDistributorRef;
  status: DistributorTaskStatus;
  /** The copy's due time (an edit changes open copies only). */
  dueAt: string;
  completedAt: string | null;
  /** null until a report is submitted. */
  reviewStatus: ReviewStatus | null;
  reviewedAt: string | null;
  hasPhoto: boolean;
  /** First 120 characters of the completion remarks, or null. */
  remarksPreview: string | null;
  cancelledAt: string | null;
  cancelReason: string | null;
}

/** The Distributor's completion report (D10.3; immutable once submitted). */
export interface DistributorTaskReport {
  /** 10–500. */
  completionRemarks: string;
  /** Live-camera photo (mandatory when the task requires one). */
  photo: LivePhoto | null;
  /** The Distributor's own farm visit linked to the report (farm visits arrive in step 18b; null until then). */
  farmVisitId: string | null;
  submittedAt: string;
  /** Submitted after the due time (status COMPLETED_LATE). */
  isLate: boolean;
}

export interface DistributorTaskAssigneeDetail extends DistributorTaskAssignee {
  /** The copy's own values (snapshot; open copies follow admin edits). */
  title: string;
  taskType: NamedRef;
  instructions: string;
  village: VillageRef | null;
  photoRequired: boolean;
  report: DistributorTaskReport | null;
  review: TaskReview | null;
  /** The admin task (batch) id. */
  parentTaskId: string;
}

export interface DistributorTaskCounts {
  /** Admin tasks with at least one open copy. */
  openTasks: number;
  overdueCopies: number;
  /** Submitted reports not yet reviewed. */
  reportsToReview: number;
}

export interface DistributorTaskOptions {
  /** Active Distributor Task Type values. */
  taskTypes: NamedRef[];
  /** Active roles (tiers) for the audience filter. */
  tiers: NamedRef[];
}

export interface DistributorTaskAudiencePreview {
  /** Active distributors in the audience (copies that would be created). */
  matched: number;
  /** Of those, with an app login (they get the notification). */
  reachable: number;
  withoutLogin: number;
  /** The copy limit (2000). */
  max: number;
}

export interface DistributorTaskInput {
  /** 5–120. */
  title: string;
  taskTypeId: string;
  /** 1–1000. */
  instructions: string;
  /** An active VILLAGE, or null. */
  villageId: string | null;
  /** Later than now (server time); on edit checked only when changed. */
  dueAt: string;
  photoRequired: boolean;
}

export interface DistributorTaskCreateResult {
  taskId: string;
  /** Copies created (one per distributor). */
  created: number;
  /** Distributors notified (with an app login). */
  notified: number;
}

export interface TaskActionResult {
  /** Copies changed (edit / cancel) or reminded. */
  affected: number;
}

// ── Officer tasks (A08) ─────────────────────────────────────────────────────

/**
 * PENDING → IN_PROGRESS (officer starts) → COMPLETED (report) ; OVERDUE = end time passed while open (server time; a
 * started task past its end is OVERDUE too, `isLate` true) → COMPLETED_LATE on completion ; CANCELLED (admin tasks only).
 */
export type OfficerTaskStatus = 'PENDING' | 'IN_PROGRESS' | 'OVERDUE' | 'COMPLETED' | 'COMPLETED_LATE' | 'CANCELLED';
export type OfficerTaskSource = 'ADMIN_ASSIGNED' | 'OFFICER_CREATED';
/** Who acted on a task. */
export type TaskActorKind = 'ADMIN' | 'OFFICER' | 'SYSTEM';

/**
 * Officers who get a copy (ACTIVE, not deleted). SELECTED: named officers (1–500). FILTERED: by Position
 * (designationIds) AND District (districtIds: the officer covers one of them); at least one list non-empty; ≤ 500.
 */
export type OfficerTaskAudience =
  { mode: 'SELECTED'; officerIds: string[] } | { mode: 'FILTERED'; designationIds: string[]; districtIds: string[] };

/** One row of GET /officer-tasks. */
export interface AdminOfficerTask {
  id: string;
  /** Copies created together by one admin "Create Task" share it; null for officer-created tasks. */
  batchId: string | null;
  officer: TaskOfficerRef;
  source: OfficerTaskSource;
  title: string;
  priority: NamedRef;
  category: NamedRef;
  startAt: string;
  endAt: string;
  status: OfficerTaskStatus;
  /** The end time passed while the task was open (stays true after completion = Completed Late). */
  isLate: boolean;
  startedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  /** null until completed. */
  reviewStatus: ReviewStatus | null;
  attachmentCount: number;
  createdBy: { id: string; name: string; kind: Exclude<TaskActorKind, 'SYSTEM'> } | null;
  createdAt: string;
  updatedAt: string;
}

export interface OfficerTaskEvent {
  id: string;
  /** CREATED, EDITED, STARTED, COMPLETED, OVERDUE, CANCELLED, REMINDED, REASSIGNED, REVIEWED */
  event: string;
  /** Status after the event. */
  status: OfficerTaskStatus;
  by: { name: string; kind: TaskActorKind } | null;
  note: string | null;
  at: string;
}

/** The officer's completion report (O2.6; immutable once submitted) and its review. */
export interface OfficerTaskCompletion {
  /** 10–500. */
  completionRemarks: string;
  /** ≤ 3 live-camera photos (TASK_REPORT_PHOTO). */
  photos: LivePhoto[];
  /** ≤ 3 documents (TASK_COMPLETION_DOC). */
  documents: TaskFile[];
  location: { latitude: number; longitude: number; address: string | null } | null;
  completedAt: string;
  isLate: boolean;
  review: TaskReview;
}

export interface AdminOfficerTaskDetail extends AdminOfficerTask {
  /** ≤ 1000. */
  description: string;
  /** ≤ 5 (TASK_ATTACHMENT). */
  attachments: TaskFile[];
  /** Oldest first. */
  history: OfficerTaskEvent[];
  completion: OfficerTaskCompletion | null;
  cancelReason: string | null;
  lastRemindedAt: string | null;
  /** Copies in the same batch (1 for a single assignment or an officer-created task). */
  batchSize: number;
}

export interface OfficerTaskCounts {
  pending: number;
  inProgress: number;
  overdue: number;
  /** Completed today (IST), on time. */
  completedToday: number;
  /** Completed today (IST), late. */
  completedLateToday: number;
  /** Completed tasks whose report is NOT_REVIEWED. */
  notReviewed: number;
}

export interface OfficerTaskOptions {
  /** Active Task Priority values (Low / Medium / High …). */
  priorities: NamedRef[];
  /** Active Task Category values. */
  categories: NamedRef[];
  /** Active Officer Positions (designations). */
  designations: NamedRef[];
  /** Districts covered by at least one ACTIVE officer, with their path "District, Division, State". */
  districts: { id: string; name: string; path: string }[];
}

/** An ACTIVE officer who can be assigned a task. */
export interface OfficerCandidate {
  id: string;
  code: string;
  name: string;
  mobile: string;
  designation: NamedRef | null;
  districts: NamedRef[];
  /** PENDING + IN_PROGRESS + OVERDUE tasks now. */
  openTasks: number;
}

export interface OfficerTaskAudiencePreview {
  matched: number;
  reachable: number;
  withoutLogin: number;
  /** The copy limit (500). */
  max: number;
}

export interface OfficerTaskInput {
  /** 5–120. */
  title: string;
  /** 1–1000. */
  description: string;
  startAt: string;
  /** Later than startAt; not in the past (on edit checked only when changed). */
  endAt: string;
  priorityId: string;
  categoryId: string;
  /** ≤ 5 TASK_ATTACHMENT keys (PDF, JPG, PNG, DOC, DOCX, XLS, XLSX; size per Settings → Uploads). Edit: the full list. */
  attachmentFileKeys: string[];
}

export interface OfficerTaskCreateResult {
  batchId: string;
  created: number;
  notified: number;
  taskIds: string[];
}

// ── Officer task reports (A09) ──────────────────────────────────────────────

/** One row of GET /officer-task-reports (a completed task with its report). */
export interface OfficerTaskReport {
  /** The task id (open it with officerTaskReportsApi.get). */
  taskId: string;
  title: string;
  officer: TaskOfficerRef;
  source: OfficerTaskSource;
  priority: NamedRef;
  category: NamedRef;
  endAt: string;
  completedAt: string;
  status: Extract<OfficerTaskStatus, 'COMPLETED' | 'COMPLETED_LATE'>;
  isLate: boolean;
  reviewStatus: ReviewStatus;
  reviewedAt: string | null;
  photoCount: number;
  documentCount: number;
}

/** Download Evidence: short-lived links to every file of the report (photos and documents; task attachments excluded). */
export interface TaskEvidenceFile {
  fileKey: string;
  fileName: string;
  kind: 'PHOTO' | 'DOCUMENT';
  mimeType: string;
  sizeBytes: number;
  /** Short-lived download link (a few minutes). */
  url: string;
  /** Photos only. */
  latitude: number | null;
  longitude: number | null;
  capturedAt: string | null;
}

// ── Daily Work Reports (A10) ────────────────────────────────────────────────

export interface DailyWorkCounts {
  completed: number;
  completedLate: number;
  inProgress: number;
  pending: number;
  overdue: number;
}

/** Status of a task line on a report date (as of the end of that IST day, or now for today). Never CANCELLED. */
export type DailyWorkStatus = Exclude<OfficerTaskStatus, 'CANCELLED'>;

export interface DailyWorkLine {
  taskId: string;
  title: string;
  source: OfficerTaskSource;
  priority: NamedRef;
  category: NamedRef;
  startAt: string;
  endAt: string;
  status: DailyWorkStatus;
  /** Only when completed on or before the report date. */
  completedAt: string | null;
  completionRemarks: string | null;
  /** Only for completed lines. */
  reviewStatus: ReviewStatus | null;
}

/** One Officer's report for one date (only dates with at least one task line are returned). */
export interface DailyWorkReport {
  /** IST date YYYY-MM-DD. */
  date: string;
  officer: TaskOfficerRef;
  counts: DailyWorkCounts;
  /** Ordered by status group (Overdue, In Progress, Pending, Completed Late, Completed), then start time. */
  tasks: DailyWorkLine[];
}

/** Officers for the A10 dropdown: live officers of every status (deactivated ones keep their history). */
export interface DailyWorkOfficer {
  id: string;
  code: string;
  name: string;
  status: ProfileStatus;
  designation: NamedRef | null;
}

// ── Downloads ───────────────────────────────────────────────────────────────

/** The export file name the server sends (`<base>-YYYYMMDD.ext`, IST date), when Content-Disposition cannot be read. */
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

// ── API ─────────────────────────────────────────────────────────────────────

export const distributorTasksApi = {
  /** distributor_tasks:list. Task types and roles for the form and filters. */
  options: () => one(api.get<DistributorTaskOptions>('/distributor-tasks/options')),
  /**
   * distributor_tasks:list. Query: page, limit, search (title), taskTypeId, state (OPEN | CLOSED | CANCELLED),
   * hasOverdue (bool), toReview (bool: at least one report NOT_REVIEWED), distributorId (has a copy), villageId,
   * from / to (due IST date), sortBy dueAt | createdAt (default createdAt: newest first), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AdminDistributorTask[]>('/distributor-tasks', { params: query, signal }),
  counts: () => one(api.get<DistributorTaskCounts>('/distributor-tasks/counts')),
  /** distributor_tasks:export — same filters (≤ 10 000 rows), `distributor-tasks-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/distributor-tasks/export', { ...query, format }, exportFileName('distributor-tasks', format)),
  /** distributor_tasks:create. Size of an audience before creating. */
  previewAudience: (audience: DistributorTaskAudience) =>
    one(api.post<DistributorTaskAudiencePreview>('/distributor-tasks/audience-preview', { audience })),
  /** distributor_tasks:create. One copy per Active distributor in the audience; each is notified. Never a farmer. */
  create: (body: DistributorTaskInput & { audience: DistributorTaskAudience }) =>
    one(api.post<DistributorTaskCreateResult>('/distributor-tasks', body)),
  /** distributor_tasks:view (+OWN). */
  get: (id: string) => one(api.get<AdminDistributorTaskDetail>(`/distributor-tasks/${id}`)),
  /**
   * distributor_tasks:edit (+OWN). Updates the task and its open copies (PENDING / OVERDUE; an OVERDUE copy whose new due
   * time is later than now goes back to PENDING); completed / cancelled copies keep their values. No open copy → 409.
   * Stale expectedUpdatedAt → 409. Distributors of the changed copies are notified.
   */
  update: (id: string, body: DistributorTaskInput & { expectedUpdatedAt?: string }) =>
    one(api.put<AdminDistributorTaskDetail>(`/distributor-tasks/${id}`, body)),
  /**
   * distributor_tasks:edit (+OWN). Cancels the open copies (all, or only `distributorIds`); reason optional ≤ 300.
   * No open copy among them → 409. Their distributors are notified.
   */
  cancel: (id: string, body: { distributorIds?: string[]; reason?: string } = {}) =>
    one(api.post<TaskActionResult>(`/distributor-tasks/${id}/cancel`, body)),
  /** distributor_tasks:edit (+OWN). Reminds distributors whose copy is PENDING / OVERDUE. No open copy → 409; again within 10 minutes → 409. */
  remind: (id: string) => one(api.post<TaskActionResult>(`/distributor-tasks/${id}/remind`)),
  /**
   * distributor_tasks:view (+OWN). DA23 rows. Query: page, limit, search (distributor name / code / mobile), status (comma
   * list of DistributorTaskStatus), reviewStatus (NOT_REVIEWED | REVIEWED), sortBy distributor | completedAt (default
   * distributor), sortOrder.
   */
  assignees: (id: string, query: Query, signal?: AbortSignal) =>
    api.get<DistributorTaskAssignee[]>(`/distributor-tasks/${id}/assignees`, { params: query, signal }),
  /** distributor_tasks:export (+OWN on view) — the task's rows, `distributor-task-reports-YYYYMMDD.csv|xlsx`. */
  exportAssignees: (id: string, query: Query, format: ExportFormat) =>
    download(`/distributor-tasks/${id}/assignees/export`, { ...query, format }, exportFileName('distributor-task-reports', format)),
  /** distributor_tasks:view (+OWN). One Distributor's copy with its report and review (View Report). */
  assignee: (id: string, distributorId: string) =>
    one(api.get<DistributorTaskAssigneeDetail>(`/distributor-tasks/${id}/assignees/${distributorId}`)),
  /**
   * distributor_tasks:approve (+OWN on view). Mark Reviewed with optional remarks ≤ 500. No report yet → 409; already
   * reviewed → 409. Never changes the report or the copy status. The distributor is notified.
   */
  review: (id: string, distributorId: string, body: { remarks?: string }) =>
    one(api.post<DistributorTaskAssigneeDetail>(`/distributor-tasks/${id}/assignees/${distributorId}/review`, body)),
};

export const officerTasksApi = {
  /** officer_tasks:list. Priorities, categories, positions and districts for the form and filters. */
  options: () => one(api.get<OfficerTaskOptions>('/officer-tasks/options')),
  /** officer_tasks:list. ACTIVE officers (scope applied). Query: search (name / code / mobile), designationId, districtId. Plain array ≤ 500. */
  officers: (query: Query = {}) => one(api.get<OfficerCandidate[]>('/officer-tasks/officers', { params: query })),
  /**
   * officer_tasks:list. Query: page, limit, search (title, officer name / code), officerId, designationId, status (comma
   * list of OfficerTaskStatus), source (ADMIN_ASSIGNED | OFFICER_CREATED), priorityId, categoryId, late (bool), batchId,
   * from / to (IST dates: the task's start–end period overlaps the range), sortBy startAt | endAt | createdAt (default
   * createdAt: newest first), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<AdminOfficerTask[]>('/officer-tasks', { params: query, signal }),
  counts: () => one(api.get<OfficerTaskCounts>('/officer-tasks/counts')),
  /** officer_tasks:export — same filters (≤ 10 000 rows), `officer-tasks-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/officer-tasks/export', { ...query, format }, exportFileName('officer-tasks', format)),
  /** officer_tasks:create. */
  previewAudience: (audience: OfficerTaskAudience) =>
    one(api.post<OfficerTaskAudiencePreview>('/officer-tasks/audience-preview', { audience })),
  /** officer_tasks:create. One copy per ACTIVE officer (mandatory for the officer); each is notified. */
  create: (body: OfficerTaskInput & { audience: OfficerTaskAudience }) => one(api.post<OfficerTaskCreateResult>('/officer-tasks', body)),
  /** officer_tasks:view (+OWN). */
  get: (id: string) => one(api.get<AdminOfficerTaskDetail>(`/officer-tasks/${id}`)),
  /**
   * officer_tasks:edit (+OWN). This copy only. Admin tasks only (officer-created → 403 "Officer-created tasks are
   * view-only."); completed / cancelled → 409; stale expectedUpdatedAt → 409. The officer is notified.
   */
  update: (id: string, body: OfficerTaskInput & { expectedUpdatedAt?: string }) =>
    one(api.put<AdminOfficerTaskDetail>(`/officer-tasks/${id}`, body)),
  /** officer_tasks:edit (+OWN). Admin tasks only (403 otherwise); open only (409). reason optional ≤ 300. The officer is notified. */
  cancel: (id: string, body: { reason?: string } = {}) => one(api.post<AdminOfficerTaskDetail>(`/officer-tasks/${id}/cancel`, body)),
  /** officer_tasks:edit (+OWN). Open tasks of either source; again within 10 minutes → 409. */
  remind: (id: string) => one(api.post<AdminOfficerTaskDetail>(`/officer-tasks/${id}/remind`)),
};

export const officerTaskReportsApi = {
  /**
   * officer_task_reports:list. Completed tasks with their reports. Query: page, limit, search (title, officer name /
   * code), officerId, designationId, source, priorityId, categoryId, reviewStatus (NOT_REVIEWED | REVIEWED), late (bool),
   * from / to (completed IST date), sortBy completedAt | endAt (default completedAt), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<OfficerTaskReport[]>('/officer-task-reports', { params: query, signal }),
  /** officer_task_reports:export — same filters, `officer-task-reports-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/officer-task-reports/export', { ...query, format }, exportFileName('officer-task-reports', format)),
  /** officer_task_reports:view (+OWN). The task with its completion report (completion is null → 404 "This task has no report yet."). */
  get: (taskId: string) => one(api.get<AdminOfficerTaskDetail>(`/officer-task-reports/${taskId}`)),
  /** officer_task_reports:approve (+OWN on view). Optional remarks ≤ 500; already reviewed → 409. Never changes the report or status. */
  review: (taskId: string, body: { remarks?: string }) =>
    one(api.post<AdminOfficerTaskDetail>(`/officer-task-reports/${taskId}/review`, body)),
  /** officer_task_reports:view (+OWN). Download Evidence: short-lived links to the report's photos and documents. */
  evidence: (taskId: string) => one(api.get<{ files: TaskEvidenceFile[] }>(`/officer-task-reports/${taskId}/evidence`)),
};

export const dailyWorkReportsApi = {
  /** officer_daily_reports:list. Live officers of every status (incl. deactivated), scope applied. */
  officers: () => one(api.get<DailyWorkOfficer[]>('/officer-daily-work-reports/officers')),
  /**
   * officer_daily_reports:list. Query: officerId (omit = All Officers), designationId, from / to (IST dates; default
   * today; to ≤ today, else 422 body.to "Reports are available for today and earlier dates."; range ≤ 31 days, else
   * 422 body.to "Choose a range of 31 days or fewer."), page, limit (default 20). Rows newest date first, then officer
   * name; only (officer, date) pairs with at least one task line.
   */
  list: (query: Query, signal?: AbortSignal) => api.get<DailyWorkReport[]>('/officer-daily-work-reports', { params: query, signal }),
  /** officer_daily_reports:list. Status counts summed over the same filters. */
  summary: (query: Query) => one(api.get<DailyWorkCounts>('/officer-daily-work-reports/summary', { params: query })),
  /** officer_daily_reports:export — one row per task line, `daily-work-reports-YYYYMMDD.csv|xlsx`. */
  export: (query: Query, format: ExportFormat) =>
    download('/officer-daily-work-reports/export', { ...query, format }, exportFileName('daily-work-reports', format)),
};
