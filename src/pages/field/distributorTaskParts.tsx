import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { AlertTriangle, ExternalLink, Search, Users, X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import type { LocationLevel } from '@/api/locations.api';
import { distributorsApi, type AreaRef } from '@/api/profiles.api';
import {
  distributorTasksApi,
  type DistributorTaskAudience,
  type DistributorTaskAudiencePreview,
  type DistributorTaskCopyCounts,
  type LivePhoto,
  type NamedRef,
} from '@/api/tasks.api';
import { mapsUrl } from '@/api/verification.api';
import { Checkbox } from '@/components/common/Checkbox';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { formatDateTime } from '@/lib/format';
import { ImageThumb } from '@/pages/profiles/BusinessProfileParts';
import { AreaListPicker, LocationCascade } from '@/pages/profiles/ProfileParts';

/** Page-specific bits of the Distributor Tasks screens (DA22 / DA23, build step 18a, FE-1). */

/** Copy limit of one task (server rule; the preview also returns it). */
export const DISTRIBUTOR_TASK_MAX_COPIES = 2000;
const PICKER_PAGE = 20;
const DEBOUNCE_MS = 300;

/** A distributor chosen for a task (names kept for the chips; ids are sent). */
export interface PickedDistributor {
  id: string;
  code: string;
  businessName: string;
  tier: string | null;
}

/** The field a 422 detail belongs to: "body.audience.distributorIds.2" → "audience". */
export const fieldOf = (key: string) => key.replace(/^body\./, '').split('.')[0] ?? key;

/** "Pending 3 · Completed 2 · Completed Late 1 · Overdue 1 · Cancelled 0 · To review 1". */
export function countsTitle(c: DistributorTaskCopyCounts) {
  return [
    `Pending ${c.pending}`,
    `Overdue ${c.overdue}`,
    `Completed ${c.completed}`,
    `Completed Late ${c.completedLate}`,
    `Cancelled ${c.cancelled}`,
    `To review ${c.toReview}`,
  ].join(' · ');
}
/** Copies a cancel / edit / reminder still affects. */
export const openCopies = (c: DistributorTaskCopyCounts) => c.pending + c.overdue;
export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** A live-camera photo with where / when it was taken and a Google Maps link. */
export function LivePhotoView({ photo, alt }: { photo: LivePhoto; alt: string }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <ImageThumb fileKey={photo.fileKey} alt={alt} className="size-32" />
      <div className="space-y-1 text-sm text-slate-700">
        <p className="tabular-nums">
          {photo.latitude}, {photo.longitude} · ±{Math.round(photo.accuracyM)} m · {formatDateTime(photo.capturedAt)}
        </p>
        <a
          href={mapsUrl(photo.latitude, photo.longitude)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-0.5 text-brand-700 underline"
        >
          Open in Google Maps <ExternalLink className="size-3" aria-hidden />
        </a>
      </div>
    </div>
  );
}

/**
 * Village filter of the task list: a State → … → Village cascade; the chosen village shows as a chip
 * (clear it with ×). Needs locations:list (render it only then).
 */
export function VillageFilter({
  value,
  label,
  onChange,
}: {
  /** The chosen village id, or ''. */
  value: string;
  /** Its name when known (from the rows or the last pick). */
  label?: string | null;
  onChange(id: string, name: string | null): void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Village">
      {value ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-sm text-brand-800 ring-1 ring-brand-100">
          Village: {label || 'Chosen village'}
          <button
            type="button"
            aria-label="Clear village"
            onClick={() => onChange('', null)}
            className="rounded-full p-0.5 hover:bg-brand-100"
          >
            <X className="size-3.5" />
          </button>
        </span>
      ) : (
        <div className="min-w-72">
          <LocationCascade target="VILLAGE" resetOnPick onPick={(o) => onChange(o.id, o.name)} />
        </div>
      )}
    </div>
  );
}

/**
 * Searches ACTIVE distributors (GET /distributors?status=ACTIVE, distributors:list) by name, code or mobile,
 * 300 ms after typing stops, and keeps chips of the chosen ones. Keyboard: ArrowDown / ArrowUp move through
 * the results, Enter adds, Escape closes.
 */
