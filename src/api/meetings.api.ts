import { http, api } from './client';
import type { AreaRef } from './profiles.api';

/**
 * Meetings (Zoom) for farmers and distributors (Admin Panel §10.1, DA27–DA28; build step 16): Group and
 * One-to-One meetings created through the Zoom API (or a simulated driver while Zoom credentials are not
 * configured), audience snapshot, reminders, join attempts / participation, Copy Meeting Link, and the farmer
 * record's Meetings tab. RBAC module `meetings`: list / view / create / edit (= edit, reschedule and cancel) /
 * export (participation CSV). OWN scope = meetings you created.
 * All dates and times are IST. The host start link is never returned by any endpoint.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };

export type MeetingApp = 'FARMER' | 'DISTRIBUTOR';
export type MeetingType = 'GROUP' | 'ONE_TO_ONE';
/**
 * SCHEDULED and CANCELLED are stored; LIVE (start ≤ now < end) and COMPLETED (now ≥ end) are worked out from
 * the time. A cancelled meeting stays CANCELLED.
 */
export type MeetingStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'CANCELLED';
/** ZOOM = real Zoom meeting; SIMULATED = created while Zoom is not configured (join data is not usable); TEST = automated tests. */
export type ZoomMode = 'ZOOM' | 'SIMULATED' | 'TEST';
export type ReminderKind = 'DAY_OF' | 'BEFORE_START';
export type ReminderStatus = 'PENDING' | 'SENT' | 'SKIPPED';
export type ParticipationStatus = 'JOINED' | 'NOT_JOINED';

/**
 * Who a meeting targets (same engine as admin messages).
 * FARMER: ALL, or FILTERED by locationIds (village in / under them) AND cropIds (an ACTIVE live plantation of
 * one of the crops); tierIds must be empty. DISTRIBUTOR: ALL, or FILTERED by tierIds (Role) AND locationIds
 * (Division / Block / Village: their areas overlap); cropIds must be empty. SELECTED: named profiles
 * (ONE_TO_ONE: exactly one). FILTERED needs at least one non-empty list.
 */
export type MeetingAudience =
  | { mode: 'ALL' }
  | { mode: 'FILTERED'; locationIds: string[]; tierIds: string[]; cropIds: string[] }
  | { mode: 'SELECTED'; profileIds: string[] };

/** A farmer or distributor who can be chosen (One-to-One / Selected) or appears in participation. */
export interface MeetingCandidate {
  /** Farmer profile id or distributor profile id. */
  id: string;
  /** FRM-… / DST-… */
  code: string;
  /** Farmer: full name. Distributor: "<owner name> – <business name>". */
  name: string;
  mobile: string;
  /** Farmer: village path ("Village, Taluka, District"). Distributor: first areas, e.g. "Pune Division +2". */
  place: string;
  /** Distributor role (tier) name; null for farmers. */
  tier: string | null;
}

/** Names behind the stored audience ids (to show the audience and pre-fill the edit form). */
export interface MeetingAudienceRefs {
  locations: AreaRef[];
  tiers: { id: string; name: string }[];
  crops: { id: string; name: string }[];
  /** SELECTED profiles (all of them; ≤ 5000). */
  profiles: MeetingCandidate[];
}

/** One row of GET /meetings. */
export interface Meeting {
  id: string;
  app: MeetingApp;
  type: MeetingType;
  title: string;
  agenda: string | null;
  /** ISO instants. endAt = startAt + durationMinutes. */
  startAt: string;
  endAt: string;
  /** IST calendar date YYYY-MM-DD and HH:mm of startAt (what the form edits). */
  date: string;
  startTime: string;
  durationMinutes: number;
  hostName: string | null;
  status: MeetingStatus;
  /** SCHEDULED and the IST date of startAt is today (the farmer app shows "Today"). */
  isToday: boolean;
  /** e.g. "All farmers", "Pune, Satara · Sugarcane", "Ramesh Shinde (FRM-000123)". */
  audienceLabel: string;
  /** Profiles in the audience snapshot (re-resolved on every edit). */
  targetCount: number;
  /** ONE_TO_ONE: the selected farmer / distributor; null for GROUP. */
  participant: MeetingCandidate | null;
  /** Join taps recorded (all attempts). */
  joinCount: number;
  /** Targeted profiles with at least one join attempt. */
  joinedCount: number;
  /** Zoom meeting number, digits only (format "845 1234 5678" for display). */
  zoomMeetingId: string;
  zoomMode: ZoomMode;
  createdBy: Person | null;
  createdAt: string;
  cancelledAt: string | null;
}

