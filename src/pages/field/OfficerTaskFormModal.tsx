import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileText, Paperclip, Users, X } from 'lucide-react';
import { errorMessage, toApiError, type ApiError } from '@/api/errors';
import { uploadFile } from '@/api/notifications.api';
import {
  officerTasksApi,
  type AdminOfficerTaskDetail,
  type OfficerCandidate,
  type OfficerTaskAudience,
  type OfficerTaskAudiencePreview,
  type OfficerTaskInput,
  type OfficerTaskOptions,
} from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { fileSize } from './officerTaskParts';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_TYPES_MESSAGE,
  endTimeError,
  isoToLocalInput,
  istToday,
  localInputToIso,
  OFFICER_TASK_MAX_ATTACHMENTS,
  OPEN_OFFICER_STATUSES,
  TEXT_MAX,
  TITLE_MAX,
  TITLE_MIN,
} from './taskParts';

/**
 * Create / Edit an Officer task (A08). STUB with FIXED props (step 18a contract); owner FE-2.
 * `task` null = create (audience: selected officers, or Position / District filters); otherwise edit that copy (admin
 * tasks that are still open only). `onSaved` is called after a successful save.
 */
export interface OfficerTaskFormModalProps {
  open: boolean;
  task: AdminOfficerTaskDetail | null;
  onClose(): void;
  onSaved(): void;
}

type Field = 'title' | 'description' | 'startAt' | 'endAt' | 'priorityId' | 'categoryId' | 'attachmentFileKeys' | 'audience';
type Errors = Partial<Record<Field, string>>;
const FIELDS: Field[] = ['title', 'description', 'startAt', 'endAt', 'priorityId', 'categoryId', 'attachmentFileKeys', 'audience'];

type Attachment = { fileKey: string; fileName: string; sizeBytes: number | null };

interface AudienceDraft {
  mode: 'SELECTED' | 'FILTERED';
  officers: OfficerCandidate[];
  designationIds: string[];
  districtIds: string[];
}

interface Draft {
  title: string;
  description: string;
  start: string;
  end: string;
  priorityId: string;
  categoryId: string;
  attachments: Attachment[];
  audience: AudienceDraft;
}

const emptyAudience = (): AudienceDraft => ({ mode: 'SELECTED', officers: [], designationIds: [], districtIds: [] });

function draftOf(task: AdminOfficerTaskDetail | null): Draft {
  if (!task)
    return { title: '', description: '', start: '', end: '', priorityId: '', categoryId: '', attachments: [], audience: emptyAudience() };
  return {
    title: task.title,
    description: task.description,
    start: isoToLocalInput(task.startAt),
    end: isoToLocalInput(task.endAt),
    priorityId: task.priority.id,
    categoryId: task.category.id,
    attachments: task.attachments.map((a) => ({ fileKey: a.fileKey, fileName: a.fileName, sizeBytes: a.sizeBytes })),
    audience: emptyAudience(),
  };
}

function toAudience(a: AudienceDraft): OfficerTaskAudience {
  return a.mode === 'SELECTED'
    ? { mode: 'SELECTED', officerIds: a.officers.map((o) => o.id) }
    : { mode: 'FILTERED', designationIds: a.designationIds, districtIds: a.districtIds };
}

function audienceError(a: AudienceDraft): string | null {
  if (a.mode === 'SELECTED' && !a.officers.length) return 'Choose at least one officer.';
  if (a.mode === 'FILTERED' && !a.designationIds.length && !a.districtIds.length) return 'Choose a position or a district.';
  return null;
}