export function DistributorMultiPicker({
  value,
  onChange,
  error,
}: {
  value: PickedDistributor[];
  onChange(next: PickedDistributor[]): void;
  error?: string;
}) {
  const listId = useId();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<PickedDistributor[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [active, setActive] = useState(-1);

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    setLoadError(null);
    distributorsApi
      .list(
        { page: 1, limit: PICKER_PAGE, status: 'ACTIVE', sortBy: 'businessName', sortOrder: 'asc', ...(search ? { search } : {}) },
        ctrl.signal,
      )
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setResults(r.data.map((d) => ({ id: d.id, code: d.code, businessName: d.businessName, tier: d.tier?.name ?? null })));
        setTotal(r.meta?.total ?? r.data.length);
        setActive(-1);
      })
      .catch((err) => !ctrl.signal.aborted && setLoadError(toApiError(err).message))
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
  }, [open, search]);

  const chosen = new Set(value.map((d) => d.id));
  const add = (d: PickedDistributor) => {
    if (!chosen.has(d.id)) onChange([...value, d]);
    setText('');
  };

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (open && active >= 0 && results[active]) add(results[active]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }
  const optionId = (i: number) => `${listId}-option-${i}`;

  return (
    <fieldset>
      <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', REQUIRED_MARK)}>Distributors</legend>
      <div
        className="mb-2 flex min-h-9 flex-wrap gap-1.5 rounded-lg border border-dashed border-slate-300 p-1.5"
        aria-label="Chosen distributors"
      >
        {value.length === 0 && <span className="px-1.5 py-1 text-sm text-slate-400">None chosen</span>}
        {value.map((d) => (
          <span
            key={d.id}
            className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-sm text-brand-800 ring-1 ring-brand-100"
          >
            {d.businessName} <span className="font-mono text-xs text-brand-700">{d.code}</span>
            <button
              type="button"
              aria-label={`Remove ${d.businessName}`}
              onClick={() => onChange(value.filter((x) => x.id !== d.id))}
              className="rounded-full p-0.5 hover:bg-brand-100"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          type="text"
          role="combobox"
          aria-label="Search active distributors"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined}
          autoComplete="off"
          maxLength={100}
          value={text}
          placeholder="Search by name, code or mobile"
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-3 pl-9 text-sm outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
        {open && (
          <div
            className="absolute left-0 z-30 mt-1 w-full rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200"
            // Keeps focus in the box while an option is clicked.
            onMouseDown={(e) => e.preventDefault()}
          >
            <ul id={listId} role="listbox" aria-label="Active distributors" aria-multiselectable className="max-h-60 overflow-y-auto">
              {results.map((d, i) => (
                <li
                  key={d.id}
                  id={optionId(i)}
                  role="option"
                  aria-selected={chosen.has(d.id)}
                  onClick={() => add(d)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'cursor-pointer px-3 py-1.5 text-sm text-slate-800',
                    i === active && 'bg-brand-50',
                    chosen.has(d.id) && 'font-semibold',
                  )}
                >
                  {d.businessName} ({d.code}){d.tier ? ` · ${d.tier}` : ''}
                </li>
              ))}
            </ul>
            {loading ? (
              <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500" role="status">
                <Spinner /> Searching…
              </p>
            ) : loadError ? (
              <p className="px-3 py-1.5 text-xs text-red-600" role="alert">
                {loadError}
              </p>
            ) : !results.length ? (
              <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
                No active distributors found.
              </p>
            ) : (
              total > results.length && (
                <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
                  Showing {results.length} of {total}. Type a name, code or mobile to narrow the list.
                </p>
              )
            )}
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">Only distributors with an active account can be given a task.</p>
    </fieldset>
  );
}

/** The audience as the form edits it. */
export interface TaskAudienceDraft {
  mode: DistributorTaskAudience['mode'];
  distributors: PickedDistributor[];
  tierIds: string[];
  level: LocationLevel;
  locations: AreaRef[];
}
const FILTER_LEVELS: LocationLevel[] = ['DIVISION', 'DISTRICT', 'TALUKA', 'VILLAGE'];
const LEVEL_NAME: Partial<Record<LocationLevel, string>> = {
  DIVISION: 'Division',
  DISTRICT: 'District',
  TALUKA: 'Taluka (Block)',
  VILLAGE: 'Village',
};

export const emptyTaskAudience = (mode: DistributorTaskAudience['mode']): TaskAudienceDraft => ({
  mode,
  distributors: [],
  tierIds: [],
  level: 'DIVISION',
  locations: [],
});

export function toTaskAudience(d: TaskAudienceDraft): DistributorTaskAudience {
  return d.mode === 'SELECTED'
    ? { mode: 'SELECTED', distributorIds: d.distributors.map((x) => x.id) }
    : { mode: 'FILTERED', tierIds: d.tierIds, locationIds: d.locations.map((l) => l.id) };
}

/** Client check mirroring the server (the match count is checked by the preview and the server). */
export function taskAudienceError(d: TaskAudienceDraft): string | null {
  if (d.mode === 'SELECTED') {
    if (!d.distributors.length) return 'Choose at least one distributor.';
    if (d.distributors.length > DISTRIBUTOR_TASK_MAX_COPIES)
      return `Choose ${DISTRIBUTOR_TASK_MAX_COPIES.toLocaleString('en-IN')} distributors or fewer.`;
    return null;
  }
  if (!d.tierIds.length && !d.locations.length) return 'Choose distributors or at least one filter.';
  return null;
}

/** Why the preview blocks Save (0 matched, or more than the copy limit), or null. */
export function previewBlock(p: DistributorTaskAudiencePreview | null): string | null {
  if (!p) return null;
  if (p.matched === 0) return 'No active distributors match this audience.';
  if (p.matched > p.max)
    return `This audience has ${p.matched.toLocaleString('en-IN')} distributors. Narrow it to ${p.max.toLocaleString('en-IN')} or fewer.`;
  return null;
}

/**
 * "Assign To" of a new task: Select distributors (chips) or By filters (Roles AND Division / District / Taluka /
 * Village: an assigned area overlaps one of them). Shows the live audience size (POST
 * /distributor-tasks/audience-preview, 300 ms after the last change); `onPreview` reports it (null while unknown).
 */
export function TaskAudienceField({
  value,
  onChange,
  tiers,
  canPickDistributors,
  canPickLocations,
  error,
  onPreview,
}: {
  value: TaskAudienceDraft;
  onChange(next: TaskAudienceDraft): void;
  /** Active roles (null while loading). */
  tiers: NamedRef[] | null;
  /** distributors:list (the distributor search). */
  canPickDistributors: boolean;
  /** locations:list (the area cascade). */
  canPickLocations: boolean;
  error?: string;
  onPreview(preview: DistributorTaskAudiencePreview | null): void;
}) {
  const set = (patch: Partial<TaskAudienceDraft>) => onChange({ ...value, ...patch });
  const complete = !taskAudienceError(value);
  const audience = toTaskAudience(value);
  const key = JSON.stringify(audience);

  const [preview, setPreview] = useState<DistributorTaskAudiencePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);
  const onPreviewRef = useRef(onPreview);
  onPreviewRef.current = onPreview;

  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    onPreviewRef.current(null);
    if (!complete) {
      setPreviewing(false);
      return;
    }
    let stale = false;
    setPreviewing(true);
    const t = setTimeout(() => {
      distributorTasksApi
        .previewAudience(audience)
        .then((p) => {
          if (stale) return;
          setPreview(p);
          onPreviewRef.current(p);
        })
        .catch((err) => !stale && setPreviewError(toApiError(err).message))
        .finally(() => !stale && setPreviewing(false));
    }, DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // `key` stands for the audience.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, complete]);

  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const blocked = previewBlock(preview);
  const modes: { value: DistributorTaskAudience['mode']; label: string }[] = [
    { value: 'SELECTED', label: 'Select distributors' },
    { value: 'FILTERED', label: 'By filters' },
  ];

  return (
    <div className="space-y-3">
      <div>
        <p className={cn('mb-1.5 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Assign to</p>
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Assign to">
          {modes.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={value.mode === m.value}
              onClick={() => set({ mode: m.value })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                value.mode === m.value ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {value.mode === 'SELECTED' &&
        (canPickDistributors ? (
          <DistributorMultiPicker value={value.distributors} onChange={(distributors) => set({ distributors })} />
        ) : (
          <p className="text-sm text-slate-500">You cannot search distributors. Use "By filters" instead.</p>
        ))}

      {value.mode === 'FILTERED' && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-slate-700">Roles</legend>
            {!tiers ? (
              <p className="text-sm text-slate-500">Loading roles…</p>
            ) : !tiers.length ? (
              <p className="text-sm text-slate-500">No active roles.</p>
            ) : (
              <div className="flex flex-wrap gap-4">
                {tiers.map((t) => (
                  <Checkbox
                    key={t.id}
                    label={t.name}
                    checked={value.tierIds.includes(t.id)}
                    onChange={(e) => set({ tierIds: toggle(value.tierIds, t.id, e.target.checked) })}
                  />
                ))}
              </div>
            )}
          </fieldset>
          {canPickLocations && (
            <>
              <Select
                searchable
                label="Area level"
                options={FILTER_LEVELS.map((l) => ({ value: l, label: LEVEL_NAME[l]! }))}
                value={value.level}
                onChange={(e) => set({ level: e.target.value as LocationLevel })}
              />
              <AreaListPicker
                label="Locations"
                level={value.level}
                value={value.locations}
                onChange={(locations) => set({ locations })}
                hint="Distributors whose assigned areas overlap any of these."
              />
            </>
          )}
          <p className="text-xs text-slate-500">Every chosen filter must match. Only active distributors get the task.</p>
        </div>
      )}

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}

      <div aria-live="polite" className="min-h-6">
        {preview ? (
          <div className="space-y-1.5">
            <p className="flex items-center gap-2 text-sm text-slate-700">
              <Users className="size-4 text-brand-600" aria-hidden />
              <span>
                <strong>{plural(preview.matched, 'distributor')}</strong> · {preview.reachable.toLocaleString('en-IN')} with app login
              </span>
            </p>
            {blocked && (
              <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                {blocked}
              </p>
            )}
          </div>
        ) : previewError ? (
          <p className="text-sm text-red-600">{previewError}</p>
        ) : previewing ? (
          <p className="text-sm text-slate-500">Counting the distributors…</p>
        ) : (
          <p className="text-sm text-slate-500">The number of distributors appears here.</p>
        )}
      </div>
    </div>
  );
}
