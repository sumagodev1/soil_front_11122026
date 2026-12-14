import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import {
  recognitionsApi,
  type RecognitionCategory,
  type RecognitionDetail,
  type RecognitionInput,
  type RecognitionPreview,
} from '@/api/officerOps.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { counter, lengthError } from './officerVisitParts';
import { AnnouncementCard } from './recognitionParts';
import {
  RECOGNITION_CATEGORIES,
  RECOGNITION_CATEGORY_LABEL,
  RECOGNITION_MAX_SELECTED,
  RECOGNITION_MESSAGE_MAX,
  RECOGNITION_MESSAGE_MIN,
  RECOGNITION_PERIOD_MAX,
  RECOGNITION_REWARD_MAX,
  RECOGNITION_TITLE_MAX,
  RECOGNITION_TITLE_MIN,
} from './visitParts';

/**
 * Send Recognition (recognitions:create): category, recognised officer, period, title, message, reward details, recipients (All active officers | Selected officers); Preview (POST /recognitions/preview) then Send (POST /recognitions).
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface RecognitionFormModalProps {
  open: boolean;
  onClose(): void;
  onSent(recognition: RecognitionDetail): void;
}

type FieldKey = 'category' | 'officerId' | 'period' | 'title' | 'message' | 'rewardDetails' | 'recipients';
type Errors = Partial<Record<FieldKey, string>>;

/** "body.recipients.officerIds.3" → recipients; "body.title" → title. */
function fieldOf(key: string): FieldKey | null {
  const name = key.replace(/^body\./, '').split('.')[0];
  return name && ['category', 'officerId', 'period', 'title', 'message', 'rewardDetails', 'recipients'].includes(name)
    ? (name as FieldKey)
    : null;
}

function mapFields(fields: Record<string, string>): Errors {
  const out: Errors = {};
  for (const [k, msg] of Object.entries(fields)) {
    const f = fieldOf(k);
    if (f && !out[f]) out[f] = msg;
  }
  return out;
}

/**
 * Send Recognition (A15): fill the form, Preview shows the announcement exactly as Officers will see it with the
 * recipient counts (nothing is saved), then Send after a confirmation. A sent recognition is never edited or deleted.
 * Server field errors bring the form back with the messages.
 */
