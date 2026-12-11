import { Badge, type BadgeTone } from '@/components/common/Badge';
import type {
  DailyWorkCounts,
  DistributorTaskState,
  DistributorTaskStatus,
  OfficerTaskSource,
  OfficerTaskStatus,
  ReviewStatus,
} from '@/api/tasks.api';
import type { MappingAction, MappingSource } from '@/api/officerMapping.api';

/**
 * Shared, FROZEN helpers of the Field Work pages (step 18a): labels, badges, limits and date-time input helpers used by
 * both front-end engineers. Neither edits this file; page-specific helpers go into each engineer's own files.
 */

// ── Limits (server rules; see the step 18a contract) ───────────────────────
export const TITLE_MIN = 5;
export const TITLE_MAX = 120;
/** Distributor task instructions / Officer task description. */
export const TEXT_MAX = 1000;
export const REVIEW_MAX = 500;
export const CANCEL_REASON_MAX = 300;
export const OFFICER_TASK_MAX_ATTACHMENTS = 5;
/** Accepted Officer task attachments (TASK_ATTACHMENT); size limit = Settings → Uploads → Document max size. */
export const ATTACHMENT_ACCEPT = '.pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx';
export const ATTACHMENT_TYPES_MESSAGE = 'Only PDF, JPG, PNG, Word or Excel files are allowed.';

// ── Distributor tasks ───────────────────────────────────────────────────────
export const DISTRIBUTOR_TASK_STATUSES: DistributorTaskStatus[] = ['PENDING', 'OVERDUE', 'COMPLETED', 'COMPLETED_LATE', 'CANCELLED'];
export const DISTRIBUTOR_TASK_STATUS_LABEL: Record<DistributorTaskStatus, string> = {
  PENDING: 'Pending',
  OVERDUE: 'Overdue',
  COMPLETED: 'Completed',
  COMPLETED_LATE: 'Completed Late',
  CANCELLED: 'Cancelled',
};
const DISTRIBUTOR_TONE: Record<DistributorTaskStatus, BadgeTone> = {
  PENDING: 'amber',
  OVERDUE: 'red',
  COMPLETED: 'green',
  COMPLETED_LATE: 'blue',
  CANCELLED: 'gray',
};
export function DistributorTaskStatusBadge({ status }: { status: DistributorTaskStatus }) {
  return <Badge tone={DISTRIBUTOR_TONE[status]}>{DISTRIBUTOR_TASK_STATUS_LABEL[status]}</Badge>;
}

export const DISTRIBUTOR_TASK_STATES: DistributorTaskState[] = ['OPEN', 'CLOSED', 'CANCELLED'];
export const DISTRIBUTOR_TASK_STATE_LABEL: Record<DistributorTaskState, string> = {
  OPEN: 'Open',
  CLOSED: 'Closed',
  CANCELLED: 'Cancelled',
};
export function DistributorTaskStateBadge({ state }: { state: DistributorTaskState }) {
  return <Badge tone={state === 'OPEN' ? 'amber' : state === 'CLOSED' ? 'green' : 'gray'}>{DISTRIBUTOR_TASK_STATE_LABEL[state]}</Badge>;
}

// ── Officer tasks ───────────────────────────────────────────────────────────
export const OFFICER_TASK_STATUSES: OfficerTaskStatus[] = ['PENDING', 'IN_PROGRESS', 'OVERDUE', 'COMPLETED', 'COMPLETED_LATE', 'CANCELLED'];
export const OFFICER_TASK_STATUS_LABEL: Record<OfficerTaskStatus, string> = {
  PENDING: 'Pending',
  IN_PROGRESS: 'In Progress',
  OVERDUE: 'Overdue',
  COMPLETED: 'Completed',
  COMPLETED_LATE: 'Completed Late',
  CANCELLED: 'Cancelled',
};
const OFFICER_TONE: Record<OfficerTaskStatus, BadgeTone> = {
  PENDING: 'amber',
  IN_PROGRESS: 'brand',
  OVERDUE: 'red',
  COMPLETED: 'green',
  COMPLETED_LATE: 'blue',
  CANCELLED: 'gray',
};
export function OfficerTaskStatusBadge({ status }: { status: OfficerTaskStatus }) {
  return <Badge tone={OFFICER_TONE[status]}>{OFFICER_TASK_STATUS_LABEL[status]}</Badge>;
}
/** Statuses an admin can still edit / cancel / remind. */
export const OPEN_OFFICER_STATUSES: OfficerTaskStatus[] = ['PENDING', 'IN_PROGRESS', 'OVERDUE'];

