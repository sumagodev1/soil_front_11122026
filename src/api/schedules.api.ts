import { http, api } from './client';
import type { FormField, Lang3 } from './crops.api';

/**
 * Schedule monitoring (Admin Panel §6.4, build step 14): plantation activities generated from the
 * crop schedule templates, the Missed & Late Registration queue, follow-up remarks, plantation
 * date / crop correction, and the farmer record's Farms & Plantations and Schedules tabs.
 * RBAC modules: `schedule_monitoring` (list / view / create = remark / export / approve = correction)
 * and `schedule_alerts` (list / view / create = remark / edit = close); record tabs need `farmers:view`.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };
/** UPCOMING and DUE_TODAY are worked out from today's IST date; COMPLETED and MISSED are stored. */
export type ActivityStatus = 'UPCOMING' | 'DUE_TODAY' | 'COMPLETED' | 'MISSED';
export type PlantationStatus = 'ACTIVE' | 'HARVESTED';

export interface FarmerRef {
  id: string;
  code: string;
  name: string;
  mobile: string;
  villagePath: string;
}
export interface PlantationRef {
  id: string;
  crop: { id: string; name: string };
  variety: string | null;
  farm: { id: string; name: string };
  plantationDate: string;
  status: PlantationStatus;
}

/** One row of GET /schedule-monitoring and GET /farmers/:id/schedule. */
export interface ScheduleActivityItem {
  id: string;
  title: string;
  /** Days after the plantation date. */
  dayOffset: number;
  dueDate: string;
  windowEndDate: string;
  status: ActivityStatus;
  missedBeforeRegistration: boolean;
  missedOn: string | null;
  completedAt: string | null;
  completedLate: boolean;
  photoRequired: boolean;
  remarkCount: number;
  /** Rows of a crop replaced by a correction; shown greyed, never counted. */
  superseded: boolean;
  farmer: FarmerRef;
  officer: { id: string; code: string; name: string } | null;
  distributor: { id: string; code: string; businessName: string } | null;
  plantation: PlantationRef;
}

export interface ActivityRemark {
  id: string;
  body: string;
  author: Person | null;
  /** ADMIN today; OFFICER once the Officer App posts remarks. */
  authorKind: 'ADMIN' | 'OFFICER';
  alertId: string | null;
  createdAt: string;
}

export interface ActivityDetail extends ScheduleActivityItem {
  instructions: string;
  /** Template fields with the farmer's answers (value null when not answered). */
  form: { key: string; label: string; type: FormField['type']; required: boolean; value: string | number | null }[];
  /** ACTIVITY_PROOF_PHOTO file keys (open with the files API). */
  photoKeys: string[];
  note: string | null;
  remarks: ActivityRemark[];
  alerts: { id: string; type: AlertType; status: AlertStatus; createdAt: string }[];
  /** The template wording in all languages, for reference. */
  titleI18n: Lang3;
}

export type AlertType = 'MISSED_ACTIVITY' | 'LATE_REGISTRATION' | 'NO_SCHEDULE';
export type AlertStatus = 'OPEN' | 'FOLLOWED_UP' | 'CLOSED';
export interface ScheduleAlert {
  id: string;
  type: AlertType;
  status: AlertStatus;
  farmer: FarmerRef;
  officer: { id: string; code: string; name: string } | null;
  distributor: { id: string; code: string; businessName: string } | null;
  plantation: PlantationRef;
  /** MISSED_ACTIVITY only. */
  activity: { id: string; title: string; dueDate: string } | null;
  /** LATE_REGISTRATION: activities missed before registration; MISSED_ACTIVITY: 1; NO_SCHEDULE: 0. */
  missedCount: number;
  remarkCount: number;
  lastRemark: { body: string; at: string; by: Person | null } | null;
  createdAt: string;
  followedUpAt: string | null;
  closedAt: string | null;
  closedBy: Person | null;
  closeReason: string | null;
}
export interface ScheduleAlertDetail extends ScheduleAlert {
  remarks: ActivityRemark[];
  /** LATE_REGISTRATION: the activities missed before registration. */
  missedActivities: { id: string; title: string; dueDate: string }[];
}

