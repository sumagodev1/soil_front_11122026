import { useEffect, useState, type FormEvent } from 'react';
import { cropsApi } from '@/api/crops.api';
import { scheduleMonitoringApi, type CorrectionInput, type CorrectionResult, type Plantation } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { Field, Fields } from '../BusinessProfileParts';
import { addDays, failure, FailureAlert, formatDay, todayIst, type Failure } from './farmerParts';

const REASON_MIN = 10;
const REASON_MAX = 500;
const VARIETY_MAX = 60;
/** The plantation date may be at most this many days ahead (same rule as the Farmer App). */
const MAX_DAYS_AHEAD = 30;
const OTHER = 'other';
const NONE = 'none';

type Errors = { change?: string; date?: string; variety?: string; reason?: string };

/**
 * Plantation date / crop correction (Admin Panel §6.1 "Approve plantation date/crop correction",
 * POST /plantations/:id/correction, schedule_monitoring:approve). The admin enters and approves the
 * correction in one step; the server recalculates the schedule and answers with what moved. Sends the
 * plantation's updatedAt so a change made meanwhile answers 409 (offered as Reload).
 */
export function PlantationCorrectionModal({
  plantation,
  onClose,
  onDone,
  onReload,
  reloadError = null,
}: {
  /** null = closed. */
  plantation: Plantation | null;
  onClose: () => void;
  onDone: (result: CorrectionResult) => void;
  /** Reloads the farms after a 409. */
  onReload: () => Promise<void> | void;
  /** The farms' load error after a failed reload: shown here with a Retry (the dialog and what was typed stay). */
  reloadError?: string | null;
}) {
  const open = !!plantation;
  const { can } = useCan();
  const canListCrops = can('crops:list');
  const crops = useAsync(() => cropsApi.list({ status: 'active' }), [], open && canListCrops);
  const [date, setDate] = useState('');
  const [cropId, setCropId] = useState('');
  const [variety, setVariety] = useState('');
  const [varietyText, setVarietyText] = useState('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<CorrectionResult | null>(null);

  useEffect(() => {
    if (!plantation) return;
    setDate(plantation.plantationDate.slice(0, 10));
    setCropId(plantation.crop.id);
    setVariety('');
    setVarietyText('');
    setReason('');
    setErrors({});
    setError(null);
    setResult(null);
    // Reset only when another plantation is opened (a reload after 409 keeps what was typed).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, plantation?.id]);

  if (!plantation) return null;
  const p = plantation;
  const cropChanged = cropId !== '' && cropId !== p.crop.id;
  const cropList = crops.data ?? [];
  const chosenCrop = cropList.find((c) => c.id === cropId);
  const cropOptions = [
    ...(cropList.some((c) => c.id === p.crop.id) ? [] : [{ value: p.crop.id, label: `${p.crop.name} (current)` }]),
    ...cropList.map((c) => ({ value: c.id, label: c.id === p.crop.id ? `${c.name} (current)` : c.name })),
  ];
  const varieties = (chosenCrop?.varieties ?? []).filter((v) => v.isActive);
  const varietyOptions = [
    // No "(current)" mark: the plantation carries only the variety's display name, which may be typed text that
    // matches a listed variety. Keeping the variety is the empty choice ("Keep …").
    ...varieties.map((v) => ({ value: v.id, label: v.name })),
    ...(!cropChanged && p.variety ? [{ value: NONE, label: 'No variety' }] : []),
    { value: OTHER, label: 'Other (type the name)' },
  ];
  // The server checks against today in India, so the limit does too (not the browser's local date).
  const maxDate = addDays(todayIst(), MAX_DAYS_AHEAD);
  const fieldError = (key: string) => error?.fields[`body.${key}`];

  /** The variety part of the body, or null when the variety does not change. */
  function varietyChange(): Pick<CorrectionInput, 'varietyId' | 'varietyText'> | null {
    if (variety === OTHER) return { varietyText: varietyText.trim() };
    if (variety === NONE) return { varietyId: null, varietyText: null };
    // A listed variety chosen on purpose is always sent: a plantation with typed text "Nanded" picking the
    // listed "Nanded" links it to that variety. If it is already linked to it, the server answers "Nothing to correct".
    if (variety) return { varietyId: variety };
    // Kept: a new crop starts without the old crop's variety.
    return cropChanged ? { varietyId: null, varietyText: null } : null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Errors = {};
    const dateChanged = date !== p.plantationDate.slice(0, 10);
    const v = varietyChange();
    if (!dateChanged && !cropChanged && !v) fe.change = 'Change the plantation date, the crop or the variety';
    if (!date) fe.date = 'Plantation date is required';
    else if (date > maxDate) fe.date = `Plantation date: at most ${MAX_DAYS_AHEAD} days from today`;
    if (variety === OTHER) {
      const t = varietyText.trim();
      if (t.length < 2 || t.length > VARIETY_MAX) fe.variety = `Variety name: 2–${VARIETY_MAX} characters`;
    }
    const r = reason.trim();
    if (r.length < REASON_MIN) fe.reason = `Reason: at least ${REASON_MIN} characters`;
    else if (r.length > REASON_MAX) fe.reason = `Reason: at most ${REASON_MAX} characters`;
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const res = await scheduleMonitoringApi.correct(p.id, {
        ...(dateChanged ? { plantationDate: date } : {}),
        ...(cropChanged ? { cropId } : {}),
        ...(v ?? {}),
        reason: r,
        expectedUpdatedAt: p.updatedAt,
      });
      setResult(res);
      toast.success(`${res.plantation.crop.name}: schedule recalculated`);
      onDone(res);
    } catch (err) {
      setError(failure(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title="Correct plantation"
      description={`${p.crop.name}${p.variety ? ` · ${p.variety}` : ''} on ${p.farm.name}, planted ${formatDay(p.plantationDate)}.`}
      footer={
        result ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="plantation-correction-form" loading={saving}>
              Correct and recalculate
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-4">
          <Alert tone="success">The schedule was recalculated. The farmer is notified.</Alert>
          <Fields>
            <Field label="Plantation date">{formatDay(result.plantation.plantationDate)}</Field>
            <Field label="Crop">
              {result.plantation.crop.name}
              {result.plantation.variety ? ` · ${result.plantation.variety}` : ''}
            </Field>
            <Field label="Activities moved">{String(result.moved)}</Field>
            <Field label="Activities generated">{String(result.generated)}</Field>
            <Field label="Activities replaced">{String(result.superseded)}</Field>
            <Field label="Alerts closed">{String(result.alertsClosed)}</Field>
          </Fields>
        </div>
      ) : (
        <form id="plantation-correction-form" onSubmit={onSubmit} noValidate className="space-y-4">
          <FailureAlert
            error={error}
            onReload={async () => {
              setError(null);
              await onReload();
            }}
          />
          {reloadError && (
            <Alert tone="error">
              Could not reload the plantation: {reloadError}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void onReload()}>
                Retry
              </Button>
            </Alert>
          )}
          <p className="text-sm text-slate-600">
            A new date moves every activity that is not completed; completed ones stay. A new crop replaces the schedule with that
            crop&apos;s (the old activities are kept as history and no longer counted).
          </p>
          <TextField
            label="Plantation date"
            required
            type="date"
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            error={errors.date ?? fieldError('plantationDate')}
            hint={`Up to ${MAX_DAYS_AHEAD} days from today.`}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Select
                searchable
                label="Crop"
                required
                value={cropId}
                onChange={(e) => {
                  setCropId(e.target.value);
                  setVariety('');
                }}
                options={cropOptions}
                disabled={!canListCrops || !crops.data}
                error={fieldError('cropId')}
              />
              {!canListCrops && <p className="mt-1 text-xs text-slate-500">Changing the crop needs access to the crop list.</p>}
              {crops.error && <p className="mt-1 text-xs text-red-600">{crops.error}</p>}
            </div>
            <Select
              searchable
              label="Variety"
              placeholder={cropChanged ? 'No variety' : `Keep ${p.variety ?? 'no variety'}`}
              value={variety}
              onChange={(e) => setVariety(e.target.value)}
              options={varietyOptions}
              error={fieldError('varietyId')}
            />
          </div>
          {variety === OTHER && (
            <TextField
              label="Variety name"
              required
              maxLength={VARIETY_MAX}
              value={varietyText}
              onChange={(e) => setVarietyText(e.target.value)}
              error={errors.variety ?? fieldError('varietyText')}
            />
          )}
          {errors.change && <p className="text-sm text-red-600">{errors.change}</p>}
          <TextArea
            label="Reason"
            required
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={errors.reason ?? fieldError('reason')}
            hint={`${REASON_MIN}–${REASON_MAX} characters. Kept in the audit log and the farmer's activity history.`}
          />
        </form>
      )}
    </Modal>
  );
}