export const TASK_SOURCES: OfficerTaskSource[] = ['ADMIN_ASSIGNED', 'OFFICER_CREATED'];
export const TASK_SOURCE_LABEL: Record<OfficerTaskSource, string> = {
  ADMIN_ASSIGNED: 'Admin Assigned',
  OFFICER_CREATED: 'Officer Created',
};
export function TaskSourceBadge({ source }: { source: OfficerTaskSource }) {
  return <Badge tone={source === 'ADMIN_ASSIGNED' ? 'brand' : 'gray'}>{TASK_SOURCE_LABEL[source]}</Badge>;
}

// ── Review ──────────────────────────────────────────────────────────────────
export const REVIEW_STATUSES: ReviewStatus[] = ['NOT_REVIEWED', 'REVIEWED'];
export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = { NOT_REVIEWED: 'Not Reviewed', REVIEWED: 'Reviewed' };
export function ReviewStatusBadge({ status }: { status: ReviewStatus | null }) {
  if (!status) return <span className="text-slate-400">—</span>;
  return <Badge tone={status === 'REVIEWED' ? 'green' : 'amber'}>{REVIEW_STATUS_LABEL[status]}</Badge>;
}
export function LateBadge() {
  return <Badge tone="red">Late</Badge>;
}

// ── Daily Work Report groups (A10 / O13 order) ──────────────────────────────
export const DAILY_GROUPS: { key: keyof DailyWorkCounts; label: string; tone: BadgeTone }[] = [
  { key: 'completed', label: 'Completed', tone: 'green' },
  { key: 'completedLate', label: 'Completed Late', tone: 'blue' },
  { key: 'inProgress', label: 'In Progress', tone: 'brand' },
  { key: 'pending', label: 'Pending', tone: 'amber' },
  { key: 'overdue', label: 'Overdue', tone: 'red' },
];

// ── Mapping ─────────────────────────────────────────────────────────────────
export const MAPPING_ACTION_LABEL: Record<MappingAction, string> = { ASSIGNED: 'Assigned', MOVED: 'Moved', REMOVED: 'Removed' };
export const MAPPING_SOURCE_LABEL: Record<MappingSource, string> = {
  MAPPING_SCREEN: 'Distributor Mapping',
  DISTRIBUTOR_FORM: 'Distributor form',
  OFFICER_DEACTIVATION: 'Officer deactivation',
};

// ── Access messages for `?open=` links (useOpenParam from '@/pages/support/ticketParts') ──
export const NO_DISTRIBUTOR_TASK_ACCESS = 'You do not have access to this task';
export const NO_OFFICER_TASK_ACCESS = 'You do not have access to this task';
export const NO_TASK_REPORT_ACCESS = 'You do not have access to this task report';

// ── Date-time inputs (<input type="datetime-local">, the browser's local time = IST for SCT admins) ──
const pad = (n: number) => String(n).padStart(2, '0');
/** ISO → "YYYY-MM-DDTHH:mm" in local time ('' for null). */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** "YYYY-MM-DDTHH:mm" (local) → ISO, or null when empty / invalid. */
export function localInputToIso(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
/** Today as an IST date "YYYY-MM-DD" (default of the Daily Work Report). */
export const istToday = (now: Date = new Date()) => new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/** Client-side copy of the server's date-time rules; returns the message or null. */
export function endTimeError(startIso: string | null, endIso: string | null, now: Date = new Date()): string | null {
  if (!endIso) return 'Choose the end date and time.';
  if (startIso && new Date(endIso).getTime() <= new Date(startIso).getTime())
    return 'End date and time must be later than start date and time.';
  if (new Date(endIso).getTime() <= now.getTime()) return 'End date and time cannot be in the past.';
  return null;
}
export function dueTimeError(dueIso: string | null, now: Date = new Date()): string | null {
  if (!dueIso) return 'Choose the due date and time.';
  if (new Date(dueIso).getTime() <= now.getTime()) return 'Due date and time must be later than now.';
  return null;
}