export interface ActivityCounts {
  upcoming: number;
  dueToday: number;
  completed: number;
  missed: number;
}
export interface Plantation {
  id: string;
  farm: { id: string; name: string };
  crop: { id: string; name: string };
  variety: string | null;
  season: { id: string; name: string } | null;
  plantationDate: string;
  area: number;
  areaUnit: string | null;
  remarks: string | null;
  status: PlantationStatus;
  harvestedAt: string | null;
  photoKeys: string[];
  /** null when the crop had no published schedule. */
  schedule: { id: string; version: number } | null;
  isLateRegistration: boolean;
  missedBeforeRegistration: number;
  registeredAt: string;
  updatedAt: string;
  counts: ActivityCounts;
  /** Completed on time ÷ (completed + missed), missed-before-registration excluded; null when nothing is due yet. */
  compliancePercent: number | null;
}
export interface Farm {
  id: string;
  name: string;
  village: { id: string; path: string } | null;
  latitude: number | null;
  longitude: number | null;
  totalArea: number;
  areaUnit: string | null;
  irrigationSource: string | null;
  soilType: string | null;
  createdAt: string;
  plantations: Plantation[];
}

export interface CorrectionInput {
  plantationDate?: string;
  cropId?: string;
  varietyId?: string | null;
  varietyText?: string | null;
  /** 10–500 characters. */
  reason: string;
  expectedUpdatedAt?: string;
}
export interface CorrectionResult {
  plantation: Plantation;
  /** Activities whose dates moved, generated, superseded, and alerts closed by the correction. */
  moved: number;
  generated: number;
  superseded: number;
  alertsClosed: number;
}

export const scheduleMonitoringApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<ScheduleActivityItem[]>('/schedule-monitoring', { params: query, signal }),
  exportCsv: (query: Query) =>
    http
      .get<string>('/schedule-monitoring/export', {
        params: { ...query, format: 'csv' },
        headers: { Accept: 'text/csv, application/json' },
      })
      .then((r) => r.data),
  activity: (id: string) => one(api.get<ActivityDetail>(`/schedule-monitoring/activities/${id}`)),
  /**
   * With `alertId` (the activity was opened from that alert) the remark is linked to it and the alert moves
   * OPEN → FOLLOWED_UP; the alert must be of the same plantation and not closed (422 body.alertId / 409).
   */
  addRemark: (id: string, body: string, alertId?: string) =>
    one(api.post<ActivityRemark>(`/schedule-monitoring/activities/${id}/remarks`, alertId ? { body, alertId } : { body })),
  correct: (plantationId: string, body: CorrectionInput) =>
    one(api.post<CorrectionResult>(`/plantations/${plantationId}/correction`, body)),
};

export const scheduleAlertsApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<ScheduleAlert[]>('/schedule-alerts', { params: query, signal }),
  get: (id: string) => one(api.get<ScheduleAlertDetail>(`/schedule-alerts/${id}`)),
  addRemark: (id: string, body: string) => one(api.post<ActivityRemark>(`/schedule-alerts/${id}/remarks`, { body })),
  close: (id: string, reason?: string) => one(api.post<ScheduleAlert>(`/schedule-alerts/${id}/close`, reason ? { reason } : {})),
};

/** Farmer record tabs (farmers:view + ownership). */
export const farmerScheduleApi = {
  farms: (farmerId: string) => one(api.get<Farm[]>(`/farmers/${farmerId}/farms`)),
  schedule: (farmerId: string, query: { plantationId?: string; status?: string; includeSuperseded?: boolean } = {}) =>
    one(api.get<ScheduleActivityItem[]>(`/farmers/${farmerId}/schedule`, { params: query })),
  activity: (farmerId: string, activityId: string) =>
    one(api.get<ActivityDetail>(`/farmers/${farmerId}/schedule/activities/${activityId}`)),
};