export interface MeetingReminder {
  kind: ReminderKind;
  sendAt: string;
  status: ReminderStatus;
  sentAt: string | null;
}

export interface MeetingDetail extends Meeting {
  passcode: string;
  /** Participant join link (never the host start link). */
  joinUrl: string;
  audience: MeetingAudience;
  audienceRefs: MeetingAudienceRefs;
  reminders: MeetingReminder[];
  cancelReason: string | null;
  cancelledBy: Person | null;
  updatedBy: Person | null;
  /** For expectedUpdatedAt on edit / cancel. */
  updatedAt: string;
  /** SCHEDULED and not started yet (permission is checked separately with meetings:edit). */
  canChange: boolean;
}

/** Body of POST /meetings and PUT /meetings/:id (date + startTime are IST). */
export interface MeetingInput {
  /** 5–100. */
  title: string;
  /** FARMER ≤ 500, DISTRIBUTOR ≤ 1000; '' / null = none. */
  agenda?: string | null;
  /** YYYY-MM-DD, today or later (IST). */
  date: string;
  /** HH:mm (IST); date + time must be later than now. */
  startTime: string;
  /** FARMER: one of config.farmer.durations. DISTRIBUTOR: 5 … config.maxDurationMinutes. */
  durationMinutes: number;
  /** FARMER optional ≤ 60; DISTRIBUTOR required 2–100. */
  hostName?: string | null;
  audience: MeetingAudience;
  /** Send true after a 409 OVER_CAPACITY to schedule anyway. */
  confirmOverCapacity?: boolean;
}
export interface CreateMeetingInput extends MeetingInput {
  app: MeetingApp;
  type: MeetingType;
}
export interface UpdateMeetingInput extends MeetingInput {
  expectedUpdatedAt?: string;
}

export interface MeetingsConfig {
  zoom: {
    mode: ZoomMode;
    /** The three Server-to-Server ZOOM_* variables are set on the server (real meetings). */
    configured: boolean;
    /** Names of the missing Server-to-Server ZOOM_* variables (for the "Zoom not configured – simulated meetings" banner). */
    missing: string[];
    /** ZOOM_SDK_KEY / ZOOM_SDK_SECRET set: the apps join inside the app; otherwise they open the Zoom link. */
    sdkConfigured?: boolean;
    sdkMissing?: string[];
  };
  /** Settings → Zoom plan. */
  maxDurationMinutes: number;
  /** Including the host. */
  maxParticipants: number;
  allowOverlap: boolean;
  farmer: {
    /** [15, 30, 40] limited to maxDurationMinutes. */
    durations: number[];
    agendaMax: number;
    hostMax: number;
    joinWindowMinutes: number;
    dayOfReminderTime: string;
    beforeStartReminderMinutes: number;
  };
  distributor: {
    minDurationMinutes: number;
    agendaMax: number;
    hostMin: number;
    hostMax: number;
    joinWindowMinutes: number;
    dayOfReminderTime: string;
    beforeStartReminderMinutes: number;
  };
}

export interface MeetingAudienceOptions {
  /** FARMER: active crops; [] for DISTRIBUTOR. */
  crops: { id: string; name: string }[];
  /** DISTRIBUTOR: active roles (tiers); [] for FARMER. */
  tiers: { id: string; name: string }[];
}

export interface MeetingAudiencePreview {
  /** Active profiles in the audience (the snapshot size). */
  matched: number;
  /** Of those, with an app login (they get notifications and can join). */
  reachable: number;
  withoutLogin: number;
  maxParticipants: number;
  /** matched + 1 (host) > maxParticipants. */
  overCapacity: boolean;
}

/** One row of GET /meetings/:id/participation (DA28). */
export interface ParticipationRow {
  profile: MeetingCandidate;
  status: ParticipationStatus;
  firstJoinedAt: string | null;
  lastJoinedAt: string | null;
  attempts: number;
}

export interface MeetingLink {
  joinUrl: string;
  zoomMeetingId: string;
  passcode: string;
  /** Ready to paste into SMS / WhatsApp: title, IST date & time, link, meeting ID, passcode. */
  shareText: string;
}

/** One row of GET /farmers/:id/meetings: a meeting that targets the farmer, with the farmer's own joins. */
export interface FarmerMeeting extends Meeting {
  farmerJoins: { attempts: number; firstJoinedAt: string | null; lastJoinedAt: string | null };
}

