import { useEffect, useState, type FormEvent } from 'react';
import { toApiError, type ApiError } from '@/api/errors';
import {
  distributorTasksApi,
  type AdminDistributorTaskDetail,
  type DistributorTaskAudiencePreview,
  type DistributorTaskInput,
  type VillageRef,
} from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { LocationCascade } from '@/pages/profiles/ProfileParts';
import { dueTimeError, isoToLocalInput, localInputToIso, TEXT_MAX, TITLE_MAX, TITLE_MIN } from './taskParts';
import {
  emptyTaskAudience,
  fieldOf,
  plural,
  previewBlock,
  TaskAudienceField,
  taskAudienceError,
  toTaskAudience,
  type TaskAudienceDraft,
} from './distributorTaskParts';

/**
 * Create / Edit a Distributor task (DA22). STUB with FIXED props (step 18a contract); owner FE-1.
 * `task` null = create (with the audience: selected distributors, or Role / Division / Block / Village filters);
 * otherwise edit that task (no audience change). `onSaved` gets the task id.
 */
export interface DistributorTaskFormModalProps {
  open: boolean;
  task: AdminDistributorTaskDetail | null;
  onClose(): void;
  onSaved(taskId: string): void;
}

type Field = 'title' | 'taskTypeId' | 'instructions' | 'villageId' | 'dueAt' | 'audience';
type Errors = Partial<Record<Field, string>>;
const FIELDS: Field[] = ['title', 'taskTypeId', 'instructions', 'villageId', 'dueAt', 'audience'];

interface Draft {
  title: string;
  taskTypeId: string;
  instructions: string;
  village: VillageRef | null;
  /** "YYYY-MM-DDTHH:mm" (local time). */
  due: string;
  photoRequired: boolean;
  audience: TaskAudienceDraft;
}

const draftOf = (task: AdminDistributorTaskDetail | null, canPickDistributors: boolean): Draft => ({
  title: task?.title ?? '',
  taskTypeId: task?.taskType.id ?? '',
  instructions: task?.instructions ?? '',
  village: task?.village ?? null,
  due: isoToLocalInput(task?.dueAt),
  photoRequired: task?.photoRequired ?? false,
  audience: emptyTaskAudience(canPickDistributors ? 'SELECTED' : 'FILTERED'),
});

/**
 * Title (5–120), Task Type, Instructions (≤ 1000), optional Village (with locations:list), Due date & time (later
 * than now; on edit checked only when changed), Photo Required; on create the audience with its live size (0 or
 * more than the limit blocks Save). There is never a farmer on a task. Edit keeps the audience and changes the open
 * copies only; a stale task (409) offers Reload; the server's 422 messages are shown on their fields.
 */
