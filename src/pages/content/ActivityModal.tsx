import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { schedulesApi, type Activity, type FormField, type Schedule } from '@/api/crops.api';
import { toApiError } from '@/api/errors';
import { uploadFile } from '@/api/notifications.api';
import { productsApi } from '@/api/products.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { LabeledSwitch } from './ContentParts';

type FieldDraft = { label: string; type: FormField['type']; required: boolean; options: string };
const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'Marathi' },
  { code: 'hi', label: 'Hindi' },
] as const;

/** Add or edit an activity of a draft schedule. */
export function ActivityModal({
  schedule,
  activity,
  onClose,
  onSaved,
}: {
  schedule: Schedule;
  activity: Activity | 'new' | null;
  onClose: () => void;
  onSaved: (s: Schedule) => void;
}) {
  const editing = activity && activity !== 'new' ? activity : null;
  const products = useAsync(() => productsApi.list({ limit: 100, sortBy: 'name', sortOrder: 'asc' }).then((r) => r.data), [], !!activity);
  const [title, setTitle] = useState({ en: '', mr: '', hi: '' });
  const [instructions, setInstructions] = useState({ en: '', mr: '', hi: '' });
  const [dayOffset, setDayOffset] = useState('');
  const [window, setWindow] = useState('0');
  const [photoRequired, setPhotoRequired] = useState(false);
  const [attachmentKey, setAttachmentKey] = useState<string | null>(null);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [fields, setFields] = useState<FieldDraft[]>([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!activity) return;
    setTitle({ en: editing?.title.en ?? '', mr: editing?.title.mr ?? '', hi: editing?.title.hi ?? '' });
    setInstructions({ en: editing?.instructions.en ?? '', mr: editing?.instructions.mr ?? '', hi: editing?.instructions.hi ?? '' });
    setDayOffset(editing ? String(editing.dayOffset) : '');
    setWindow(editing ? String(editing.completionWindow) : '0');
    setPhotoRequired(editing?.photoRequired ?? false);
    setAttachmentKey(editing?.attachmentKey ?? null);
    setProductIds(editing?.productIds ?? []);
    setFields(
      (editing?.formFields ?? []).map((f) => ({
        label: f.label.en,
        type: f.type,
        required: f.required,
        options: (f.options ?? []).map((o) => o.label).join(', '),
      })),
    );
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activity]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const day = Number(dayOffset);
    const win = Number(window);
    if (title.en.trim().length < 3) return setError('Title (English): 3–120 characters');
    if (instructions.en.trim().length < 10) return setError('Instructions (English): 10–2,000 characters');
    for (const l of ['mr', 'hi'] as const) {
      if (title[l].trim() && title[l].trim().length < 3) return setError('Each title: at least 3 characters');
      if (instructions[l].trim() && instructions[l].trim().length < 10) return setError('Each instruction text: at least 10 characters');
    }
    if (dayOffset === '' || !Number.isInteger(day) || day < 0 || day > 1095) return setError('Day offset: a whole number 0–1,095');
    if (!Number.isInteger(win) || win < 0 || win > 365) return setError('Completion window: 0–365 days');
    const formFields: Omit<FormField, 'key'>[] = [];
    for (const f of fields) {
      if (!f.label.trim()) return setError('Every form field needs a label');
      const options = f.options
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean);
      if (f.type === 'DROPDOWN' && options.length < 2) return setError(`Dropdown "${f.label}" needs at least 2 options (comma-separated)`);
      formFields.push({
        label: { en: f.label.trim() },
        type: f.type,
        required: f.required,
        ...(f.type === 'DROPDOWN' ? { options: options.map((o) => ({ value: o, label: o })) } : {}),
      });
    }
    const opt = (v: string) => v.trim() || undefined;
    const body = {
      title: { en: title.en.trim(), mr: opt(title.mr), hi: opt(title.hi) },
      instructions: { en: instructions.en.trim(), mr: opt(instructions.mr), hi: opt(instructions.hi) },
      dayOffset: day,
      completionWindow: win,
      formFields: formFields as FormField[],
      photoRequired,
      attachmentKey,
      productIds,
    };
    setBusy(true);
    setError(null);
    try {
      const s = editing
        ? await schedulesApi.updateActivity(schedule.id, editing.id, body)
        : await schedulesApi.addActivity(schedule.id, body);
      toast.success(editing ? 'Activity updated' : 'Activity added');
      onSaved(s);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const setField = (i: number, patch: Partial<FieldDraft>) => setFields((x) => x.map((f, j) => (j === i ? { ...f, ...patch } : f)));
  return (
    <Modal
      open={!!activity}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={editing ? 'Edit activity' : `Add activity to ${schedule.crop.name} v${schedule.version}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="activity-form" loading={busy} disabled={uploading}>
            {editing ? 'Save' : 'Add activity'}
          </Button>
        </>
      }
    >
      <form id="activity-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-3 sm:grid-cols-3">
          {LANGS.map((l) => (
            <TextField
              key={l.code}
              label={`Title (${l.label}${l.code === 'en' ? '' : ', optional'})`}
              required={l.code === 'en'}
              value={title[l.code]}
              onChange={(e) => setTitle((t) => ({ ...t, [l.code]: e.target.value }))}
              maxLength={120}
            />
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {LANGS.map((l) => (
            <TextArea
              key={l.code}
              label={`Instructions (${l.label}${l.code === 'en' ? '' : ', optional'})`}
              required={l.code === 'en'}
              rows={4}
              value={instructions[l.code]}
              onChange={(e) => setInstructions((t) => ({ ...t, [l.code]: e.target.value }))}
              maxLength={2000}
            />
          ))}
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <TextField
            label="Day offset"
            required
            inputMode="numeric"
            value={dayOffset}
            onChange={(e) => setDayOffset(e.target.value)}
            hint="Days after plantation, 0–1,095"
          />
          <TextField
            label="Completion window (days)"
            inputMode="numeric"
            value={window}
            onChange={(e) => setWindow(e.target.value)}
            hint="Extra days after the due date"
          />
          <div className="pt-6">
            <LabeledSwitch label="Photo required" checked={photoRequired} onChange={setPhotoRequired} />
          </div>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-slate-700">Completion form fields</legend>
          {fields.map((f, i) => (
            <div key={i} className="flex flex-wrap items-end gap-2">
              <TextField
                className="w-56"
                label={`Field ${i + 1} label`}
                required
                value={f.label}
                onChange={(e) => setField(i, { label: e.target.value })}
                maxLength={60}
              />
              <Select
                className="w-36"
                label="Type"
                required
                options={[
                  { value: 'TEXT', label: 'Text' },
                  { value: 'NUMBER', label: 'Number' },
                  { value: 'DROPDOWN', label: 'Dropdown' },
                ]}
                value={f.type}
                onChange={(e) => setField(i, { type: e.target.value as FormField['type'] })}
              />
              {f.type === 'DROPDOWN' && (
                <TextField
                  className="w-64"
                  label="Options (comma-separated)"
                  required
                  value={f.options}
                  onChange={(e) => setField(i, { options: e.target.value })}
                />
              )}
              <div className="pb-2">
                <Checkbox label="Mandatory" checked={f.required} onChange={(e) => setField(i, { required: e.target.checked })} />
              </div>
              <Button variant="ghost" aria-label={`Remove field ${i + 1}`} onClick={() => setFields((x) => x.filter((_, j) => j !== i))}>
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          {fields.length < 10 && (
            <Button variant="ghost" onClick={() => setFields((x) => [...x, { label: '', type: 'TEXT', required: false, options: '' }])}>
              <Plus className="size-4" /> Add field
            </Button>
          )}
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium text-slate-700">Linked products</legend>
          <div className="flex max-h-32 flex-wrap gap-x-5 gap-y-1 overflow-y-auto">
            {(products.data ?? []).map((p) => (
              <Checkbox
                key={p.id}
                label={p.name}
                checked={productIds.includes(p.id)}
                onChange={(e) => setProductIds((x) => (e.target.checked ? [...x, p.id] : x.filter((y) => y !== p.id)))}
              />
            ))}
            {products.data && !products.data.length && <span className="text-sm text-slate-500">No products yet.</span>}
          </div>
        </fieldset>
        <div>
          <label htmlFor="activity-attachment" className="text-sm font-medium text-slate-700">
            Reference attachment (PDF / JPG / PNG, optional)
          </label>
          <input
            id="activity-attachment"
            type="file"
            accept="application/pdf,image/jpeg,image/png"
            className="mt-1 block w-full text-sm"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setUploading(true);
              try {
                setAttachmentKey(await uploadFile('SCHEDULE_ATTACHMENT', f));
              } catch (err) {
                setError(toApiError(err).message);
              } finally {
                setUploading(false);
              }
            }}
          />
          <p className="mt-1 text-xs text-slate-500">
            {uploading ? 'Uploading…' : attachmentKey ? 'Attached. ' : 'None'}
            {attachmentKey && !uploading && (
              <button type="button" className="underline" onClick={() => setAttachmentKey(null)}>
                Remove
              </button>
            )}
          </p>
        </div>
      </form>
    </Modal>
  );
}