/** 409 codes the forms handle specially (error.code). */
export const MEETING_ERROR = {
  /** details: [{field:'audienceCount', message:'<n>'}, {field:'maxParticipants', message:'<n>'}] → confirm and resend with confirmOverCapacity. */
  OVER_CAPACITY: 'OVER_CAPACITY',
  /** "Another meeting is already scheduled at this time." */
  OVERLAP: 'MEETING_OVERLAP',
  /** 503 "Meeting could not be created in Zoom. Please try again." (nothing saved). */
  ZOOM: 'THIRD_PARTY_ERROR',
} as const;

export const meetingsApi = {
  /** meetings:list. Zoom mode (banner), plan limits and per-app form rules. */
  config: () => one(api.get<MeetingsConfig>('/meetings/config')),
  /** meetings:create. Crops (FARMER) or roles (DISTRIBUTOR) for the audience filters. */
  audienceOptions: (app: MeetingApp) => one(api.get<MeetingAudienceOptions>('/meetings/audience-options', { params: { app } })),
  /**
   * meetings:create. Active farmers / distributors with an app login, for One-to-One and Selected.
   * Query: app (required), search (name, mobile, code), page, limit (≤ 50, default 20). Sorted by name.
   */
  candidates: (query: Query, signal?: AbortSignal) => api.get<MeetingCandidate[]>('/meetings/candidates', { params: query, signal }),
  /** meetings:create. Audience size and capacity check, before scheduling. */
  previewAudience: (app: MeetingApp, audience: MeetingAudience) =>
    one(api.post<MeetingAudiencePreview>('/meetings/audience-preview', { app, audience })),
  /**
   * meetings:list (OWN: created by you). Query: app (required), period UPCOMING (not cancelled, not ended; startAt
   * asc) | PAST (ended or cancelled; startAt desc) | ALL (startAt desc; default), status (comma list of
   * MeetingStatus), type, from / to (IST start date), search (title, host, one-to-one name / code), page, limit.
   */
  list: (query: Query, signal?: AbortSignal) => api.get<Meeting[]>('/meetings', { params: query, signal }),
  get: (id: string) => one(api.get<MeetingDetail>(`/meetings/${id}`)),
  /**
   * meetings:create. Creates the Zoom meeting, snapshots the audience, plans reminders and notifies the audience.
   * 422 field errors; 409 MEETING_OVERLAP; 409 OVER_CAPACITY (resend with confirmOverCapacity); 503 THIRD_PARTY_ERROR.
   */
  create: (input: CreateMeetingInput) => one(api.post<MeetingDetail>('/meetings', input, { timeout: 60_000 })),
  /**
   * meetings:edit. Edit / reschedule before the start (app and type cannot change). Updates Zoom, re-resolves the
   * audience, recomputes reminders when the time changes, notifies the audience. Same errors as create, plus 409
   * when started / cancelled or stale expectedUpdatedAt.
   */
  update: (id: string, input: UpdateMeetingInput) => one(api.put<MeetingDetail>(`/meetings/${id}`, input, { timeout: 60_000 })),
  /** meetings:edit. reason: DISTRIBUTOR required 3–500, FARMER optional ≤ 500. Deletes the Zoom meeting; audience notified. */
  cancel: (id: string, body: { reason?: string; expectedUpdatedAt?: string }) =>
    one(api.post<MeetingDetail>(`/meetings/${id}/cancel`, body, { timeout: 60_000 })),
  /** meetings:view. Copy Meeting Link (ONE_TO_ONE only, not cancelled / ended; 409 otherwise). Audited. */
  link: (id: string) => one(api.get<MeetingLink>(`/meetings/${id}/link`)),
  /**
   * meetings:view. Targeted profiles with join attempts (DA28). Query: status JOINED | NOT_JOINED, search,
   * page, limit (≤ 100). Joined first (latest join desc), then by name.
   */
  participation: (id: string, query: Query, signal?: AbortSignal) =>
    api.get<ParticipationRow[]>(`/meetings/${id}/participation`, { params: query, signal }),
  /** meetings:export. Same filters as participation; CSV text with BOM. */
  exportParticipationCsv: (id: string, query: Query) =>
    http
      .get<string>(`/meetings/${id}/participation/export`, {
        params: { ...query, format: 'csv' },
        headers: { Accept: 'text/csv, application/json' },
      })
      .then((r) => r.data),
};

/** Farmer record Meetings tab: farmers:view (+ ownership) AND meetings:list (OWN applies). Query: type, page, limit. */
export const farmerMeetingsApi = {
  list: (farmerId: string, query: Query = {}, signal?: AbortSignal) =>
    api.get<FarmerMeeting[]>(`/farmers/${farmerId}/meetings`, { params: query, signal }),
};
