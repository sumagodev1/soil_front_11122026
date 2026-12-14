import type { ReactNode } from 'react';
import { toApiError } from '@/api/errors';
import type { AssignmentSource, DocumentType, FarmerLanguage } from '@/api/farmerManagement.api';
import type { ActivityStatus, ScheduleActivityItem } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';

/** Shared bits of the farmer record page (Admin Panel §6.1, build step 13). */

export const LANGUAGE_LABEL: Record<FarmerLanguage, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi' };

export const SOURCE_LABEL: Record<AssignmentSource, string> = {
  CREATE: 'Set when added',
  EDIT: 'Profile edit',
  REASSIGN: 'Reassigned',
  BULK_ASSIGN: 'Bulk assign',
  OFFICER_DEACTIVATION: 'Officer deactivated',
  RESTORE: 'Restored',
  OTHER: 'Other',
  FARMER_APP: 'Farmer App',
};

export const DOCUMENT_LABEL: Record<DocumentType, string> = {
  SOIL_REPORT: 'Soil testing report',
  PRODUCT_BILL: 'Product bill',
  FARM_PHOTO: 'Farm / crop photo',
};

/** Files per upload and accepted types, per upload purpose (Dev Plan P:754-756). */
export const DOCUMENT_RULES: Record<DocumentType, { max: number; accept: string; hint: string }> = {
  SOIL_REPORT: { max: 5, accept: 'application/pdf,image/jpeg,image/png', hint: 'Up to 5 files: PDF, JPG or PNG.' },
  PRODUCT_BILL: { max: 10, accept: 'image/jpeg,image/png', hint: 'Up to 10 photos: JPG or PNG.' },
  FARM_PHOTO: { max: 10, accept: 'image/jpeg,image/png', hint: 'Up to 10 photos: JPG or PNG.' },
};

export type Failure = { message: string; conflict: boolean; fields: Record<string, string> };
export const failure = (err: unknown): Failure => {
  const e = toApiError(err);
  return { message: e.message, conflict: e.status === 409, fields: e.fieldErrors };
};

/** A server error; a 409 (changed meanwhile) offers a Reload. */
export function FailureAlert({ error, onReload }: { error: Failure | null; onReload: () => void }) {
  if (!error) return null;
  return (
    <Alert tone="error">
      {error.message}
      {error.conflict && (
        <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={onReload}>
          Reload
        </Button>
      )}
    </Alert>
  );
}

/** A small labelled figure. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-base font-semibold text-slate-900 tabular-nums">{value}</p>
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** YYYY-MM-DD in the browser's time zone (for date inputs' max). */
export const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/**
 * Today's date in India (IST, UTC+05:30, no daylight saving) as YYYY-MM-DD, whatever the browser's time zone.
 * Use it where the server checks a date against its IST "today" (e.g. the plantation date limit).
 */
export const todayIst = (now: number = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);

/** A calendar date "YYYY-MM-DD" shown without a time-zone shift. */
export const formatDay = (day: string | null | undefined) => {
  if (!day) return '—';
  const [y, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(y, m - 1, d));
};

/** "YYYY-MM-DD" plus `days` calendar days (no time-zone shift). */
export const addDays = (day: string, days: number) => {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + days));
  return t.toISOString().slice(0, 10);
};

/** Plantation activity status (UPCOMING / DUE_TODAY are worked out from today's IST date). */
export const ACTIVITY_STATUS: Record<ActivityStatus, { label: string; tone: BadgeTone }> = {
  UPCOMING: { label: 'Upcoming', tone: 'gray' },
  DUE_TODAY: { label: 'Due today', tone: 'amber' },
  COMPLETED: { label: 'Completed', tone: 'green' },
  MISSED: { label: 'Missed', tone: 'red' },
};

/** The status of one activity plus its flags (missed before registration, completed late, replaced by a correction). */
export function ActivityStatusBadges({ item }: { item: ScheduleActivityItem }) {
  const s = ACTIVITY_STATUS[item.status];
  return (
    <span className="flex flex-wrap items-center gap-1">
      {item.status === 'MISSED' && item.missedBeforeRegistration ? (
        <Badge tone="amber" title="The completion window had ended before the plantation was registered">
          Missed before registration
        </Badge>
      ) : (
        <Badge tone={s.tone}>{s.label}</Badge>
      )}
      {item.completedLate && (
        <Badge tone="amber" title="Completed after the completion window">
          Completed late
        </Badge>
      )}
      {item.superseded && <Badge title="Replaced by a crop correction; kept as history and not counted">Replaced</Badge>}
    </span>
  );
}

/** Compliance shown as "75%", or "—" when nothing is due yet. */
export const compliance = (percent: number | null) => (percent === null ? '—' : `${percent}%`);