export function DistributorTaskFormModal({ open, task, onClose, onSaved }: DistributorTaskFormModalProps) {
  const { can } = useCan();
  const canPickDistributors = can('distributors:list');
  const canPickLocations = can('locations:list');
  const options = useAsync(() => distributorTasksApi.options(), [], open);

  const [base, setBase] = useState<AdminDistributorTaskDetail | null>(task);
  const [draft, setDraft] = useState<Draft>(() => draftOf(task, canPickDistributors));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [staleError, setStaleError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [preview, setPreview] = useState<DistributorTaskAudiencePreview | null>(null);
  /** Choosing another village (the cascade is shown). */
  const [pickingVillage, setPickingVillage] = useState(false);

  useEffect(() => {
    if (!open) return;
    setBase(task);
    setDraft(draftOf(task, canPickDistributors));
    setErrors({});
    setFormError(null);
    setStaleError(null);
    setPreview(null);
    setPickingVillage(false);
    // A new dialog (open) or another task: start from its values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, task]);

  const editing = !!base;
  const set = <K extends keyof Draft>(key: K, value: Draft[K], field?: Field) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (field && errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const dueIso = localInputToIso(draft.due);
  const dueChanged = !base || isoToLocalInput(base.dueAt) !== draft.due;

  function validate(): Errors {
    const e: Errors = {};
    const title = draft.title.trim();
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) e.title = `Enter a title (${TITLE_MIN}–${TITLE_MAX} characters).`;
    if (!draft.taskTypeId) e.taskTypeId = 'Choose a task type.';
    const instructions = draft.instructions.trim();
    if (!instructions) e.instructions = 'Enter the instructions.';
    else if (instructions.length > TEXT_MAX) e.instructions = `Instructions can be at most ${TEXT_MAX} characters.`;
    if (dueChanged) {
      const due = dueTimeError(dueIso);
      if (due) e.dueAt = due;
    } else if (!dueIso) e.dueAt = 'Choose the due date and time.';
    if (!editing) {
      const a = taskAudienceError(draft.audience) ?? previewBlock(preview);
      if (a) e.audience = a;
    }
    return e;
  }

  function input(): DistributorTaskInput {
    return {
      title: draft.title.trim(),
      taskTypeId: draft.taskTypeId,
      instructions: draft.instructions.trim(),
      villageId: draft.village?.id ?? null,
      // An unchanged due time is sent as stored (the input has minute precision).
      dueAt: !dueChanged && base ? base.dueAt : dueIso!,
      photoRequired: draft.photoRequired,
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
        const f = fieldOf(k) as Field;
        if (FIELDS.includes(f)) {
          if (!mapped[f]) mapped[f] = msg;
        } else if (!unmapped) unmapped = msg;
      }
      if (Object.keys(mapped).length) {
        setErrors(mapped);
        if (unmapped) setFormError(unmapped);
        return;
      }
    }
    setFormError(e.message);
  }

  async function save(ev: FormEvent) {
    ev.preventDefault();
    setFormError(null);
    setStaleError(null);
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setSaving(true);
    try {
      if (base) {
        await distributorTasksApi.update(base.id, { ...input(), expectedUpdatedAt: base.updatedAt });
        toast.success('Task updated. Distributors with open copies are notified.');
        onClose();
        onSaved(base.id);
      } else {
        const r = await distributorTasksApi.create({ ...input(), audience: toTaskAudience(draft.audience) });
        toast.success(`Task assigned to ${plural(r.created, 'distributor')}.`);
        onClose();
        onSaved(r.taskId);
      }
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
      const fresh = await distributorTasksApi.get(base.id);
      setBase(fresh);
      setDraft(draftOf(fresh, canPickDistributors));
      setErrors({});
      setStaleError(null);
      setFormError(null);
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setReloading(false);
    }
  }

  const types = options.data?.taskTypes ?? [];
  const typeOptions = [
    ...types.map((t) => ({ value: t.id, label: t.name })),
    // A type that is no longer active stays selectable on edit.
    ...(draft.taskTypeId && !types.some((t) => t.id === draft.taskTypeId)
      ? [{ value: draft.taskTypeId, label: base?.taskType.id === draft.taskTypeId ? `${base.taskType.name} (inactive)` : 'Chosen type' }]
      : []),
  ];
  const formId = 'distributor-task-form';
  const blocked = !editing && !!previewBlock(preview);

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving || reloading}
      size="lg"
      title={editing ? 'Edit distributor task' : 'Create distributor task'}
      description={
        editing
          ? 'Changes apply to the copies that are still open (Pending or Overdue). Completed and cancelled copies keep their values.'
          : 'Each distributor in the audience gets their own copy of the task and a notification.'
      }
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={saving} disabled={reloading || blocked}>
            {editing ? 'Save changes' : 'Create task'}
          </Button>
        </>
      }
    >
      <form id={formId} noValidate onSubmit={save} className="space-y-4">
        {staleError && (
          <Alert tone="error">
            <p>{staleError}</p>
            <Button type="button" variant="secondary" className="mt-2 px-2.5 py-1" loading={reloading} onClick={() => void reload()}>
              Reload
            </Button>
          </Alert>
        )}
        {formError && <Alert tone="error">{formError}</Alert>}
        {options.error && <Alert tone="error">Could not load the task types: {options.error}</Alert>}

        <TextField
          label="Title"
          required
          value={draft.title}
          maxLength={TITLE_MAX}
          onChange={(e) => set('title', e.target.value, 'title')}
          error={errors.title}
          hint={`${draft.title.trim().length} / ${TITLE_MAX} (at least ${TITLE_MIN})`}
        />
        <Select
          label="Task type"
          required
          placeholder={options.loading ? 'Loading…' : 'Choose a task type'}
          options={typeOptions}
          value={draft.taskTypeId}
          onChange={(e) => set('taskTypeId', e.target.value, 'taskTypeId')}
          error={errors.taskTypeId}
        />
        <TextArea
          label="Instructions"
          required
          rows={4}
          value={draft.instructions}
          maxLength={TEXT_MAX}
          onChange={(e) => set('instructions', e.target.value, 'instructions')}
          error={errors.instructions}
          hint={`${draft.instructions.trim().length} / ${TEXT_MAX}`}
        />

        {(canPickLocations || draft.village) && (
          <fieldset>
            <legend className="mb-1.5 block text-sm font-medium text-slate-700">Village (optional)</legend>
            {draft.village && !pickingVillage ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-slate-900" title={draft.village.path}>
                  {draft.village.path || draft.village.name}
                </span>
                {canPickLocations && (
                  <Button type="button" variant="ghost" className="px-2 py-0.5" onClick={() => setPickingVillage(true)}>
                    Change
                  </Button>
                )}
                <Button type="button" variant="ghost" className="px-2 py-0.5" onClick={() => set('village', null, 'villageId')}>
                  Remove village
                </Button>
              </div>
            ) : (
              <div className="space-y-1">
                <LocationCascade
                  target="VILLAGE"
                  onPick={(o, path) => {
                    set('village', { id: o.id, name: o.name, path: path.join(', ') }, 'villageId');
                    setPickingVillage(false);
                  }}
                />
                {pickingVillage && (
                  <Button type="button" variant="ghost" className="px-2 py-0.5" onClick={() => setPickingVillage(false)}>
                    Keep {draft.village?.name}
                  </Button>
                )}
              </div>
            )}
            {errors.villageId ? (
              <p className="mt-1 text-xs text-red-600">{errors.villageId}</p>
            ) : (
              <p className="mt-1 text-xs text-slate-500">Where the work is to be done, if it is in one village.</p>
            )}
          </fieldset>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <TextField
            label="Due date and time"
            required
            type="datetime-local"
            value={draft.due}
            onChange={(e) => set('due', e.target.value, 'dueAt')}
            error={errors.dueAt}
            hint="IST. Must be later than now."
          />
          <div>
            <p className="mb-1 block text-sm font-medium text-slate-700">Photo required</p>
            <div className="flex items-center gap-2 py-2">
              <Switch label="Photo required" checked={draft.photoRequired} onChange={(v) => set('photoRequired', v)} />
              <span className="text-sm text-slate-600">
                {draft.photoRequired ? 'A live photo is required with the report' : 'Photo optional'}
              </span>
            </div>
          </div>
        </div>

        {!editing && (
          <TaskAudienceField
            value={draft.audience}
            onChange={(audience) => set('audience', audience, 'audience')}
            tiers={options.data?.tiers ?? (options.error ? [] : null)}
            canPickDistributors={canPickDistributors}
            canPickLocations={canPickLocations}
            error={errors.audience}
            onPreview={setPreview}
          />
        )}
        {editing && base && (
          <p className="text-sm text-slate-600">
            Assigned to: <span className="text-slate-900">{base.audienceLabel}</span>. The distributors cannot be changed; create another
            task for other distributors.
          </p>
        )}
      </form>
    </Modal>
  );
}
