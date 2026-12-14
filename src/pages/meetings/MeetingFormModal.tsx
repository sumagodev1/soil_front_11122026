import { useEffect, useRef, useState, type FormEvent } from 'react';
import { toApiError, type ApiError } from '@/api/errors';
import {
  MEETING_ERROR,
  meetingsApi,
  type MeetingApp,
  type MeetingAudience,
  type MeetingCandidate,
  type MeetingDetail,
  type MeetingInput,
  type MeetingsConfig,
  type MeetingType,
} from '@/api/meetings.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import {
  audienceDraftOf,
  audienceError,
  emptyAudience,
  MeetingAudienceField,
  toAudience,
  type AudienceDraft,
} from './MeetingAudienceField';
import { MeetingCandidatePicker } from './MeetingCandidatePicker';
import { countOf, formatDuration, istInstant, istToday, MEETING_APP_NOUN, MEETING_TYPE_LABEL, TITLE_MAX, TITLE_MIN } from './meetingParts';

/** Props are binding (FE-2 opens this modal from the farmer record). */
export interface MeetingFormModalProps {
  /** Open when true. */
  open: boolean;
  /** Which app the meeting is for (create); ignored when `meeting` is given (its app is used). */
  app: MeetingApp;
  /** Edit / reschedule this meeting; null / undefined = schedule a new one. */
  meeting?: MeetingDetail | null;
  /**
   * New One-to-One for this person (the farmer record's "Schedule one-to-one"): the form opens with type
   * One-to-One and this person selected (type and person still changeable).
   */
  presetParticipant?: MeetingCandidate | null;
  onClose(): void;
  /** Called with the saved meeting after a successful create / update (the modal closes itself first). */
  onSaved(meeting: MeetingDetail): void;
}

/** Used until GET /meetings/config answers (the server checks again). */
const FALLBACK: Pick<MeetingsConfig, 'maxDurationMinutes' | 'farmer' | 'distributor'> = {
  maxDurationMinutes: 40,
  farmer: {
    durations: [15, 30, 40],
    agendaMax: 500,
    hostMax: 60,
    joinWindowMinutes: 15,
    dayOfReminderTime: '08:00',
    beforeStartReminderMinutes: 60,
  },
  distributor: {
    minDurationMinutes: 5,
    agendaMax: 1000,
    hostMin: 2,
    hostMax: 100,
    joinWindowMinutes: 10,
    dayOfReminderTime: '08:00',
    beforeStartReminderMinutes: 15,
  },
};

type Field = 'type' | 'title' | 'agenda' | 'date' | 'startTime' | 'durationMinutes' | 'hostName' | 'audience';
type Errors = Partial<Record<Field, string>>;
const FIELDS: Field[] = ['type', 'title', 'agenda', 'date', 'startTime', 'durationMinutes', 'hostName', 'audience'];

interface Draft {
  type: MeetingType;
  title: string;
  agenda: string;
  date: string;
  startTime: string;
  duration: string;
  hostName: string;
  audience: AudienceDraft;
  participant: MeetingCandidate | null;
}

/** "15, 30 or 40". */
const orList = (ns: number[]) => (ns.length < 2 ? ns.join('') : `${ns.slice(0, -1).join(', ')} or ${ns.at(-1)}`);

function draftOf(
  app: MeetingApp,
  meeting: MeetingDetail | null | undefined,
  preset: MeetingCandidate | null | undefined,
  durations: number[],
): Draft {
  if (meeting) {
    const one = meeting.type === 'ONE_TO_ONE';
    return {
      type: meeting.type,
      title: meeting.title,
      agenda: meeting.agenda ?? '',
      date: meeting.date,
      startTime: meeting.startTime,
      duration: String(meeting.durationMinutes),
      hostName: meeting.hostName ?? '',
      audience: one ? emptyAudience(meeting.app) : audienceDraftOf(meeting.app, meeting.audience, meeting.audienceRefs),
      participant: one ? (meeting.audienceRefs?.profiles[0] ?? meeting.participant) : null,
    };
  }
  const defaultDuration = app === 'FARMER' ? (durations.includes(30) ? 30 : (durations[0] ?? 30)) : 30;
  return {
    type: preset ? 'ONE_TO_ONE' : 'GROUP',
    title: '',
    agenda: '',
    date: '',
    startTime: '',
    duration: String(defaultDuration),
    hostName: '',
    audience: emptyAudience(app),
    participant: preset ?? null,
  };
}

