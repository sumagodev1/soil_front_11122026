import { useEffect, useState, type FormEvent } from 'react';
import type { ActivityRemark, ActivityStatus, AlertStatus, AlertType, ScheduleActivityItem } from '@/api/schedules.api';
import { distributorsApi, officersApi } from '@/api/profiles.api';
import { cropsApi } from '@/api/crops.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { failure, FailureAlert, formatDay, type Failure } from '@/pages/profiles/farmer/farmerParts';

/** Shared bits of Schedule Monitoring and the Missed & Late Registration Queue (Admin Panel §6.4, build step 14). */

export const ACTIVITY_STATUSES: ActivityStatus[] = ['UPCOMING', 'DUE_TODAY', 'COMPLETED', 'MISSED'];
export const ACTIVITY_STATUS_LABEL: Record<ActivityStatus, string> = {
  UPCOMING: 'Upcoming',
  DUE_TODAY: 'Due today',
  COMPLETED: 'Completed',
  MISSED: 'Missed',
};
const ACTIVITY_STATUS_TONE: Record<ActivityStatus, BadgeTone> = { UPCOMING: 'gray', DUE_TODAY: 'blue', COMPLETED: 'green', MISSED: 'red' };

export const ALERT_TYPES: AlertType[] = ['MISSED_ACTIVITY', 'LATE_REGISTRATION', 'NO_SCHEDULE'];
export const ALERT_TYPE_LABEL: Record<AlertType, string> = {
  MISSED_ACTIVITY: 'Missed activity',
  LATE_REGISTRATION: 'Late registration',
  NO_SCHEDULE: 'No schedule',
};
const ALERT_TYPE_TONE: Record<AlertType, BadgeTone> = { MISSED_ACTIVITY: 'red', LATE_REGISTRATION: 'amber', NO_SCHEDULE: 'gray' };
export const ALERT_STATUSES: AlertStatus[] = ['OPEN', 'FOLLOWED_UP', 'CLOSED'];
export const ALERT_STATUS_LABEL: Record<AlertStatus, string> = { OPEN: 'Open', FOLLOWED_UP: 'Followed up', CLOSED: 'Closed' };
const ALERT_STATUS_TONE: Record<AlertStatus, BadgeTone> = { OPEN: 'red', FOLLOWED_UP: 'blue', CLOSED: 'gray' };

export const REMARK_MIN = 10;
export const REMARK_MAX = 500;

/** The activity's status plus its flags (missed before registration, completed late, superseded). */
export function ActivityStatusBadges({
  a,
}: {
  a: Pick<ScheduleActivityItem, 'status' | 'missedBeforeRegistration' | 'completedLate' | 'superseded' | 'windowEndDate' | 'dueDate'>;
}) {
  const windowHint = a.windowEndDate !== a.dueDate ? `Can be completed until ${formatDay(a.windowEndDate)}` : undefined;
  return (
    <span className="flex flex-wrap gap-1">
      <Badge tone={ACTIVITY_STATUS_TONE[a.status] ?? 'gray'} title={a.status === 'DUE_TODAY' ? windowHint : undefined}>
        {ACTIVITY_STATUS_LABEL[a.status] ?? a.status}
      </Badge>
      {a.status === 'MISSED' && a.missedBeforeRegistration && (
        <Badge tone="amber" title="The completion window had ended before the plantation was registered.">
          Missed before registration
        </Badge>
      )}
      {a.status === 'COMPLETED' && a.completedLate && (
        <Badge tone="amber" title="Submitted after the completion window; counted as missed in compliance.">
          Completed late
        </Badge>
      )}
      {a.superseded && (
        <Badge tone="gray" title="Replaced by a crop correction; kept as history and not counted.">
          Superseded
        </Badge>
      )}
    </span>
  );
}

export function AlertTypeBadge({ type }: { type: AlertType }) {
  return <Badge tone={ALERT_TYPE_TONE[type] ?? 'gray'}>{ALERT_TYPE_LABEL[type] ?? type}</Badge>;
}
export function AlertStatusBadge({ status }: { status: AlertStatus }) {
  return <Badge tone={ALERT_STATUS_TONE[status] ?? 'gray'}>{ALERT_STATUS_LABEL[status] ?? status}</Badge>;
}

