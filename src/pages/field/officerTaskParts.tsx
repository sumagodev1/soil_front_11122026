import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileText } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { filesApi } from '@/api/notifications.api';
import type {
  LivePhoto,
  NamedRef,
  OfficerTaskCompletion,
  OfficerTaskStatus,
  TaskActorKind,
  TaskFile,
  TaskOfficerRef,
} from '@/api/tasks.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { formatDateTime } from '@/lib/format';
import { ImageThumb, MapLink } from '@/pages/profiles/BusinessProfileParts';
import { FailureAlert, failure, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { BAD_RANGE_MESSAGE } from '@/pages/schedules/scheduleParts';
import { istToday, LateBadge, OfficerTaskStatusBadge, REVIEW_MAX, ReviewStatusBadge } from './taskParts';

/**
 * Shared bits of the Officer Tasks, Officer Task Reports and Daily Work Reports screens (Admin Panel A08–A10, build
 * step 18a, FE-2). The shared, frozen helpers of both engineers are in taskParts.tsx.
 */

/** Labels of the officer task history events (OfficerTaskEvent.event). */
export const TASK_EVENT_LABEL: Record<string, string> = {
  CREATED: 'Created',
  EDITED: 'Edited',
  STARTED: 'Started',
  COMPLETED: 'Completed',
  OVERDUE: 'Became overdue',
  CANCELLED: 'Cancelled',
  REMINDED: 'Reminder sent',
  REASSIGNED: 'Reassigned',
  REVIEWED: 'Report reviewed',
};

export const ACTOR_LABEL: Record<TaskActorKind, string> = { ADMIN: 'Admin', OFFICER: 'Officer', SYSTEM: 'System' };

/** Status badge plus the Late badge (a late task that is not Completed Late / Overdue already says so). */
export function OfficerStatusBadges({ status, isLate }: { status: OfficerTaskStatus; isLate: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1">
      <OfficerTaskStatusBadge status={status} />
      {isLate && status !== 'COMPLETED_LATE' && status !== 'OVERDUE' && <LateBadge />}
    </span>
  );
}

/** "Name" with "OFF-000001 · Position" under it; deactivated / suspended officers are marked. */
export function OfficerCell({ officer }: { officer: TaskOfficerRef }) {
  return (
    <div className="min-w-36">
      <p className="font-medium text-slate-900">
        {officer.name}
        {officer.status !== 'ACTIVE' && (
          <span className="ml-1 align-middle">
            <Badge tone="gray">{officer.status === 'DEACTIVATED' ? 'Deactivated' : officer.status.toLowerCase()}</Badge>
          </span>
        )}
      </p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{officer.code}</span>
        {officer.designation ? ` · ${officer.designation.name}` : ''}
      </p>
    </div>
  );
}

/** A select of master values that keeps a chosen value visible while the options load (or after it was deactivated). */
export function RefSelect({
  label,
  placeholder,
  options,
  value,
  onChange,
  className = 'w-40',
  searchable,
}: {
  label: string;
  placeholder: string;
  options: NamedRef[] | null | undefined;
  value: string | undefined;
  onChange: (value: string) => void;
  className?: string;
  /** Show a search box (see Select); pass for record lists such as positions and categories. */
  searchable?: boolean;
}) {
  return (
    <Select
      searchable={searchable}
      className={className}
      aria-label={label}
      placeholder={placeholder}
      options={[
        ...(options ?? []).map((o) => ({ value: o.id, label: o.name })),
        ...(value && !options?.some((o) => o.id === value) ? [{ value, label: `Chosen ${label.toLowerCase()}` }] : []),
      ]}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Late filter values (query `late=true|false`). */
export const LATE_OPTIONS = [
  { value: 'true', label: 'Late only' },
  { value: 'false', label: 'On time only' },
];

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
/** "1.2 MB" / "34 KB". */
export const fileSize = (bytes: number | null | undefined) => (bytes == null ? '' : kb(bytes));

/** Files with an Open button each (opens a short-lived link in a new tab). */
export function TaskFileList({ files, label, empty }: { files: TaskFile[]; label: string; empty: string }) {
  const [error, setError] = useState<string | null>(null);
  if (!files.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <div>
      <ul className="divide-y divide-slate-100" aria-label={label}>
        {files.map((f) => (
          <li key={f.fileKey} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="flex min-w-0 items-center gap-2">
              <FileText className="size-4 shrink-0 text-slate-500" aria-hidden />
              <span className="truncate" title={f.fileName}>
                {f.fileName}
              </span>
              {f.sizeBytes ? <span className="text-xs text-slate-500">{fileSize(f.sizeBytes)}</span> : null}
            </span>
            <Button
              type="button"
              variant="ghost"
              className="px-2 py-1"
              aria-label={`Open ${f.fileName}`}
              onClick={() => {
                setError(null);
                filesApi.open(f.fileKey).catch((err) => setError(errorMessage(err)));
              }}
            >
              Open
            </Button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
}

/** "18.52, 73.85 · ±12 m · 10 Dec 2026, 10:30" for a live photo. */
export const photoCaption = (p: LivePhoto) =>
  `${p.latitude}, ${p.longitude} · ±${Math.round(p.accuracyM)} m · ${formatDateTime(p.capturedAt)}`;

/** Live-camera photos with where and when each was taken (and a Google Maps link). */
export function LivePhotoList({ photos, label = 'Photo' }: { photos: LivePhoto[]; label?: string }) {
  if (!photos.length) return <p className="text-sm text-slate-500">No photos.</p>;
  return (
    <ul className="flex flex-wrap gap-4" aria-label={`${label}s`}>
      {photos.map((p, i) => (
        <li key={p.fileKey} className="w-56 space-y-1 text-xs text-slate-600">
          <ImageThumb fileKey={p.fileKey} alt={`${label} ${i + 1}`} className="size-32" />
          <p className="tabular-nums">{photoCaption(p)}</p>
          <MapLink lat={p.latitude} lng={p.longitude} />
        </li>
      ))}
    </ul>
  );
}

/** A short summary of an officer's completion report (detail dialog; the full review is on Officer Task Reports). */
export function CompletionSummary({ completion: c, full }: { completion: OfficerTaskCompletion; full: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className="text-slate-500">Completed</span>
        <span className="text-slate-900">{formatDateTime(c.completedAt)}</span>
        {c.isLate && <Badge tone="blue">Completed Late</Badge>}
        <ReviewStatusBadge status={c.review.status} />
      </p>
      <p className="whitespace-pre-line text-slate-800">{c.completionRemarks}</p>
      {full ? (
        <>
          <LivePhotoList photos={c.photos} />
          <TaskFileList files={c.documents} label="Completion documents" empty="No documents." />
          {c.location && (
            <p>
              <span className="text-slate-500">Location: </span>
              {c.location.address ? `${c.location.address} · ` : ''}
              <MapLink lat={c.location.latitude} lng={c.location.longitude} />
            </p>
          )}
        </>
      ) : (
        <p className="text-xs text-slate-500">
          {c.photos.length} photo(s) · {c.documents.length} document(s){c.location ? ' · location shared' : ''}
        </p>
      )}
      {c.review.status === 'REVIEWED' && (
        <p className="text-xs text-slate-500">
          Reviewed {formatDateTime(c.review.at)}
          {c.review.by ? ` by ${c.review.by.name}` : ''}
          {c.review.remarks ? ` · ${c.review.remarks}` : ''}
        </p>
      )}
    </div>
  );
}

/**
 * Review Remarks (optional, ≤ 500 with a counter) + Mark Reviewed. `resetKey` clears the draft when another record
 * opens. A server error is shown (409 with Reload).
 */
export function ReviewForm({
  onSubmit,
  onReload,
  resetKey,
  note,
}: {
  onSubmit: (remarks: string) => Promise<unknown>;
  onReload: () => void;
  resetKey: string | null;
  note?: string;
}) {
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  useEffect(() => {
    setRemarks('');
    setError(null);
    setServer(null);
  }, [resetKey]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = remarks.trim();
    if (text.length > REVIEW_MAX) {
      setError(`Review remarks can be at most ${REVIEW_MAX} characters.`);
      return;
    }
    setError(null);
    setServer(null);
    setSaving(true);
    try {
      await onSubmit(text);
      if (live.current) setRemarks('');
    } catch (ex) {
      const f = failure(ex);
      if (!live.current) return;
      if (f.fields['body.remarks']) setError(f.fields['body.remarks']);
      else setServer(f);
    } finally {
      if (live.current) setSaving(false);
    }
  }

  return (
    <form className="space-y-2" onSubmit={submit} noValidate>
      <TextArea
        label="Review remarks (optional)"
        rows={3}
        maxLength={REVIEW_MAX}
        value={remarks}
        error={error ?? undefined}
        hint={`${remarks.trim().length} / ${REVIEW_MAX}${note ? `. ${note}` : ''}`}
        onChange={(e) => setRemarks(e.target.value)}
      />
      <FailureAlert error={server} onReload={onReload} />
      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Mark Reviewed
        </Button>
      </div>
    </form>
  );
}

/** Whole days between two IST dates "YYYY-MM-DD" (to − from). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** Longest Daily Work Report range (server rule). */
export const DAILY_MAX_DAYS = 31;

/** Client copy of the Daily Work Report date rules (from ≤ to, to ≤ today, ≤ 31 days); the message, or null. */
export function dailyRangeError(from: string, to: string, today: string = istToday()): string | null {
  if (!from || !to) return 'Choose both dates.';
  if (from > to) return BAD_RANGE_MESSAGE;
  if (to > today) return 'Reports are available for today and earlier dates.';
  if (daysBetween(from, to) + 1 > DAILY_MAX_DAYS) return `Choose a range of ${DAILY_MAX_DAYS} days or fewer.`;
  return null;
}
