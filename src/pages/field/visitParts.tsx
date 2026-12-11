import { Badge, type BadgeTone } from '@/components/common/Badge';
import { formatDateTime } from '@/lib/format';
import { ImageThumb, MapLink } from '@/pages/profiles/BusinessProfileParts';
import type {
  AssignedVisitStatus,
  DistributorVisitRequestStatus,
  EnquiryStatus,
  FarmerPriority,
  FarmerVisitStatus,
  GeoPoint,
  LocationFlag,
  OfficerVisitType,
  VisitPhoto,
} from '@/api/visits.api';
import type { FollowUpStatus, FollowUpType, RecognitionCategory, WeeklyReportStatus } from '@/api/officerOps.api';

/**
 * Shared, FROZEN helpers of the step 18b pages (visits, visit requests, enquiries, critical farmers, weekly reports,
 * recognition): labels, badges, limits, access messages and the visit photo list. Used by both front-end engineers;
 * neither edits this file. Page-specific helpers go into each engineer's own *Parts.tsx file.
 */

// ── Limits (server rules; see the step 18b contract) ───────────────────────
export const ADMIN_REMARKS_MAX = 500;
export const INSTRUCTIONS_MIN = 10;
export const INSTRUCTIONS_MAX = 500;
export const CANCEL_REASON_MAX = 300;
export const CLOSING_REMARKS_MIN = 10;
export const CLOSING_REMARKS_MAX = 300;
export const PRIORITY_REASON_MIN = 10;
export const PRIORITY_REASON_MAX = 500;
/** Return to Pending remarks / Request Clarification remarks. */
export const REQUIRED_REMARKS_MIN = 10;
export const REQUIRED_REMARKS_MAX = 500;
export const RECOGNITION_PERIOD_MAX = 50;
export const RECOGNITION_TITLE_MIN = 5;
export const RECOGNITION_TITLE_MAX = 100;
export const RECOGNITION_MESSAGE_MIN = 10;
export const RECOGNITION_MESSAGE_MAX = 1000;
export const RECOGNITION_REWARD_MAX = 250;
export const RECOGNITION_MAX_SELECTED = 500;

/** Static text shown wherever farmer visits appear (Farmer PRD Module 17). */
export const FREE_OF_COST = 'All distributor visits are completely FREE OF COST.';