/**
 * Toggle buttons for a multi-value filter kept as a comma list ("A,B"). `selected` empty means "All"
 * (the server default); the All button clears the choice.
 */
export function MultiToggle<V extends string>({
  label,
  values,
  labels,
  selected,
  onChange,
  allLabel = 'All',
}: {
  label: string;
  values: V[];
  labels: Record<V, string>;
  selected: V[];
  onChange: (next: V[]) => void;
  allLabel?: string;
}) {
  const btn = (on: boolean) =>
    cn('rounded-lg px-3 py-1.5 text-sm', on ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white');
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label={label}>
      <button type="button" aria-pressed={selected.length === 0} className={btn(selected.length === 0)} onClick={() => onChange([])}>
        {allLabel}
      </button>
      {values.map((v) => {
        const on = selected.includes(v);
        return (
          <button
            key={v}
            type="button"
            aria-pressed={on}
            className={btn(on)}
            onClick={() => onChange(on ? selected.filter((s) => s !== v) : values.filter((x) => x === v || selected.includes(x)))}
          >
            {labels[v]}
          </button>
        );
      })}
    </div>
  );
}

/** Parses a comma-list filter, keeping only known values in their canonical order. */
export const parseList = <V extends string>(raw: string | undefined, values: V[]): V[] => {
  const set = new Set((raw ?? '').split(','));
  return values.filter((v) => set.has(v));
};

/** True when both dates are set and `from` is after `to` (the server rejects such a list / export request). */
export const badRange = (from: string | undefined, to: string | undefined) => !!from && !!to && from > to;
export const BAD_RANGE_MESSAGE = 'From must be on or before to';

/** A from/to pair of calendar-date inputs ("Due from … to …"); an inverted pair shows a field error. */
export function DateRange({
  label,
  from,
  to,
  onChange,
}: {
  label: string;
  from: string | undefined;
  to: string | undefined;
  onChange: (key: 'from' | 'to', value: string) => void;
}) {
  const bad = badRange(from, to);
  const errorId = `${label.replace(/\W+/g, '-').toLowerCase()}-range-error`;
  const input = 'rounded-lg border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100';
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1" role="group" aria-label={label}>
      <label className="flex items-center gap-1.5 text-sm text-slate-600">
        {label} from
        <input
          type="date"
          value={from ?? ''}
          max={to || undefined}
          onChange={(e) => onChange('from', e.target.value)}
          className={cn(input, 'border-slate-300 focus:border-brand-500')}
        />
      </label>
      <label className="flex items-center gap-1.5 text-sm text-slate-600">
        to
        <input
          type="date"
          aria-label={`${label} to`}
          value={to ?? ''}
          min={from || undefined}
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errorId : undefined}
          onChange={(e) => onChange('to', e.target.value)}
          className={cn(input, bad ? 'border-red-400' : 'border-slate-300 focus:border-brand-500')}
        />
      </label>
      {bad && (
        <p id={errorId} role="alert" className="w-full text-xs text-red-600">
          {label}: {BAD_RANGE_MESSAGE.toLowerCase()}
        </p>
      )}
    </div>
  );
}

