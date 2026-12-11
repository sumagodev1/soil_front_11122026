import type { MeetingApp, MeetingStatus, MeetingType, ParticipationStatus, ZoomMode } from '@/api/meetings.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';

/**
 * Shared bits of the Meetings screens (Admin Panel §10.1, DA27–DA28; build step 16), used by the Meetings page,
 * the meeting form / detail modals and the farmer record's Meetings tab.
 * Owned by FE-1. The exports below are binding: FE-1 may add exports but must not change these signatures.
 */

export const MEETING_APPS: MeetingApp[] = ['FARMER', 'DISTRIBUTOR'];
export const MEETING_APP_LABEL: Record<MeetingApp, string> = { FARMER: 'Farmer meetings', DISTRIBUTOR: 'Distributor meetings' };
/** ?app= value of the Meetings page. */
export const MEETING_APP_PARAM: Record<MeetingApp, string> = { FARMER: 'farmer', DISTRIBUTOR: 'distributor' };

export const MEETING_STATUSES: MeetingStatus[] = ['SCHEDULED', 'LIVE', 'COMPLETED', 'CANCELLED'];
export const MEETING_STATUS_LABEL: Record<MeetingStatus, string> = {
  SCHEDULED: 'Scheduled',
  LIVE: 'Live',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};
const MEETING_STATUS_TONE: Record<MeetingStatus, BadgeTone> = { SCHEDULED: 'blue', LIVE: 'green', COMPLETED: 'gray', CANCELLED: 'red' };

export const MEETING_TYPES: MeetingType[] = ['GROUP', 'ONE_TO_ONE'];
export const MEETING_TYPE_LABEL: Record<MeetingType, string> = { GROUP: 'Group', ONE_TO_ONE: 'One-to-One' };

export const PARTICIPATION_LABEL: Record<ParticipationStatus, string> = { JOINED: 'Joined', NOT_JOINED: 'Not joined' };

/** Status badge; a SCHEDULED meeting on today's IST date reads "Today". */
export function MeetingStatusBadge({ status, isToday = false }: { status: MeetingStatus; isToday?: boolean }) {
  if (status === 'SCHEDULED' && isToday) return <Badge tone="amber">Today</Badge>;
  return <Badge tone={MEETING_STATUS_TONE[status] ?? 'gray'}>{MEETING_STATUS_LABEL[status] ?? status}</Badge>;
}

export function MeetingTypeBadge({ type }: { type: MeetingType }) {
  return type === 'ONE_TO_ONE' ? <Badge tone="brand">One-to-One</Badge> : <Badge>Group</Badge>;
}

/** Shown next to meetings created without real Zoom credentials. */
export function ZoomModeBadge({ mode }: { mode: ZoomMode }) {
  if (mode === 'ZOOM') return null;
  return (
    <Badge tone="amber" title="Created while Zoom was not configured: the join data is not a real Zoom meeting">
      {mode === 'TEST' ? 'Test' : 'Simulated'}
    </Badge>
  );
}

/** "84512345678" → "845 1234 5678" (Zoom's own grouping). */
export function formatMeetingNumber(n: string): string {
  const d = n.replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}`;
  if (d.length === 10) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

const istDate = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' });
const istTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });

/** IST date of an instant, e.g. "12 Dec 2026". */
export const formatIstDate = (iso: string | null | undefined) => (iso ? istDate.format(new Date(iso)) : '—');
/** IST time of an instant, e.g. "11:00 am". */
export const formatIstTime = (iso: string | null | undefined) => (iso ? istTime.format(new Date(iso)) : '—');
/** "12 Dec 2026, 11:00 am IST". */
export const formatIstDateTime = (iso: string | null | undefined) => (iso ? `${formatIstDate(iso)}, ${formatIstTime(iso)} IST` : '—');

/** 40 → "40 min", 60 → "1 h", 90 → "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/* ---- Added by FE-1 (Meetings page and form) ---- */

/** Meetings page ?app= value → app (anything else = the farmer tab). */
export const meetingAppOf = (param: string | null | undefined): MeetingApp => (param === 'distributor' ? 'DISTRIBUTOR' : 'FARMER');

/** "farmer" / "farmers", "distributor" / "distributors". */
export const MEETING_APP_NOUN: Record<MeetingApp, { one: string; many: string }> = {
  FARMER: { one: 'farmer', many: 'farmers' },
  DISTRIBUTOR: { one: 'distributor', many: 'distributors' },
};
/** 1 → "1 farmer", 3 → "3 farmers". */
export const countOf = (app: MeetingApp, n: number) => `${n} ${n === 1 ? MEETING_APP_NOUN[app].one : MEETING_APP_NOUN[app].many}`;

export type MeetingPeriod = 'UPCOMING' | 'PAST' | 'ALL';
export const MEETING_PERIODS: MeetingPeriod[] = ['UPCOMING', 'PAST', 'ALL'];
export const MEETING_PERIOD_LABEL: Record<MeetingPeriod, string> = { UPCOMING: 'Upcoming', PAST: 'Past', ALL: 'All' };

export const TITLE_MIN = 5;
export const TITLE_MAX = 100;

const istParts = (d: Date) => {
  const shifted = new Date(d.getTime() + 330 * 60_000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
};
/** Today's IST calendar date, YYYY-MM-DD. */
export const istToday = (now: Date = new Date()) => istParts(now).date;
/** The instant of an IST date (YYYY-MM-DD) and time (HH:mm). */
export const istInstant = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);

/** The from / to date message of the Meetings filters. */
export const MEETING_RANGE_MESSAGE = 'From must be on or before To.';

/** Toast when ?open=<meetingId> is followed without meetings:view. */
export const NO_MEETING_ACCESS = 'You do not have access to this meeting';
