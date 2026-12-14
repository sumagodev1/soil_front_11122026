import { useEffect, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { assignedVisitsApi, officerVisitsApi, type AssignedVisit, type AssignedVisitTarget, type AssignTargets } from '@/api/visits.api';
import { Button } from '@/components/common/Button';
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
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { counter, lengthError } from './officerVisitParts';
import { istToday } from './taskParts';
import { EnquiryStatusBadge, INSTRUCTIONS_MAX, INSTRUCTIONS_MIN, PriorityBadge } from './visitParts';

/**
 * Assign Visit (POST /assigned-visits, officer_visits:create): ACTIVE officer, target farmer / enquiry (GET /assigned-visits/targets), due date (today or later), instructions 10–500.
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface AssignVisitModalProps {
  open: boolean;
  /** Preselected officer (officer lookup hidden when set together with a target). */
  officerId?: string | null;
  /** Preselected target: at most one of farmerId / enquiryId. */
  farmerId?: string | null;
  enquiryId?: string | null;
  onClose(): void;
  onSaved(visit: AssignedVisit): void;
}

type Picked = { type: AssignedVisitTarget; id: string; label: string };
type Errors = Partial<Record<'officerId' | 'target' | 'dueDate' | 'instructions', string>>;

/** Server field → form field. */
const FIELD_OF: Record<string, keyof Errors> = {
  'body.officerId': 'officerId',
  'body.farmerId': 'target',
  'body.enquiryId': 'target',
  'body.dueDate': 'dueDate',
  'body.instructions': 'instructions',
};

/**
 * Assign a visit to an ACTIVE Officer: one of the officer's own farmers or open enquiries (searched in GET
 * /assigned-visits/targets), a due date (today IST or later) and instructions (10–500). The Officer is notified.
 * A preset target (farmerId / enquiryId) cannot be changed here; with a preset officer and target the officer lookup is hidden.
 */