/** Server field (body.title, body.audience.officerIds.0, body.attachmentFileKeys.2 …) → form field. */
function fieldOf(key: string): Field | null {
  const top = key.replace(/^body\./, '').split(/[.[]/)[0] as Field;
  return FIELDS.includes(top) ? top : null;
}

const hasAcceptedExtension = (name: string) => {
  const ext = name.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
  return !!ext && ATTACHMENT_ACCEPT.split(',').includes(ext);
};

/** Same date-time to the minute (a datetime-local input has no seconds). */
const sameMinute = (a: string | null, b: string) => !!a && Math.floor(Date.parse(a) / 60_000) === Math.floor(Date.parse(b) / 60_000);

const PREVIEW_DEBOUNCE_MS = 300;
const SEARCH_DEBOUNCE_MS = 300;

/** "N officers · M with app login" for the chosen audience (300 ms after the last change). */
function useAudiencePreview(audience: AudienceDraft, enabled: boolean) {
  const complete = enabled && !audienceError(audience);
  const value = toAudience(audience);
  const key = JSON.stringify(value);
  const [preview, setPreview] = useState<OfficerTaskAudiencePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    setPreview(null);
    setError(null);
    setLoading(false);
    if (!complete) return;
    let stale = false;
    setLoading(true);
    const t = setTimeout(() => {
      officerTasksApi
        .previewAudience(value)
        .then((p) => !stale && setPreview(p))
        .catch((err) => !stale && setError(toApiError(err).message))
        .finally(() => !stale && setLoading(false));
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // `key` stands for the audience.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, complete]);
  return { preview, error, loading };
}

/** Selected officers (searchable list with position / district filters) or "By Position / District". */
function AudienceField({
  value,
  onChange,
  options,
  error,
  preview,
}: {
  value: AudienceDraft;
  onChange(next: AudienceDraft): void;
  options: OfficerTaskOptions | null;
  error?: string;
  preview: ReturnType<typeof useAudiencePreview>;
}) {
  const set = (patch: Partial<AudienceDraft>) => onChange({ ...value, ...patch });
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [districtId, setDistrictId] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [search]);
  const candidates = useAsync(
    () =>
      officerTasksApi.officers({
        ...(query ? { search: query } : {}),
        ...(designationId ? { designationId } : {}),
        ...(districtId ? { districtId } : {}),
      }),
    [query, designationId, districtId],
    value.mode === 'SELECTED',
  );
  const chosen = new Set(value.officers.map((o) => o.id));
  const toggleOfficer = (o: OfficerCandidate, on: boolean) =>
    set({ officers: on ? [...value.officers, o] : value.officers.filter((x) => x.id !== o.id) });
  const toggleId = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));
  const shown = candidates.data ?? [];
  const allShownChosen = shown.length > 0 && shown.every((o) => chosen.has(o.id));
  const p = preview.preview;

  return (
    <fieldset className="space-y-3">
      <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', REQUIRED_MARK)}>Assign to</legend>
      <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Assign to">
        {(
          [
            ['SELECTED', 'Select officers'],
            ['FILTERED', 'By Position / District'],
          ] as const
        ).map(([mode, label]) => (
          <button
            key={mode}
            type="button"
            aria-pressed={value.mode === mode}
            onClick={() => set({ mode })}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm',
              value.mode === mode ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {value.mode === 'SELECTED' ? (
        <div className="space-y-2">
          {value.officers.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Selected officers">
              {value.officers.map((o) => (
                <li key={o.id} className="flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-xs text-brand-800">
                  {o.name} ({o.code})
                  <button
                    type="button"
                    className="rounded-full p-0.5 hover:bg-brand-100"
                    aria-label={`Remove ${o.name}`}
                    onClick={() => toggleOfficer(o, false)}
                  >
                    <X className="size-3" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <SearchInput className="w-full sm:w-56" value={search} onChange={setSearch} placeholder="Search officer name, code or mobile" />
            <Select
              className="w-40"
              aria-label="Officer position"
              placeholder="All positions"
              options={(options?.designations ?? []).map((d) => ({ value: d.id, label: d.name }))}
              value={designationId}
              onChange={(e) => setDesignationId(e.target.value)}
            />
            <Select
              className="w-44"
              aria-label="Officer district"
              placeholder="All districts"
              options={(options?.districts ?? []).map((d) => ({ value: d.id, label: d.path || d.name }))}
              value={districtId}
              onChange={(e) => setDistrictId(e.target.value)}
            />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200">
            {candidates.loading && !candidates.data ? (
              <p className="flex items-center gap-2 p-3 text-sm text-slate-500" role="status">
                <Spinner /> Loading officers…
              </p>
            ) : candidates.error ? (
              <p className="p-3 text-sm text-red-600">{candidates.error}</p>
            ) : shown.length === 0 ? (
              <p className="p-3 text-sm text-slate-500">No active officers match.</p>
            ) : (
              <>
                <div className="border-b border-slate-100 px-3 py-1.5">
                  <Checkbox
                    label={`Select all shown (${shown.length})`}
                    checked={allShownChosen}
                    onChange={(e) =>
                      set({
                        officers: e.target.checked
                          ? [...value.officers, ...shown.filter((o) => !chosen.has(o.id))]
                          : value.officers.filter((o) => !shown.some((s) => s.id === o.id)),
                      })
                    }
                  />
                </div>
                <ul aria-label="Officers">
                  {shown.map((o) => (
                    <li key={o.id} className="border-b border-slate-100 px-3 py-1.5 last:border-0">
                      <Checkbox
                        checked={chosen.has(o.id)}
                        onChange={(e) => toggleOfficer(o, e.target.checked)}
                        label={
                          <span className="text-sm">
                            <span className="font-medium text-slate-900">{o.name}</span>{' '}
                            <span className="font-mono text-xs text-slate-500">{o.code}</span>
                          </span>
                        }
                        description={[o.designation?.name, o.districts.map((d) => d.name).join(', '), `${o.openTasks} open task(s)`]
                          .filter(Boolean)
                          .join(' · ')}
                      />
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div role="group" aria-label="Positions">
            <p className="mb-1 text-sm font-medium text-slate-700">Positions</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {(options?.designations ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">{options ? 'No positions.' : 'Loading…'}</p>
              ) : (
                options!.designations.map((d) => (
                  <Checkbox
                    key={d.id}
                    label={d.name}
                    checked={value.designationIds.includes(d.id)}
                    onChange={(e) => set({ designationIds: toggleId(value.designationIds, d.id, e.target.checked) })}
                  />
                ))
              )}
            </div>
          </div>
          <div role="group" aria-label="Districts">
            <p className="mb-1 text-sm font-medium text-slate-700">Districts</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {(options?.districts ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">{options ? 'No districts.' : 'Loading…'}</p>
              ) : (
                options!.districts.map((d) => (
                  <Checkbox
                    key={d.id}
                    label={d.path || d.name}
                    checked={value.districtIds.includes(d.id)}
                    onChange={(e) => set({ districtIds: toggleId(value.districtIds, d.id, e.target.checked) })}
                  />
                ))
              )}
            </div>
          </div>
          <p className="text-xs text-slate-500 sm:col-span-2">
            Active officers with a chosen position and covering a chosen district get a copy (both filters apply when both are chosen).
          </p>
        </div>
      )}

      <div aria-live="polite">
        {preview.loading ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Spinner /> Counting officers…
          </p>
        ) : p ? (
          <div className="space-y-1">
            <p className="flex items-center gap-2 text-sm text-slate-700">
              <Users className="size-4 text-brand-600" aria-hidden />
              <span>
                <strong>
                  {p.matched} officer{p.matched === 1 ? '' : 's'}
                </strong>{' '}
                · {p.reachable} with app login
              </span>
            </p>
            {p.matched === 0 && <p className="text-sm text-red-600">No active officers match this audience.</p>}
            {p.matched > p.max && (
              <p className="text-sm text-red-600">
                This audience has {p.matched} officers. Narrow it to {p.max} or fewer.
              </p>
            )}
          </div>
        ) : preview.error ? (
          <p className="text-sm text-red-600">{preview.error}</p>
        ) : null}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </fieldset>
  );
}

/**
 * Create / edit an Officer task (Admin Panel A08): title, description, start / end (IST), priority, category,
 * attachments (≤ 5, TASK_ATTACHMENT) and — on create — the officers (selected, or by Position / District, with a live
 * count). Edit changes this copy only (admin tasks that are still open); a stale edit (409) offers Reload.
 */
export function OfficerTaskFormModal({ open, task, onClose, onSaved }: OfficerTaskFormModalProps) {
  /** The task being edited (replaced by Reload after a stale-edit 409). */
  const [base, setBase] = useState<AdminOfficerTaskDetail | null>(task);
  const editing = !!base;
  const options = useAsync(() => officerTasksApi.options(), [], open);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [staleError, setStaleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [uploading, setUploading] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = useAudiencePreview(draft.audience, open && !editing);

  const resetKey = `${open}|${task?.id ?? ''}|${task?.updatedAt ?? ''}`;
  useEffect(() => {
    if (!open) return;
    setBase(task);
    setDraft(draftOf(task));
    setErrors({});
    setFormError(null);
    setStaleError(null);
    setSaving(false);
    setUploading(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K], field?: Field) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (field && errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  /** Why this task cannot be edited here, or null. */
  const locked = !base
    ? null
    : base.source !== 'ADMIN_ASSIGNED'
      ? 'Officer-created tasks are view-only.'
      : !OPEN_OFFICER_STATUSES.includes(base.status)
        ? 'A completed or cancelled task cannot be edited.'
        : null;

  function validate(): Errors {
    const e: Errors = {};
    const title = draft.title.trim();
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) e.title = `Enter a title (${TITLE_MIN}–${TITLE_MAX} characters).`;
    const description = draft.description.trim();
    if (!description) e.description = 'Enter a description.';
    else if (description.length > TEXT_MAX) e.description = `Description can be at most ${TEXT_MAX} characters.`;
    const startIso = localInputToIso(draft.start);
    const endIso = localInputToIso(draft.end);
    const startChanged = !base || !sameMinute(startIso, base.startAt);
    const endChanged = !base || !sameMinute(endIso, base.endAt);
    if (!startIso) e.startAt = 'Choose the start date and time.';
    else if (startChanged && istToday(new Date(startIso)) < istToday()) e.startAt = 'Start date cannot be before today.';
    // The "not in the past" rule applies on edit only when the end time changes (server rule).
    const endErr = endTimeError(startIso, endIso, endChanged ? new Date() : new Date(0));
    if (endErr) e.endAt = endErr;
    if (!draft.priorityId) e.priorityId = 'Choose a priority.';
    if (!draft.categoryId) e.categoryId = 'Choose a category.';
    if (draft.attachments.length > OFFICER_TASK_MAX_ATTACHMENTS)
      e.attachmentFileKeys = `Attach up to ${OFFICER_TASK_MAX_ATTACHMENTS} files.`;
    if (!base) {
      const a = audienceError(draft.audience);
      if (a) e.audience = a;
    }
    return e;
  }

  function input(): OfficerTaskInput {
    const startIso = localInputToIso(draft.start)!;
    const endIso = localInputToIso(draft.end)!;
    return {
      title: draft.title.trim(),
      description: draft.description.trim(),
      // An unchanged time is sent as stored (the input drops seconds), so the server sees no change.
      startAt: base && sameMinute(startIso, base.startAt) ? base.startAt : startIso,
      endAt: base && sameMinute(endIso, base.endAt) ? base.endAt : endIso,
      priorityId: draft.priorityId,
      categoryId: draft.categoryId,
      attachmentFileKeys: draft.attachments.map((a) => a.fileKey),
    };
  }

  function handleError(e: ApiError) {
    if (e.status === 409 && editing) {
      setStaleError(e.message);
      return;
    }
    if (e.status === 422 || e.status === 400) {
      const mapped: Errors = {};
      let unmapped: string | null = null;
      for (const [k, msg] of Object.entries(e.fieldErrors)) {
        const field = fieldOf(k);
        if (field && !mapped[field]) mapped[field] = msg;
        else if (!field && !unmapped) unmapped = msg;
      }
      if (Object.keys(mapped).length) {
        setErrors(mapped);
        if (unmapped) setFormError(unmapped);
        return;
      }
    }
    setFormError(e.message);
  }

  const p = preview.preview;
  const audienceBlocked = !editing && !!p && (p.matched === 0 || p.matched > p.max);

  async function save() {
    setFormError(null);
    setStaleError(null);
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean) || audienceBlocked || locked) return;
    setSaving(true);
    try {
      if (base) {
        await officerTasksApi.update(base.id, { ...input(), expectedUpdatedAt: base.updatedAt });
        toast.success('Task updated.');
      } else {
        const r = await officerTasksApi.create({ ...input(), audience: toAudience(draft.audience) });
        toast.success(`Task assigned to ${r.created} officer${r.created === 1 ? '' : 's'}.`);
      }
      onClose();
      onSaved();
    } catch (err) {
      handleError(toApiError(err));
    } finally {
      setSaving(false);
    }
  }

  async function reload() {
    if (!base) return;
    setReloading(true);
    try {
      const fresh = await officerTasksApi.get(base.id);
      setBase(fresh);
      setDraft(draftOf(fresh));
      setErrors({});
      setStaleError(null);
      setFormError(null);
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setReloading(false);
    }
  }

  async function addFiles(list: FileList | null) {
    const files = [...(list ?? [])];
    if (fileInput.current) fileInput.current.value = '';
    if (!files.length) return;
    if (files.some((f) => !hasAcceptedExtension(f.name))) {
      setErrors((x) => ({ ...x, attachmentFileKeys: ATTACHMENT_TYPES_MESSAGE }));
      return;
    }
    if (draft.attachments.length + files.length > OFFICER_TASK_MAX_ATTACHMENTS) {
      setErrors((x) => ({ ...x, attachmentFileKeys: `Attach up to ${OFFICER_TASK_MAX_ATTACHMENTS} files.` }));
      return;
    }
    setErrors((x) => ({ ...x, attachmentFileKeys: undefined }));
    setUploading((n) => n + files.length);
    for (const file of files) {
      try {
        const fileKey = await uploadFile('TASK_ATTACHMENT', file);
        setDraft((d) => ({ ...d, attachments: [...d.attachments, { fileKey, fileName: file.name, sizeBytes: file.size }] }));
      } catch (err) {
        setErrors((x) => ({ ...x, attachmentFileKeys: `${file.name}: ${errorMessage(err)}` }));
      } finally {
        setUploading((n) => n - 1);
      }
    }
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    void save();
  }

  const formId = 'officer-task-form';
  const o = options.data;
  const refOptions = (list: { id: string; name: string }[] | undefined, current: { id: string; name: string } | null | undefined) => [
    ...(list ?? []).map((x) => ({ value: x.id, label: x.name })),
    ...(current && !list?.some((x) => x.id === current.id) ? [{ value: current.id, label: `${current.name} (inactive)` }] : []),
  ];
  const full = draft.attachments.length >= OFFICER_TASK_MAX_ATTACHMENTS;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving || reloading}
      size="lg"
      title={editing ? 'Edit officer task' : 'Create officer task'}
      description={
        editing
          ? `Changes apply to ${base!.officer.name}'s copy only. The officer is notified.`
          : 'Each chosen officer gets their own copy and a notification. Times are IST.'
      }
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} disabled={reloading || uploading > 0 || audienceBlocked || !!locked}>
            {editing ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={submit} className="space-y-4">
        {locked && <Alert tone="info">{locked}</Alert>}
        {staleError && (
          <Alert tone="error">
            <p>{staleError}</p>
            <Button type="button" variant="secondary" className="mt-2 px-2.5 py-1" loading={reloading} onClick={() => void reload()}>
              Reload
            </Button>
          </Alert>
        )}
        {formError && <Alert tone="error">{formError}</Alert>}
        {options.error && <Alert tone="error">Could not load priorities and categories: {options.error}</Alert>}

        <TextField
          label="Title"
          required
          value={draft.title}
          maxLength={TITLE_MAX}
          onChange={(e) => set('title', e.target.value, 'title')}
          error={errors.title}
          hint={`${draft.title.trim().length} / ${TITLE_MAX} (at least ${TITLE_MIN})`}
        />
        <TextArea
          label="Description"
          required
          rows={4}
          value={draft.description}
          maxLength={TEXT_MAX}
          onChange={(e) => set('description', e.target.value, 'description')}
          error={errors.description}
          hint={`${draft.description.trim().length} / ${TEXT_MAX}`}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Start date and time"
            required
            type="datetime-local"
            value={draft.start}
            onChange={(e) => set('start', e.target.value, 'startAt')}
            error={errors.startAt}
          />
          <TextField
            label="End date and time"
            required
            type="datetime-local"
            value={draft.end}
            min={draft.start || undefined}
            onChange={(e) => set('end', e.target.value, 'endAt')}
            error={errors.endAt}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Priority"
            required
            placeholder="Choose a priority"
            options={refOptions(o?.priorities, base?.priority)}
            value={draft.priorityId}
            onChange={(e) => set('priorityId', e.target.value, 'priorityId')}
            error={errors.priorityId}
          />
          <Select
            label="Category"
            required
            placeholder="Choose a category"
            options={refOptions(o?.categories, base?.category)}
            value={draft.categoryId}
            onChange={(e) => set('categoryId', e.target.value, 'categoryId')}
            error={errors.categoryId}
          />
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-slate-700">
            Attachments (optional, {draft.attachments.length} / {OFFICER_TASK_MAX_ATTACHMENTS})
          </p>
          {draft.attachments.length > 0 && (
            <ul className="mb-2 divide-y divide-slate-100 rounded-lg border border-slate-200" aria-label="Attachments">
              {draft.attachments.map((a) => (
                <li key={a.fileKey} className="flex items-center justify-between gap-2 px-3 py-1.5 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="size-4 shrink-0 text-slate-500" aria-hidden />
                    <span className="truncate">{a.fileName}</span>
                    {a.sizeBytes ? <span className="text-xs text-slate-500">{fileSize(a.sizeBytes)}</span> : null}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    className="px-2 py-1"
                    aria-label={`Remove ${a.fileName}`}
                    onClick={() =>
                      set(
                        'attachments',
                        draft.attachments.filter((x) => x.fileKey !== a.fileKey),
                        'attachmentFileKeys',
                      )
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <input
            ref={fileInput}
            type="file"
            multiple
            accept={ATTACHMENT_ACCEPT}
            className="sr-only"
            aria-label="Attachment files"
            tabIndex={-1}
            onChange={(e) => void addFiles(e.target.files)}
          />
          <Button
            type="button"
            variant="secondary"
            loading={uploading > 0}
            disabled={full}
            title={full ? `Attach up to ${OFFICER_TASK_MAX_ATTACHMENTS} files.` : undefined}
            onClick={() => fileInput.current?.click()}
          >
            <Paperclip className="size-4" /> Add files
          </Button>
          {errors.attachmentFileKeys ? (
            <p className="mt-1 text-xs text-red-600">{errors.attachmentFileKeys}</p>
          ) : (
            <p className="mt-1 text-xs text-slate-500">PDF, JPG, PNG, Word or Excel; size limit as in Settings → Uploads.</p>
          )}
        </div>

        {!editing && (
          <AudienceField
            value={draft.audience}
            onChange={(a) => set('audience', a, 'audience')}
            options={o}
            error={errors.audience}
            preview={preview}
          />
        )}
      </form>
    </Modal>
  );
}