/** Officer filter with "None (no officer)"; options need officers:list (the Select is hidden otherwise). */
export function OfficerFilter({ value, onChange, enabled }: { value: string; onChange: (v: string) => void; enabled: boolean }) {
  const officers = useAsync(() => officersApi.options(), [], enabled);
  if (!enabled) return null;
  return (
    <Select
      searchable
      className="w-44"
      aria-label="Officer"
      placeholder="All officers"
      options={[
        { value: 'none', label: 'None (no officer)' },
        ...(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
        // Keep a chosen officer selectable while the options load.
        ...(value && value !== 'none' && !officers.data?.some((o) => o.id === value) ? [{ value, label: 'Chosen officer' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Distributor filter with "None (no distributor)"; needs distributors:list. */
export function DistributorFilter({ value, onChange, enabled }: { value: string; onChange: (v: string) => void; enabled: boolean }) {
  const distributors = useAsync(() => distributorsApi.options(), [], enabled);
  if (!enabled) return null;
  return (
    <Select
      searchable
      className="w-48"
      aria-label="Distributor"
      placeholder="All distributors"
      options={[
        { value: 'none', label: 'None (no distributor)' },
        ...(distributors.data ?? []).map((d) => ({ value: d.id, label: `${d.businessName} (${d.code})` })),
        ...(value && value !== 'none' && !distributors.data?.some((d) => d.id === value) ? [{ value, label: 'Chosen distributor' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Crop filter; needs crops:list. */
export function CropFilter({ value, onChange, enabled }: { value: string; onChange: (v: string) => void; enabled: boolean }) {
  const crops = useAsync(() => cropsApi.list(), [], enabled);
  if (!enabled) return null;
  return (
    <Select
      searchable
      className="w-40"
      aria-label="Crop"
      placeholder="All crops"
      options={[
        ...(crops.data ?? []).map((c) => ({ value: c.id, label: c.isActive ? c.name : `${c.name} (inactive)` })),
        ...(value && !crops.data?.some((c) => c.id === value) ? [{ value, label: 'Chosen crop' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Today in India as YYYYMMDD, for export file names. */
export const istStamp = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10).replace(/-/g, '');

/** Hands CSV text to the browser as a file (with a BOM, so Excel reads Marathi/Hindi names). */
export function downloadCsv(text: string, name: string) {
  const blob = new Blob([text.startsWith('﻿') ? text : `﻿${text}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Follow-up remarks, oldest first. Never shown to the farmer. */
export function RemarkThread({ remarks }: { remarks: ActivityRemark[] }) {
  if (!remarks.length) return <p className="text-sm text-slate-500">No follow-up remarks yet.</p>;
  return (
    <ol className="space-y-3" aria-label="Remarks">
      {remarks.map((r) => (
        <li key={r.id} className="border-l-2 border-slate-200 pl-3">
          <p className="text-sm whitespace-pre-line text-slate-800">{r.body}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {formatDateTime(r.createdAt)} · {r.author?.name ?? 'Unknown'} {r.authorKind === 'OFFICER' ? '(Officer)' : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}

/** Checks a remark's length; returns the message to show, or null. */
export function remarkError(body: string): string | null {
  const t = body.trim();
  if (t.length < REMARK_MIN) return `Remark: at least ${REMARK_MIN} characters`;
  if (t.length > REMARK_MAX) return `Remark: at most ${REMARK_MAX} characters`;
  return null;
}

/**
 * "Add remark" form: 10–500 characters (trimmed). `onSubmit` posts it; a server error is shown
 * (with Reload on 409). `resetKey` clears the form when another record is opened. Pass `value` /
 * `onValueChange` to keep the draft in the parent (it then survives the form being unmounted, and the
 * parent clears it when another record opens).
 */
export function RemarkForm({
  onSubmit,
  onReload,
  resetKey,
  label = 'Follow-up remark',
  value,
  onValueChange,
}: {
  onSubmit: (body: string) => Promise<unknown>;
  onReload: () => void;
  resetKey: string | null;
  label?: string;
  value?: string;
  onValueChange?: (value: string) => void;
}) {
  const [innerBody, setInnerBody] = useState('');
  const body = value !== undefined && onValueChange ? value : innerBody;
  const setBody = value !== undefined && onValueChange ? onValueChange : setInnerBody;
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    // A controlled draft is the parent's to clear (this also runs when the form mounts again).
    setInnerBody('');
    setError(null);
    setServer(null);
  }, [resetKey]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const err = remarkError(body);
    setError(err);
    setServer(null);
    if (err) return;
    setSaving(true);
    try {
      await onSubmit(body.trim());
      setBody('');
    } catch (ex) {
      const f = failure(ex);
      setServer(f);
      if (f.fields['body.body']) setError(f.fields['body.body']);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="space-y-2" onSubmit={submit} noValidate>
      <TextArea
        label={label}
        required
        rows={3}
        maxLength={REMARK_MAX}
        value={body}
        error={error ?? undefined}
        hint={`${REMARK_MIN}–${REMARK_MAX} characters. Never shown to the farmer.`}
        onChange={(e) => setBody(e.target.value)}
      />
      <FailureAlert error={server} onReload={onReload} />
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Add remark
        </Button>
      </div>
    </form>
  );
}