export function RecognitionFormModal({ open, onClose, onSent }: RecognitionFormModalProps) {
  const officers = useAsync(() => recognitionsApi.officers(), [], open);
  const [category, setCategory] = useState<RecognitionCategory>('EMPLOYEE_OF_THE_MONTH');
  const [officerId, setOfficerId] = useState('');
  const [period, setPeriod] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [reward, setReward] = useState('');
  const [mode, setMode] = useState<'ALL' | 'SELECTED'>('ALL');
  const [selected, setSelected] = useState<string[]>([]);
  const [filter, setFilter] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [server, setServer] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ body: RecognitionInput; result: RecognitionPreview } | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCategory('EMPLOYEE_OF_THE_MONTH');
    setOfficerId('');
    setPeriod('');
    setTitle('');
    setMessage('');
    setReward('');
    setMode('ALL');
    setSelected([]);
    setFilter('');
    setErrors({});
    setServer(null);
    setPreview(null);
    setConfirming(false);
  }, [open]);

  const all = useMemo(() => officers.data ?? [], [officers.data]);
  const visible = useMemo(() => {
    const t = filter.trim().toLowerCase();
    if (!t) return all;
    return all.filter(
      (o) =>
        o.name.toLowerCase().includes(t) ||
        o.code.toLowerCase().includes(t) ||
        (o.designation?.name.toLowerCase().includes(t) ?? false) ||
        o.districts.some((d) => d.name.toLowerCase().includes(t)),
    );
  }, [all, filter]);

  function validate(): Errors {
    const e: Errors = {};
    if (!officerId) e.officerId = 'Choose the officer to recognise.';
    const p = lengthError('Period', period, 1, RECOGNITION_PERIOD_MAX);
    if (p) e.period = p;
    const t = lengthError('Title', title, RECOGNITION_TITLE_MIN, RECOGNITION_TITLE_MAX);
    if (t) e.title = t;
    const m = lengthError('Message', message, RECOGNITION_MESSAGE_MIN, RECOGNITION_MESSAGE_MAX);
    if (m) e.message = m;
    if (reward.trim().length > RECOGNITION_REWARD_MAX) e.rewardDetails = `Reward details: at most ${RECOGNITION_REWARD_MAX} characters.`;
    if (mode === 'SELECTED') {
      if (!selected.length) e.recipients = 'Choose at least one officer.';
      else if (selected.length > RECOGNITION_MAX_SELECTED) e.recipients = `Choose at most ${RECOGNITION_MAX_SELECTED} officers.`;
    }
    return e;
  }

  const body = (): RecognitionInput => ({
    category,
    officerId,
    period: period.trim(),
    title: title.trim(),
    message: message.trim(),
    rewardDetails: reward.trim() || null,
    recipients: mode === 'ALL' ? { mode: 'ALL' } : { mode: 'SELECTED', officerIds: selected },
  });

  async function showPreview(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setServer(null);
    if (Object.values(e).some(Boolean)) return;
    const input = body();
    setBusy(true);
    try {
      const result = await recognitionsApi.preview(input);
      setPreview({ body: input, result });
    } catch (ex) {
      const f = failure(ex);
      const mapped = mapFields(f.fields);
      if (Object.keys(mapped).length) setErrors(mapped);
      else setServer(f);
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!preview) return;
    try {
      const sent = await recognitionsApi.send(preview.body);
      toast.success('Recognition sent.');
      onSent(sent);
    } catch (ex) {
      const e = toApiError(ex);
      const mapped = mapFields(e.fieldErrors);
      if (!Object.keys(mapped).length) throw ex;
      // A rule failed (e.g. an officer was deactivated meanwhile): back to the form with the messages.
      setErrors(mapped);
      setPreview(null);
    }
  }

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const allVisibleOn = visible.length > 0 && visible.every((o) => selected.includes(o.id));
  const officerOptions = [
    ...all.map((o) => ({ value: o.id, label: `${o.name} (${o.code})${o.designation ? ` · ${o.designation.name}` : ''}` })),
    ...(officerId && !all.some((o) => o.id === officerId) ? [{ value: officerId, label: 'Chosen officer' }] : []),
  ];
  const p = preview?.result;

  return (
    <>
      <Modal
        open={open && !confirming}
        onClose={onClose}
        busy={busy}
        size="lg"
        title={preview ? 'Preview recognition' : 'Send Recognition'}
        description={
          preview ? 'This is how Officers will see the announcement.' : 'Recognise an officer and announce it in the Officer App.'
        }
        footer={
          preview ? (
            <>
              <Button variant="secondary" onClick={() => setPreview(null)}>
                Back to edit
              </Button>
              <Button onClick={() => setConfirming(true)} disabled={!p?.recipientCount}>
                Send
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" form="recognition-form" loading={busy}>
                Preview
              </Button>
            </>
          )
        }
      >
        {preview && p ? (
          <div className="space-y-4">
            <AnnouncementCard announcement={p.announcement} />
            <div className="text-sm text-slate-700" aria-label="Recipients summary">
              <p>
                <span className="font-semibold tabular-nums">{p.recipientCount}</span> active officer(s) receive the announcement.
              </p>
              <p className="text-xs text-slate-500">
                {p.reachable} with an app login get the notification; {p.withoutLogin} without a login see it when they get one.
              </p>
            </div>
            {!p.recipientCount && <Alert tone="error">No active officer would receive this announcement.</Alert>}
            <Alert tone="info">A sent recognition cannot be edited or deleted.</Alert>
          </div>
        ) : (
          <form id="recognition-form" className="space-y-4" onSubmit={showPreview} noValidate>
            <Select
              label="Category"
              required
              options={RECOGNITION_CATEGORIES.map((c) => ({ value: c, label: RECOGNITION_CATEGORY_LABEL[c] }))}
              value={category}
              error={errors.category}
              onChange={(e) => setCategory(e.target.value as RecognitionCategory)}
            />
            <div>
              <Select
                searchable
                label="Recognised officer"
                required
                placeholder={officers.loading ? 'Loading officers…' : 'Choose an active officer'}
                options={officerOptions}
                value={officerId}
                error={errors.officerId}
                onChange={(e) => setOfficerId(e.target.value)}
              />
              {officers.error && <p className="mt-1 text-xs text-red-600">{officers.error}</p>}
            </div>
            <TextField
              label="Period"
              required
              placeholder="e.g. November 2026"
              maxLength={RECOGNITION_PERIOD_MAX}
              value={period}
              error={errors.period}
              onChange={(e) => setPeriod(e.target.value)}
            />
            <TextField
              label="Title"
              required
              maxLength={RECOGNITION_TITLE_MAX}
              value={title}
              error={errors.title}
              hint={counter(title, RECOGNITION_TITLE_MAX, `At least ${RECOGNITION_TITLE_MIN} characters`)}
              onChange={(e) => setTitle(e.target.value)}
            />
            <TextArea
              label="Message"
              required
              rows={4}
              maxLength={RECOGNITION_MESSAGE_MAX}
              value={message}
              error={errors.message}
              hint={counter(message, RECOGNITION_MESSAGE_MAX, `At least ${RECOGNITION_MESSAGE_MIN} characters`)}
              onChange={(e) => setMessage(e.target.value)}
            />
            <TextArea
              label="Reward details (optional)"
              rows={2}
              maxLength={RECOGNITION_REWARD_MAX}
              value={reward}
              error={errors.rewardDetails}
              hint={counter(reward, RECOGNITION_REWARD_MAX, 'Information only')}
              onChange={(e) => setReward(e.target.value)}
            />

            <fieldset className="space-y-2">
              <legend className={cn('mb-1 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Recipients</legend>
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="recipients" checked={mode === 'ALL'} onChange={() => setMode('ALL')} />
                  All active officers
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" name="recipients" checked={mode === 'SELECTED'} onChange={() => setMode('SELECTED')} />
                  Selected officers
                </label>
              </div>
              {mode === 'SELECTED' && (
                <div className="space-y-2 rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="search"
                      value={filter}
                      onChange={(e) => setFilter(e.target.value)}
                      placeholder="Filter by name, code, position or district"
                      aria-label="Filter officers"
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      className="px-2 py-1"
                      disabled={!visible.length}
                      onClick={() =>
                        setSelected((s) =>
                          allVisibleOn
                            ? s.filter((id) => !visible.some((o) => o.id === id))
                            : [...new Set([...s, ...visible.map((o) => o.id)])],
                        )
                      }
                    >
                      {allVisibleOn ? 'Clear shown' : 'Select shown'}
                    </Button>
                  </div>
                  <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Officers">
                    {visible.map((o) => (
                      <li key={o.id}>
                        <Checkbox
                          label={`${o.name} (${o.code})`}
                          description={[o.designation?.name, o.districts.map((d) => d.name).join(', '), o.hasLogin ? null : 'no app login']
                            .filter(Boolean)
                            .join(' · ')}
                          checked={selected.includes(o.id)}
                          onChange={() => toggle(o.id)}
                        />
                      </li>
                    ))}
                    {!visible.length && <li className="text-sm text-slate-500">No officers match.</li>}
                  </ul>
                  <p className="text-xs text-slate-500">
                    {selected.length} selected (at most {RECOGNITION_MAX_SELECTED})
                  </p>
                </div>
              )}
              {errors.recipients && (
                <p className="text-xs text-red-600" role="alert">
                  {errors.recipients}
                </p>
              )}
            </fieldset>
            <FailureAlert error={server} onReload={() => setServer(null)} />
          </form>
        )}
      </Modal>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Send recognition?"
        tone="primary"
        confirmLabel="Send"
        message={
          <p>
            The announcement goes to {p?.recipientCount ?? 0} officer(s) in the Officer App. It cannot be edited or deleted after it is
            sent.
          </p>
        }
        onConfirm={send}
      />
    </>
  );
}