/** Server field (body.title, body.audience.cropIds …) → form field. */
function fieldOf(key: string): Field | null {
  const k = key.replace(/^body\./, '');
  if (k === 'audience' || k.startsWith('audience.') || k.startsWith('audience[')) return 'audience';
  const top = k.split(/[.[]/)[0] as Field;
  return FIELDS.includes(top) ? top : null;
}

/**
 * Schedule / edit a meeting (Admin Panel §10.1, DA27): type, title, agenda, date, time, duration, host, audience
 * (All / filters / selected; One-to-One person picker), audience preview, over-capacity confirm, Zoom errors.
 */
export function MeetingFormModal({ open, app: appProp, meeting, presetParticipant, onClose, onSaved }: MeetingFormModalProps) {
  /** The meeting being edited (replaced by Reload after a stale-edit 409). */
  const [base, setBase] = useState<MeetingDetail | null>(meeting ?? null);
  const app = base?.app ?? appProp;
  const editing = !!base;
  const noun = MEETING_APP_NOUN[app];

  const config = useAsync(() => meetingsApi.config(), [], open);
  const cfg = config.data ?? FALLBACK;
  const durations = cfg.farmer.durations.length ? cfg.farmer.durations : FALLBACK.farmer.durations;
  const maxDuration = cfg.maxDurationMinutes;
  const agendaMax = app === 'FARMER' ? cfg.farmer.agendaMax : cfg.distributor.agendaMax;

  const [draft, setDraft] = useState<Draft>(() => draftOf(appProp, meeting, presetParticipant, durations));
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [zoomError, setZoomError] = useState<string | null>(null);
  const [staleError, setStaleError] = useState<string | null>(null);
  const [overCapacity, setOverCapacity] = useState<{ count: string; max: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [reloading, setReloading] = useState(false);
  /** Whether the last attempt already confirmed the over-capacity audience (Retry sends the same). */
  const lastConfirm = useRef(false);

  const options = useAsync(() => meetingsApi.audienceOptions(app), [app], open && draft.type === 'GROUP');

  // A fresh form whenever the dialog opens or is pointed at another meeting / person.
  const resetKey = `${open}|${meeting?.id ?? ''}|${meeting?.updatedAt ?? ''}|${presetParticipant?.id ?? ''}|${appProp}`;
  useEffect(() => {
    if (!open) return;
    setBase(meeting ?? null);
    setDraft(draftOf(appProp, meeting, presetParticipant, durations));
    setErrors({});
    setFormError(null);
    setZoomError(null);
    setStaleError(null);
    setOverCapacity(null);
    setSaving(false);
    lastConfirm.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const set = <K extends keyof Draft>(key: K, value: Draft[K], field?: Field) => {
    setDraft((d) => ({ ...d, [key]: value }));
    if (field && errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };

  function validate(): Errors {
    const e: Errors = {};
    const title = draft.title.trim();
    if (title.length < TITLE_MIN || title.length > TITLE_MAX) e.title = `Enter a title (${TITLE_MIN}–${TITLE_MAX} characters).`;
    if (draft.agenda.trim().length > agendaMax) e.agenda = `Agenda can be at most ${agendaMax} characters.`;
    if (!draft.date) e.date = 'Choose the date.';
    else if (draft.date < istToday()) e.date = 'Choose today or a later date.';
    if (!draft.startTime) e.startTime = 'Choose the start time.';
    else if (draft.date && !e.date && istInstant(draft.date, draft.startTime).getTime() <= Date.now())
      e.startTime = 'Start time must be later than now.';
    const n = Number(draft.duration);
    if (app === 'FARMER') {
      if (!durations.includes(n)) e.durationMinutes = `Choose ${orList(durations)} minutes.`;
    } else {
      const min = cfg.distributor.minDurationMinutes;
      if (!draft.duration || !Number.isInteger(n) || n < min || n > maxDuration)
        e.durationMinutes = `Duration must be ${min} to ${maxDuration} minutes.`;
    }
    const host = draft.hostName.trim();
    if (app === 'FARMER') {
      if (host.length > cfg.farmer.hostMax) e.hostName = `Host name can be at most ${cfg.farmer.hostMax} characters.`;
    } else if (host.length < cfg.distributor.hostMin || host.length > cfg.distributor.hostMax) {
      e.hostName = `Enter the host / speaker name (${cfg.distributor.hostMin}–${cfg.distributor.hostMax} characters).`;
    }
    if (draft.type === 'ONE_TO_ONE') {
      if (!draft.participant) e.audience = `Choose a ${noun.one}.`;
    } else {
      const a = audienceError(app, draft.audience);
      if (a) e.audience = a;
    }
    return e;
  }

  function input(confirmOverCapacity: boolean): MeetingInput {
    const audience: MeetingAudience =
      draft.type === 'ONE_TO_ONE'
        ? { mode: 'SELECTED', profileIds: draft.participant ? [draft.participant.id] : [] }
        : toAudience(app, draft.audience);
    const agenda = draft.agenda.trim();
    const host = draft.hostName.trim();
    return {
      title: draft.title.trim(),
      agenda: agenda || null,
      date: draft.date,
      startTime: draft.startTime,
      durationMinutes: Number(draft.duration),
      hostName: host || null,
      audience,
      ...(confirmOverCapacity ? { confirmOverCapacity: true } : {}),
    };
  }

  function handleError(e: ApiError) {
    if (e.status === 409 && e.code === MEETING_ERROR.OVER_CAPACITY) {
      const f = e.fieldErrors;
      setOverCapacity({ count: f.audienceCount ?? '', max: f.maxParticipants ?? '', message: e.message });
      return;
    }
    if (e.status === 409 && e.code === MEETING_ERROR.OVERLAP) {
      setErrors((x) => ({ ...x, startTime: e.message }));
      return;
    }
    if (e.status === 503 || e.code === MEETING_ERROR.ZOOM) {
      setZoomError(e.message);
      return;
    }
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

  async function save(confirmOverCapacity = false) {
    setFormError(null);
    setZoomError(null);
    setStaleError(null);
    const e = validate();
    setErrors(e);
    if (Object.values(e).some(Boolean)) return;
    setSaving(true);
    lastConfirm.current = confirmOverCapacity;
    try {
      const body = input(confirmOverCapacity);
      const saved = base
        ? await meetingsApi.update(base.id, { ...body, expectedUpdatedAt: base.updatedAt })
        : await meetingsApi.create({ ...body, app, type: draft.type });
      setOverCapacity(null);
      toast.success(base ? 'Meeting updated.' : 'Meeting scheduled.');
      onClose();
      onSaved(saved);
    } catch (err) {
      setOverCapacity(null);
      handleError(toApiError(err));
    } finally {
      setSaving(false);
    }
  }

  async function reload() {
    if (!base) return;
    setReloading(true);
    try {
      const fresh = await meetingsApi.get(base.id);
      setBase(fresh);
      setDraft(draftOf(fresh.app, fresh, null, durations));
      setErrors({});
      setStaleError(null);
      setFormError(fresh.canChange ? null : 'This meeting can no longer be changed.');
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setReloading(false);
    }
  }

  function submit(ev: FormEvent) {
    ev.preventDefault();
    void save(false);
  }

  const formId = 'meeting-form';
  const titleLen = draft.title.trim().length;
  const agendaLen = draft.agenda.trim().length;

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        // Keeps the form open while saving or while the over-capacity question is asked.
        busy={saving || reloading || !!overCapacity}
        size="lg"
        title={editing ? 'Edit meeting' : `Schedule a ${noun.one} meeting`}
        description={
          editing
            ? 'Changes are sent to Zoom and the audience is notified.'
            : `A Zoom meeting is created and the ${noun.many} in the audience are notified. All times are IST.`
        }
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form={formId} loading={saving} disabled={reloading}>
              {editing ? 'Save changes' : 'Schedule meeting'}
            </Button>
          </>
        }
      >
        <form id={formId} noValidate onSubmit={submit} className="space-y-4">
          {zoomError && (
            <Alert tone="error">
              <p>{zoomError}</p>
              <Button
                type="button"
                variant="secondary"
                className="mt-2 px-2.5 py-1"
                onClick={() => void save(lastConfirm.current)}
                disabled={saving}
              >
                Retry
              </Button>
            </Alert>
          )}
          {staleError && (
            <Alert tone="error">
              <p>{staleError}</p>
              <Button type="button" variant="secondary" className="mt-2 px-2.5 py-1" loading={reloading} onClick={() => void reload()}>
                Reload
              </Button>
            </Alert>
          )}
          {formError && <Alert tone="error">{formError}</Alert>}

          <fieldset>
            <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', !editing && REQUIRED_MARK)}>Type</legend>
            <div className="flex flex-wrap gap-4">
              {(['GROUP', 'ONE_TO_ONE'] as MeetingType[]).map((t) => (
                <label
                  key={t}
                  className={cn('flex items-center gap-2 text-sm', editing ? 'cursor-not-allowed opacity-60' : 'cursor-pointer')}
                >
                  <input
                    type="radio"
                    name="meeting-type"
                    value={t}
                    checked={draft.type === t}
                    disabled={editing}
                    onChange={() => set('type', t, 'audience')}
                    className="size-4 accent-brand-600"
                  />
                  {MEETING_TYPE_LABEL[t]}
                </label>
              ))}
            </div>
            {editing && <p className="mt-1 text-xs text-slate-500">The type cannot be changed after scheduling.</p>}
          </fieldset>

          <TextField
            label="Title"
            required
            value={draft.title}
            maxLength={TITLE_MAX}
            onChange={(e) => set('title', e.target.value, 'title')}
            error={errors.title}
            hint={`${titleLen} / ${TITLE_MAX} (at least ${TITLE_MIN})`}
          />
          <TextArea
            label="Agenda (optional)"
            rows={3}
            value={draft.agenda}
            maxLength={agendaMax}
            onChange={(e) => set('agenda', e.target.value, 'agenda')}
            error={errors.agenda}
            hint={`${agendaLen} / ${agendaMax}`}
          />

          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label="Date"
              required
              type="date"
              min={istToday()}
              value={draft.date}
              onChange={(e) => set('date', e.target.value, 'date')}
              error={errors.date}
            />
            <TextField
              label="Start time (IST)"
              required
              type="time"
              value={draft.startTime}
              onChange={(e) => set('startTime', e.target.value, 'startTime')}
              error={errors.startTime}
            />
            {app === 'FARMER' ? (
              <Select
                label="Duration"
                required
                options={durations.map((d) => ({ value: String(d), label: formatDuration(d) }))}
                value={draft.duration}
                onChange={(e) => set('duration', e.target.value, 'durationMinutes')}
                error={errors.durationMinutes}
              />
            ) : (
              <TextField
                label="Duration (minutes)"
                required
                type="number"
                inputMode="numeric"
                min={cfg.distributor.minDurationMinutes}
                max={maxDuration}
                step={1}
                value={draft.duration}
                onChange={(e) => set('duration', e.target.value, 'durationMinutes')}
                error={errors.durationMinutes}
                hint={`${cfg.distributor.minDurationMinutes}–${maxDuration} minutes`}
              />
            )}
          </div>

          <TextField
            label={app === 'FARMER' ? 'Host / speaker (optional)' : 'Host / speaker'}
            required={app !== 'FARMER'}
            value={draft.hostName}
            maxLength={app === 'FARMER' ? cfg.farmer.hostMax : cfg.distributor.hostMax}
            onChange={(e) => set('hostName', e.target.value, 'hostName')}
            error={errors.hostName}
          />

          {draft.type === 'ONE_TO_ONE' ? (
            <MeetingCandidatePicker
              app={app}
              label={app === 'FARMER' ? 'Farmer' : 'Distributor'}
              required
              value={draft.participant}
              onChange={(c) => set('participant', c, 'audience')}
              error={errors.audience}
            />
          ) : (
            <MeetingAudienceField
              app={app}
              value={draft.audience}
              onChange={(a) => set('audience', a, 'audience')}
              options={options.data}
              refs={base?.audienceRefs}
              error={errors.audience}
            />
          )}
        </form>
      </Modal>

      <Modal
        open={!!overCapacity}
        onClose={() => !saving && setOverCapacity(null)}
        busy={saving}
        size="sm"
        title="Audience over the Zoom limit"
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setOverCapacity(null)} disabled={saving}>
              Change audience
            </Button>
            <Button type="button" data-autofocus loading={saving} onClick={() => void save(true)}>
              Schedule anyway
            </Button>
          </>
        }
      >
        {overCapacity && (
          <div className="space-y-2 text-sm text-slate-700">
            <p>
              This audience has <strong>{overCapacity.count ? countOf(app, Number(overCapacity.count)) : 'more people'}</strong> – more than
              the Zoom limit of <strong>{overCapacity.max || '—'}</strong> participants including the host.
            </p>
            <p className="text-slate-500">Zoom lets only that many join. Reduce the audience, or schedule the meeting anyway.</p>
          </div>
        )}
      </Modal>
    </>
  );
}