export function AssignVisitModal({ open, officerId: presetOfficer, farmerId, enquiryId, onClose, onSaved }: AssignVisitModalProps) {
  const presetTarget: Picked | null = farmerId
    ? { type: 'FARMER', id: farmerId, label: '' }
    : enquiryId
      ? { type: 'ENQUIRY', id: enquiryId, label: '' }
      : null;
  const hideOfficer = !!presetOfficer && !!presetTarget;
  const officers = useAsync(() => officerVisitsApi.officers({ activeOnly: true }), [], open && !hideOfficer);

  const [officerId, setOfficerId] = useState(presetOfficer ?? '');
  const [targetType, setTargetType] = useState<AssignedVisitTarget>(presetTarget?.type ?? 'FARMER');
  const [picked, setPicked] = useState<Picked | null>(presetTarget);
  const [search, setSearch] = useState('');
  const [targets, setTargets] = useState<AssignTargets | null>(null);
  const [targetsLoading, setTargetsLoading] = useState(false);
  const [targetsError, setTargetsError] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState('');
  const [instructions, setInstructions] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const today = istToday();

  // A fresh form every time the dialog opens.
  useEffect(() => {
    if (!open) return;
    setOfficerId(presetOfficer ?? '');
    setTargetType(farmerId ? 'FARMER' : enquiryId ? 'ENQUIRY' : 'FARMER');
    setPicked(farmerId ? { type: 'FARMER', id: farmerId, label: '' } : enquiryId ? { type: 'ENQUIRY', id: enquiryId, label: '' } : null);
    setSearch('');
    setTargets(null);
    setTargetsError(null);
    setDueDate('');
    setInstructions('');
    setErrors({});
    setServer(null);
  }, [open, presetOfficer, farmerId, enquiryId]);

  // The selected officer's farmers and open enquiries (SearchInput debounces typing); also names a preset target.
  useEffect(() => {
    if (!open || !officerId) {
      setTargets(null);
      return;
    }
    let live = true;
    setTargetsLoading(true);
    setTargetsError(null);
    assignedVisitsApi
      .targets({ officerId, ...(search ? { search } : {}) })
      .then((t) => live && setTargets(t))
      .catch((e) => live && setTargetsError(toApiError(e).message))
      .finally(() => live && setTargetsLoading(false));
    return () => {
      live = false;
    };
  }, [open, officerId, search]);

  const presetLabel = (() => {
    if (!presetTarget || !targets) return null;
    if (presetTarget.type === 'FARMER') {
      const f = targets.farmers.find((x) => x.id === presetTarget.id);
      return f ? `${f.name} (${f.code})` : null;
    }
    const q = targets.enquiries.find((x) => x.id === presetTarget.id);
    return q ? `${q.personName} · ${q.areaPath}` : null;
  })();

  function chooseOfficer(id: string) {
    setOfficerId(id);
    // The officer's own targets only: a target of another officer no longer applies.
    if (!presetTarget) setPicked(null);
    setErrors((e) => ({ ...e, officerId: undefined, target: undefined }));
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!officerId) e.officerId = 'Choose an active officer.';
    if (!picked) e.target = targetType === 'FARMER' ? 'Choose a farmer.' : 'Choose an enquiry.';
    if (!dueDate) e.dueDate = 'Choose a due date.';
    else if (dueDate < today) e.dueDate = 'Due date cannot be in the past.';
    const ins = lengthError('Instructions', instructions, INSTRUCTIONS_MIN, INSTRUCTIONS_MAX);
    if (ins) e.instructions = ins;
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    setServer(null);
    if (Object.values(e).some(Boolean) || !picked) return;
    setSaving(true);
    try {
      const visit = await assignedVisitsApi.create({
        officerId,
        farmerId: picked.type === 'FARMER' ? picked.id : null,
        enquiryId: picked.type === 'ENQUIRY' ? picked.id : null,
        dueDate,
        instructions: instructions.trim(),
      });
      toast.success('Visit assigned. The officer is notified.');
      onSaved(visit);
    } catch (ex) {
      const f = failure(ex);
      const mapped: Errors = {};
      for (const [k, msg] of Object.entries(f.fields)) {
        const field = FIELD_OF[k];
        if (field) mapped[field] = msg;
      }
      if (Object.keys(mapped).length) setErrors(mapped);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  const officerOptions = [
    ...(officers.data ?? []).map((o) => ({
      value: o.id,
      label: `${o.name} (${o.code})${o.designation ? ` · ${o.designation.name}` : ''}${o.hasLogin ? '' : ' · no app login'}`,
    })),
    ...(officerId && !officers.data?.some((o) => o.id === officerId) ? [{ value: officerId, label: 'Chosen officer' }] : []),
  ];
  const chosenOfficer = officers.data?.find((o) => o.id === officerId);

  const pickBtn = (on: boolean) =>
    cn(
      'flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm ring-1 ring-inset',
      on ? 'bg-brand-50 ring-brand-300' : 'bg-white ring-slate-200 hover:bg-slate-50',
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title="Assign Visit"
      description="The Officer sees the visit in the app and is notified."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="assign-visit-form" loading={saving}>
            Assign Visit
          </Button>
        </>
      }
    >
      <form id="assign-visit-form" className="space-y-4" onSubmit={submit} noValidate>
        {!hideOfficer && (
          <div>
            <Select
              searchable
              label="Officer"
              required
              placeholder={officers.loading ? 'Loading officers…' : 'Choose an active officer'}
              options={officerOptions}
              value={officerId}
              error={errors.officerId}
              disabled={!!presetOfficer}
              onChange={(e) => chooseOfficer(e.target.value)}
            />
            {officers.error && <p className="mt-1 text-xs text-red-600">{officers.error}</p>}
            {chosenOfficer && !chosenOfficer.hasLogin && (
              <p className="mt-1 text-xs text-amber-700">This officer has no app login yet: no notification is sent.</p>
            )}
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className={cn('mb-1 text-sm font-medium text-slate-700', !presetTarget && REQUIRED_MARK)}>Visit to</legend>
          {presetTarget ? (
            <p className="text-sm text-slate-800">
              {presetLabel ?? (presetTarget.type === 'FARMER' ? 'The selected farmer' : 'The selected enquiry')}
              <span className="ml-1 text-xs text-slate-500">({presetTarget.type === 'FARMER' ? 'farmer' : 'farmer enquiry'})</span>
            </p>
          ) : !officerId ? (
            <p className="text-sm text-slate-500">Choose an officer first: visits go to the officer's own farmers and open enquiries.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-4 text-sm" role="radiogroup" aria-label="Target type">
                {(['FARMER', 'ENQUIRY'] as const).map((t) => (
                  <label key={t} className="flex items-center gap-1.5">
                    <input
                      type="radio"
                      name="targetType"
                      value={t}
                      checked={targetType === t}
                      onChange={() => {
                        setTargetType(t);
                        setPicked(null);
                      }}
                    />
                    {t === 'FARMER' ? 'Farmer' : 'Farmer enquiry'}
                  </label>
                ))}
              </div>
              <SearchInput
                className="w-full"
                value={search}
                onChange={setSearch}
                placeholder={targetType === 'FARMER' ? 'Search farmer name, code or mobile' : 'Search enquiry name, mobile or village'}
              />
              {targetsError ? (
                <p className="text-sm text-red-600">{targetsError}</p>
              ) : targetsLoading && !targets ? (
                <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
                  <Spinner /> Loading…
                </p>
              ) : targetType === 'FARMER' ? (
                targets?.farmers.length ? (
                  <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Farmers">
                    {targets.farmers.map((f) => (
                      <li key={f.id}>
                        <button
                          type="button"
                          aria-pressed={picked?.id === f.id}
                          className={pickBtn(picked?.id === f.id)}
                          onClick={() => {
                            setPicked({ type: 'FARMER', id: f.id, label: `${f.name} (${f.code})` });
                            setErrors((e) => ({ ...e, target: undefined }));
                          }}
                        >
                          <span>
                            <span className="font-medium text-slate-900">{f.name}</span>{' '}
                            <span className="font-mono text-xs text-slate-500">{f.code}</span>
                            <span className="block text-xs text-slate-500">{f.villagePath}</span>
                          </span>
                          <PriorityBadge priority={f.priority} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">No farmers of this officer match.</p>
                )
              ) : targets?.enquiries.length ? (
                <ul className="max-h-56 space-y-1 overflow-y-auto" aria-label="Enquiries">
                  {targets.enquiries.map((q) => (
                    <li key={q.id}>
                      <button
                        type="button"
                        aria-pressed={picked?.id === q.id}
                        className={pickBtn(picked?.id === q.id)}
                        onClick={() => {
                          setPicked({ type: 'ENQUIRY', id: q.id, label: `${q.personName} · ${q.areaPath}` });
                          setErrors((e) => ({ ...e, target: undefined }));
                        }}
                      >
                        <span>
                          <span className="font-medium text-slate-900">{q.personName}</span>
                          <span className="block text-xs text-slate-500">{[q.village, q.areaPath].filter(Boolean).join(', ')}</span>
                        </span>
                        <EnquiryStatusBadge status={q.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-slate-500">No open enquiries of this officer match.</p>
              )}
              {picked && (
                <p className="text-sm text-slate-700">
                  <span className="text-slate-500">Selected: </span>
                  {picked.label}
                </p>
              )}
            </>
          )}
          {errors.target && (
            <p className="text-xs text-red-600" role="alert">
              {errors.target}
            </p>
          )}
        </fieldset>

        <TextField
          label="Due date"
          required
          type="date"
          min={today}
          value={dueDate}
          error={errors.dueDate}
          onChange={(e) => setDueDate(e.target.value)}
        />
        <TextArea
          label="Instructions"
          required
          rows={4}
          maxLength={INSTRUCTIONS_MAX}
          value={instructions}
          error={errors.instructions}
          hint={counter(instructions, INSTRUCTIONS_MAX, `At least ${INSTRUCTIONS_MIN} characters`)}
          onChange={(e) => setInstructions(e.target.value)}
        />
        <FailureAlert error={server} onReload={() => setServer(null)} />
      </form>
    </Modal>
  );
}