// ── Location flag ───────────────────────────────────────────────────────────
export const LOCATION_FLAGS: LocationFlag[] = ['OK', 'LOCATION_MISMATCH', 'NOT_APPLICABLE'];
export const LOCATION_FLAG_LABEL: Record<LocationFlag, string> = {
  OK: 'OK',
  LOCATION_MISMATCH: 'Location Mismatch',
  NOT_APPLICABLE: 'Not Applicable',
};
const FLAG_TONE: Record<LocationFlag, BadgeTone> = { OK: 'green', LOCATION_MISMATCH: 'amber', NOT_APPLICABLE: 'gray' };
export function LocationFlagBadge({ flag }: { flag: LocationFlag }) {
  return <Badge tone={FLAG_TONE[flag]}>{LOCATION_FLAG_LABEL[flag]}</Badge>;
}
/** "780 m" / "1.2 km" / "—". */
export function formatDistance(m: number | null | undefined): string {
  if (m == null) return '—';
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

// ── Farmer visit requests ───────────────────────────────────────────────────
export const FARMER_VISIT_STATUSES: FarmerVisitStatus[] = ['SCHEDULED', 'VISIT_DONE', 'NOT_COMPLETED', 'CANCELLED'];
export const FARMER_VISIT_STATUS_LABEL: Record<FarmerVisitStatus, string> = {
  SCHEDULED: 'Scheduled',
  VISIT_DONE: 'Visit Done',
  NOT_COMPLETED: 'Not Completed',
  CANCELLED: 'Cancelled',
};
const FARMER_VISIT_TONE: Record<FarmerVisitStatus, BadgeTone> = {
  SCHEDULED: 'brand',
  VISIT_DONE: 'green',
  NOT_COMPLETED: 'red',
  CANCELLED: 'gray',
};
export function FarmerVisitStatusBadge({ status }: { status: FarmerVisitStatus }) {
  return <Badge tone={FARMER_VISIT_TONE[status]}>{FARMER_VISIT_STATUS_LABEL[status]}</Badge>;
}

// ── Distributor visit requests ──────────────────────────────────────────────
export const DISTRIBUTOR_REQUEST_STATUSES: DistributorVisitRequestStatus[] = ['PENDING', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED'];
export const DISTRIBUTOR_REQUEST_STATUS_LABEL: Record<DistributorVisitRequestStatus, string> = {
  PENDING: 'Pending',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
const DISTRIBUTOR_REQUEST_TONE: Record<DistributorVisitRequestStatus, BadgeTone> = {
  PENDING: 'amber',
  ACCEPTED: 'brand',
  REJECTED: 'red',
  COMPLETED: 'green',
  CANCELLED: 'gray',
};
export function DistributorRequestStatusBadge({ status }: { status: DistributorVisitRequestStatus }) {
  return <Badge tone={DISTRIBUTOR_REQUEST_TONE[status]}>{DISTRIBUTOR_REQUEST_STATUS_LABEL[status]}</Badge>;
}

// ── Officer visits, assigned visits, enquiries ──────────────────────────────
export const VISIT_TYPES: OfficerVisitType[] = ['EXISTING_FARMER', 'NEW_FARMER_ENQUIRY', 'ADMIN_ASSIGNED'];
export const VISIT_TYPE_LABEL: Record<OfficerVisitType, string> = {
  EXISTING_FARMER: 'Existing Farmer',
  NEW_FARMER_ENQUIRY: 'New Farmer Enquiry',
  ADMIN_ASSIGNED: 'Admin Assigned',
};

export const ASSIGNED_STATUSES: AssignedVisitStatus[] = ['ASSIGNED', 'COMPLETED', 'NOT_COMPLETED', 'CANCELLED'];
export const ASSIGNED_STATUS_LABEL: Record<AssignedVisitStatus, string> = {
  ASSIGNED: 'Assigned',
  COMPLETED: 'Completed',
  NOT_COMPLETED: 'Not Completed',
  CANCELLED: 'Cancelled',
};
const ASSIGNED_TONE: Record<AssignedVisitStatus, BadgeTone> = {
  ASSIGNED: 'brand',
  COMPLETED: 'green',
  NOT_COMPLETED: 'red',
  CANCELLED: 'gray',
};
export function AssignedStatusBadge({ status }: { status: AssignedVisitStatus }) {
  return <Badge tone={ASSIGNED_TONE[status]}>{ASSIGNED_STATUS_LABEL[status]}</Badge>;
}
/** Assigned visits an admin can still cancel (and an Officer can still complete). */
export const OPEN_ASSIGNED_STATUSES: AssignedVisitStatus[] = ['ASSIGNED', 'NOT_COMPLETED'];

export const ENQUIRY_STATUSES: EnquiryStatus[] = ['OPEN', 'VISITED', 'CLOSED'];
export const ENQUIRY_STATUS_LABEL: Record<EnquiryStatus, string> = { OPEN: 'Open', VISITED: 'Visited', CLOSED: 'Closed' };
const ENQUIRY_TONE: Record<EnquiryStatus, BadgeTone> = { OPEN: 'amber', VISITED: 'brand', CLOSED: 'gray' };
export function EnquiryStatusBadge({ status }: { status: EnquiryStatus }) {
  return <Badge tone={ENQUIRY_TONE[status]}>{ENQUIRY_STATUS_LABEL[status]}</Badge>;
}

// ── Critical farmers ────────────────────────────────────────────────────────
export const PRIORITIES: FarmerPriority[] = ['NORMAL', 'HIGH', 'CRITICAL'];
export const PRIORITY_LABEL: Record<FarmerPriority, string> = { NORMAL: 'Normal', HIGH: 'High Priority', CRITICAL: 'Critical' };
/** NORMAL renders nothing (no chip), as in the apps. */
export function PriorityBadge({ priority }: { priority: FarmerPriority }) {
  if (priority === 'NORMAL') return null;
  return <Badge tone={priority === 'CRITICAL' ? 'red' : 'amber'}>{PRIORITY_LABEL[priority]}</Badge>;
}

export const FOLLOW_UP_STATUSES: FollowUpStatus[] = ['PENDING', 'FOLLOW_UP_DONE', 'RESOLVED'];
export const FOLLOW_UP_STATUS_LABEL: Record<FollowUpStatus, string> = {
  PENDING: 'Pending',
  FOLLOW_UP_DONE: 'Follow-up Done',
  RESOLVED: 'Resolved',
};
const FOLLOW_UP_TONE: Record<FollowUpStatus, BadgeTone> = { PENDING: 'amber', FOLLOW_UP_DONE: 'blue', RESOLVED: 'green' };
export function FollowUpStatusBadge({ status }: { status: FollowUpStatus }) {
  return <Badge tone={FOLLOW_UP_TONE[status]}>{FOLLOW_UP_STATUS_LABEL[status]}</Badge>;
}
export const FOLLOW_UP_TYPE_LABEL: Record<FollowUpType, string> = { VISIT: 'Visit', CALL: 'Call', OTHER: 'Other' };
/** Shown for farmers with no selected Officer. */
export const NO_OFFICER = 'No Officer assigned';

// ── Weekly reports ──────────────────────────────────────────────────────────
export const WEEKLY_REPORT_STATUSES: WeeklyReportStatus[] = ['SUBMITTED', 'REVIEWED', 'CLARIFICATION_REQUIRED'];
export const WEEKLY_REPORT_STATUS_LABEL: Record<WeeklyReportStatus, string> = {
  SUBMITTED: 'Submitted',
  REVIEWED: 'Reviewed',
  CLARIFICATION_REQUIRED: 'Clarification Required',
};
const WEEKLY_TONE: Record<WeeklyReportStatus, BadgeTone> = { SUBMITTED: 'blue', REVIEWED: 'green', CLARIFICATION_REQUIRED: 'amber' };
export function WeeklyReportStatusBadge({ status }: { status: WeeklyReportStatus }) {
  return <Badge tone={WEEKLY_TONE[status]}>{WEEKLY_REPORT_STATUS_LABEL[status]}</Badge>;
}

// ── Recognition ─────────────────────────────────────────────────────────────
export const RECOGNITION_CATEGORIES: RecognitionCategory[] = ['EMPLOYEE_OF_THE_MONTH', 'EMPLOYEE_OF_THE_QUARTER', 'EMPLOYEE_OF_THE_YEAR'];
export const RECOGNITION_CATEGORY_LABEL: Record<RecognitionCategory, string> = {
  EMPLOYEE_OF_THE_MONTH: 'Employee of the Month',
  EMPLOYEE_OF_THE_QUARTER: 'Employee of the Quarter',
  EMPLOYEE_OF_THE_YEAR: 'Employee of the Year',
};

// ── Access messages for `?open=` links (useOpenParam from '@/pages/support/ticketParts') ──
export const NO_FARM_VISIT_ACCESS = 'You do not have access to this visit';
export const NO_VISIT_REQUEST_ACCESS = 'You do not have access to this visit request';
export const NO_OFFICER_VISIT_ACCESS = 'You do not have access to this visit';
export const NO_ASSIGNED_VISIT_ACCESS = 'You do not have access to this assigned visit';
export const NO_ENQUIRY_ACCESS = 'You do not have access to this enquiry';
export const NO_CRITICAL_FARMER_ACCESS = 'You do not have access to this farmer';
export const NO_WEEKLY_REPORT_ACCESS = 'You do not have access to this report';
export const NO_RECOGNITION_ACCESS = 'You do not have access to this recognition';

// ── Visit photos ────────────────────────────────────────────────────────────
/** "18.5802, 73.9789 · ±11 m · 09/12/2026, 13:32 · 780 m from farm". */
export function visitPhotoCaption(p: VisitPhoto): string {
  const parts = [`±${Math.round(p.accuracyM)} m`, formatDateTime(p.capturedAt)];
  if (p.distanceFromFarmM != null) parts.push(`${formatDistance(p.distanceFromFarmM)} from farm`);
  return parts.join(' · ');
}

/**
 * Live-camera visit photos (1–3): thumbnail (click = full size), accuracy, capture time, distance from the farm and a
 * Google Maps link per photo; the farm pin (when known) underneath.
 */
export function VisitPhotoList({ photos, farm, label = 'Visit photo' }: { photos: VisitPhoto[]; farm?: GeoPoint | null; label?: string }) {
  return (
    <div className="space-y-3">
      {photos.length ? (
        <ul className="flex flex-wrap gap-4" aria-label={`${label}s`}>
          {photos.map((p, i) => (
            <li key={p.fileKey} className="w-56 space-y-1 text-xs text-slate-600">
              <ImageThumb fileKey={p.fileKey} alt={`${label} ${i + 1}`} className="size-32" />
              <p className="tabular-nums">{visitPhotoCaption(p)}</p>
              <MapLink lat={p.latitude} lng={p.longitude} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-500">No photos.</p>
      )}
      <p className="text-xs text-slate-600">
        <span className="text-slate-500">Saved farm location: </span>
        {farm ? <MapLink lat={farm.latitude} lng={farm.longitude} /> : <span>Not saved (distance not applicable)</span>}
      </p>
    </div>
  );
}
