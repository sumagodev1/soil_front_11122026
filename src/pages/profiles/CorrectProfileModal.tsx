import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { cropsApi } from '@/api/crops.api';
import { toApiError } from '@/api/errors';
import { mastersApi } from '@/api/masters.api';
import {
  distributorsBusinessApi,
  fieldLabel,
  verificationApi,
  type BusinessProfileInput,
  type DistributorFullProfile,
} from '@/api/verification.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { FileField, LabeledSwitch } from '@/pages/content/ContentParts';
import { ageOn, ImageThumb, Section } from './BusinessProfileParts';
import { cleanMobile, LocationCascade, MOBILE_RE } from './ProfileParts';

/**
 * Admin correction of a Distributor's business profile (PUT /distributors/:id/business-profile,
 * distributors:edit). Every field, sensitive ones included; only the changed ones are sent. The
 * verification status does not change.
 */

const PHOTO = 'image/jpeg,image/png';
const DOC = 'application/pdf,image/jpeg,image/png';
const MAX_PHOTOS = 4;
/** SCT Q172: one office per Distributor (older profiles with more are still shown and can be trimmed). */
const MAX_OFFICES = 1;
const MAX_OFFICERS = 20;
const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/;
const LICENSE_RE = /^[A-Za-z0-9\-/ ]{3,50}$/;
const PIN_RE = /^[1-9]\d{5}$/;
/** Land area as typed: digits with up to 2 decimals (checked on the text, not with float math). */
const LAND_AREA_RE = /^\d+(\.\d{1,2})?$/;

/** The profile fields of a correction (without the version check). */
type ProfileFields = Omit<BusinessProfileInput, 'expectedUpdatedAt'>;

interface Form {
  ownerName: string;
  businessName: string;
  email: string;
  dateOfBirth: string;
  familyMobile: string;
  selfPhotoKey: string | null;
  shopPhotoKey: string | null;
  additionalPhotoKeys: string[];
  licenseNumber: string;
  licenseDocKey: string | null;
  gstin: string;
  addressLine: string;
  villageId: string;
  villagePath: string;
  pinCode: string;
  mapAddress: string;
  latitude: string;
  longitude: string;
  landArea: string;
  landUnitId: string;
  cropIds: string[];
  isSctVedicUser: '' | 'yes' | 'no';
  fieldOfficerAppointed: boolean;
  offices: { name: string; address: string }[];
  fieldOfficers: { name: string; mobile: string }[];
}

const str = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));

function fromProfile(p: DistributorFullProfile): Form {
  return {
    ownerName: p.ownerName,
    businessName: p.businessName,
    email: str(p.email),
    dateOfBirth: str(p.dateOfBirth),
    familyMobile: str(p.familyMobile),
    selfPhotoKey: p.selfPhotoKey,
    shopPhotoKey: p.shopPhotoKey,
    additionalPhotoKeys: [...p.additionalPhotoKeys],
    licenseNumber: str(p.licenseNumber),
    licenseDocKey: p.licenseDocKey,
    gstin: str(p.gstin),
    addressLine: str(p.addressLine),
    villageId: p.village?.id ?? '',
    villagePath: p.village?.path ?? '',
    pinCode: str(p.pinCode),
    mapAddress: str(p.mapAddress),
    latitude: str(p.latitude),
    longitude: str(p.longitude),
    landArea: str(p.landArea),
    landUnitId: p.landUnit?.id ?? '',
    cropIds: p.crops.map((c) => c.id),
    isSctVedicUser: p.isSctVedicUser === null ? '' : p.isSctVedicUser ? 'yes' : 'no',
    fieldOfficerAppointed: p.fieldOfficerAppointed,
    offices: p.offices.map((o) => ({ name: o.name, address: o.address })),
    fieldOfficers: p.fieldOfficers.map((o) => ({ name: o.name, mobile: o.mobile })),
  };
}

const orNull = (v: string) => v.trim() || null;
const num = (v: string) => (v.trim() ? Number(v) : null);

/** The form as an API body (every field). */
function toBody(f: Form): Required<ProfileFields> {
  return {
    ownerName: f.ownerName.trim(),
    businessName: f.businessName.trim(),
    email: orNull(f.email),
    dateOfBirth: f.dateOfBirth || null,
    familyMobile: f.familyMobile.trim() ? cleanMobile(f.familyMobile) : null,
    selfPhotoKey: f.selfPhotoKey,
    shopPhotoKey: f.shopPhotoKey,
    additionalPhotoKeys: f.additionalPhotoKeys,
    licenseNumber: orNull(f.licenseNumber),
    licenseDocKey: f.licenseDocKey,
    gstin: f.gstin.trim() ? f.gstin.trim().toUpperCase() : null,
    addressLine: orNull(f.addressLine),
    villageId: f.villageId || null,
    pinCode: orNull(f.pinCode),
    mapAddress: orNull(f.mapAddress),
    latitude: num(f.latitude),
    longitude: num(f.longitude),
    landArea: num(f.landArea),
    landUnitId: f.landUnitId || null,
    cropIds: f.cropIds,
    isSctVedicUser: f.isSctVedicUser === '' ? null : f.isSctVedicUser === 'yes',
    fieldOfficerAppointed: f.fieldOfficerAppointed,
    offices: f.offices.map((o) => ({ name: o.name.trim(), address: o.address.trim() })),
    fieldOfficers: f.fieldOfficers.map((o) => ({ name: o.name.trim(), mobile: cleanMobile(o.mobile) })),
  };
}

/** Fields sent together when either changes. */
const PAIRS: [keyof ProfileFields, keyof ProfileFields][] = [
  ['latitude', 'longitude'],
  ['landArea', 'landUnitId'],
];
const same = (k: string, a: unknown, b: unknown) =>
  k === 'cropIds'
    ? JSON.stringify([...(a as string[])].sort()) === JSON.stringify([...(b as string[])].sort())
    : JSON.stringify(a) === JSON.stringify(b);

/** Only what differs from the loaded profile. */
function changedFields(initial: Form, current: Form): ProfileFields {
  const a = toBody(initial);
  const b = toBody(current);
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(b) as (keyof ProfileFields)[]) if (!same(k, a[k], b[k])) out[k] = b[k];
  for (const [x, y] of PAIRS) if (x in out || y in out) Object.assign(out, { [x]: b[x], [y]: b[y] });
  return out as ProfileFields;
}

/** Client checks of the changed fields (the server checks everything again). */
function validate(body: ProfileFields, form: Form, registeredMobile: string): Record<string, string> {
  const fe: Record<string, string> = {};
  const full = toBody(form);
  const has = (k: keyof ProfileFields) => k in body;
  const len = (v: string, min: number, max: number) => v.length >= min && v.length <= max;
  if (has('ownerName') && !len(body.ownerName!, 2, 100)) fe.ownerName = '2–100 characters';
  if (has('businessName') && !len(body.businessName!, 2, 150)) fe.businessName = '2–150 characters';
  if (body.email && !/^\S+@\S+\.\S+$/.test(body.email)) fe.email = 'Enter a valid email';
  if (body.dateOfBirth && (!/^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth) || ageOn(body.dateOfBirth) < 18))
    fe.dateOfBirth = 'Must be at least 18 years old';
  if (body.familyMobile) {
    if (!MOBILE_RE.test(body.familyMobile)) fe.familyMobile = 'A 10-digit Indian mobile number';
    else if (body.familyMobile === registeredMobile) fe.familyMobile = 'Must differ from the registered mobile';
  }
  if (body.licenseNumber && !LICENSE_RE.test(body.licenseNumber)) fe.licenseNumber = '3–50 letters, digits, -, / or spaces';
  if (body.gstin && !GSTIN_RE.test(body.gstin)) fe.gstin = 'Enter a valid 15-character GSTIN';
  if (body.addressLine && !len(body.addressLine, 5, 250)) fe.addressLine = '5–250 characters';
  if (body.pinCode && !PIN_RE.test(body.pinCode)) fe.pinCode = '6 digits, not starting with 0';
  if (body.mapAddress && body.mapAddress.length > 300) fe.mapAddress = 'At most 300 characters';
  if (has('latitude')) {
    const { latitude: la, longitude: lo } = body;
    if ((la === null) !== (lo === null)) fe.latitude = 'Give both latitude and longitude, or neither';
    else if (la != null && (Number.isNaN(la) || la < -90 || la > 90)) fe.latitude = 'Latitude: −90 to 90';
    else if (lo != null && (Number.isNaN(lo) || lo < -180 || lo > 180)) fe.longitude = 'Longitude: −180 to 180';
  }
  if (has('landArea')) {
    const raw = form.landArea.trim();
    const a = body.landArea;
    if (raw && (!LAND_AREA_RE.test(raw) || a == null || a <= 0 || a > 100000))
      fe.landArea = 'More than 0, at most 100000, up to 2 decimals';
    else if (a != null && !body.landUnitId) fe.landUnitId = 'Choose the unit';
  }
  if (body.offices && body.offices.length > MAX_OFFICES) fe.offices = 'Only one office can be added';
  body.offices?.forEach((o, i) => {
    if (!len(o.name, 2, 100)) fe[`offices.${i}.name`] = '2–100 characters';
    if (!len(o.address, 5, 250)) fe[`offices.${i}.address`] = '5–250 characters';
  });
  const officers = body.fieldOfficers;
  if (officers) {
    const seen = new Set<string>();
    officers.forEach((o, i) => {
      if (!len(o.name, 2, 100)) fe[`fieldOfficers.${i}.name`] = '2–100 characters';
      if (!MOBILE_RE.test(o.mobile)) fe[`fieldOfficers.${i}.mobile`] = 'A 10-digit Indian mobile number';
      else if (o.mobile === registeredMobile) fe[`fieldOfficers.${i}.mobile`] = "Must differ from the Distributor's mobile";
      else if (seen.has(o.mobile)) fe[`fieldOfficers.${i}.mobile`] = 'Listed twice';
      seen.add(o.mobile);
    });
  }
  if ((has('fieldOfficers') || has('fieldOfficerAppointed')) && full.fieldOfficerAppointed && !full.fieldOfficers.length)
    fe.fieldOfficers = 'Add at least one field officer, or turn "Field officer appointed" off';
  return fe;
}

/** Server field names come as body.offices.0.name (validated body) and may use offices[0].name. */
const normaliseKeys = (fe: Record<string, string>) =>
  Object.fromEntries(Object.entries(fe).map(([k, v]) => [k.replace(/^body\./, '').replace(/\[(\d+)\]/g, '.$1'), v]));

/** Top-of-form text for a failed save: the first field error with its label, else the message. */
function saveErrorText(message: string, fe: Record<string, string>) {
  const first = Object.entries(fe)[0];
  if (!first) return message;
  const [k, v] = first;
  return k.includes('.') ? 'Check the highlighted fields.' : `${fieldLabel(k)}: ${v}`;
}

export function CorrectProfileModal({
  distributor,
  onClose,
  onSaved,
}: {
  distributor: { id: string; businessName: string } | null;
  onClose: () => void;
  onSaved?: (p: DistributorFullProfile) => void;
}) {
  const open = !!distributor;
  const units = useAsync(() => mastersApi.list('land_unit'), [open], open);
  const crops = useAsync(() => cropsApi.list(), [open], open);
  const id = distributor?.id;
  const [loaded, setLoaded] = useState<DistributorFullProfile | null>(null);
  const [initial, setInitial] = useState<Form | null>(null);
  const [f, setF] = useState<Form | null>(null);
  const [pickVillage, setPickVillage] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  /** The last save answered 409: the profile changed meanwhile and must be reloaded. */
  const [conflict, setConflict] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [saving, setSaving] = useState(false);
  /** The row shown now: a late answer for a row selected earlier is dropped. */
  const currentId = useRef(id);

  const load = useCallback(() => {
    if (!id) return;
    verificationApi
      .get(id)
      .then((p) => {
        if (currentId.current !== id || p.id !== id) return;
        setLoaded(p);
        setInitial(fromProfile(p));
        setF(fromProfile(p));
      })
      .catch((e) => {
        if (currentId.current === id) setError(toApiError(e).message);
      });
  }, [id]);

  useEffect(() => {
    currentId.current = id;
    setLoaded(null);
    setInitial(null);
    setF(null);
    setPickVillage(false);
    setErrors({});
    setError(null);
    setConflict(false);
    load();
  }, [load]);

  /** Fetch the profile again after a 409; the form starts over from the new values. */
  function reload() {
    setErrors({});
    setError(null);
    setConflict(false);
    setPickVillage(false);
    load();
  }

  // Never show or save a profile that is not the selected row's.
  const profile = loaded && loaded.id === id ? loaded : null;
  /** A submitted or approved profile must stay complete (the server refuses to clear a required field); a draft may be partial. */
  const complete = profile?.verificationStatus === 'APPROVED' || profile?.verificationStatus === 'PENDING_VERIFICATION';

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => (x ? { ...x, [k]: v } : x));
  const busyUpload = (b: boolean) => setUploading((n) => n + (b ? 1 : -1));
  const err = (k: string) => errors[k];

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!f || !initial || !profile) return;
    const body = changedFields(initial, f);
    setConflict(false);
    if (!Object.keys(body).length) return setError('Nothing has changed.');
    const fe = validate(body, f, profile.mobile);
    setErrors(fe);
    if (Object.keys(fe).length) return setError('Check the highlighted fields.');
    setSaving(true);
    setError(null);
    try {
      // The version the admin saw: a change made meanwhile (app edit, submit, decision) answers 409.
      const next = await distributorsBusinessApi.correct(profile.id, { ...body, expectedUpdatedAt: profile.updatedAt });
      toast.success(`${next.businessName}: business profile corrected`);
      onSaved?.(next);
      onClose();
    } catch (er) {
      const apiErr = toApiError(er);
      const serverFe = normaliseKeys(apiErr.fieldErrors);
      setErrors(serverFe);
      setConflict(apiErr.status === 409);
      setError(saveErrorText(apiErr.message, serverFe));
    } finally {
      setSaving(false);
    }
  }

  const unitOptions = (units.data ?? []).filter((u) => u.isActive || u.id === f?.landUnitId).map((u) => ({ value: u.id, label: u.name }));
  const cropChoices = (crops.data ?? []).filter((c) => c.isActive || f?.cropIds.includes(c.id));

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="2xl"
      title={distributor ? `Correct business profile: ${distributor.businessName}` : ''}
      description="Changes apply at once, sensitive fields included, and are recorded in the audit log. The verification status does not change."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="correct-profile-form" loading={saving} disabled={!f || uploading > 0}>
            Save corrections
          </Button>
        </>
      }
    >
      {!f || !profile ? (
        error ? (
          <Alert tone="error">{error}</Alert>
        ) : (
          <p className="text-sm text-slate-500">Loading…</p>
        )
      ) : (
        <form id="correct-profile-form" onSubmit={onSubmit} noValidate className="space-y-4">
          {error && (
            <Alert tone="error">
              {error}
              {conflict && (
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                  Reload
                </Button>
              )}
            </Alert>
          )}

          <Section title="Personal & contact">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Owner name"
                required
                value={f.ownerName}
                onChange={(e) => set('ownerName', e.target.value)}
                error={err('ownerName')}
                maxLength={100}
              />
              <TextField
                label="Date of birth"
                required={complete}
                type="date"
                value={f.dateOfBirth}
                onChange={(e) => set('dateOfBirth', e.target.value)}
                error={err('dateOfBirth')}
                hint="At least 18 years old"
              />
              <TextField label="Registered mobile" value={profile.mobile} disabled hint="Change it with Edit in the row menu." />
              <TextField
                label="Family mobile"
                required={complete}
                inputMode="tel"
                value={f.familyMobile}
                onChange={(e) => set('familyMobile', e.target.value)}
                error={err('familyMobile')}
                maxLength={16}
              />
              <TextField
                label="Email (optional)"
                type="email"
                value={f.email}
                onChange={(e) => set('email', e.target.value)}
                error={err('email')}
                maxLength={255}
              />
              <div className="flex items-start gap-3">
                <ImageThumb fileKey={f.selfPhotoKey} alt="Self photo" className="size-16" />
                <FileField
                  label="Self photo"
                  required={complete}
                  purpose="DIST_SELF_PHOTO"
                  accept={PHOTO}
                  value={f.selfPhotoKey}
                  onChange={(k) => set('selfPhotoKey', k)}
                  onUploading={busyUpload}
                />
              </div>
            </div>
            {err('selfPhotoKey') && <p className="mt-1 text-xs text-red-600">{err('selfPhotoKey')}</p>}
          </Section>

          <Section title="Business & licence">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Firm name"
                required
                value={f.businessName}
                onChange={(e) => set('businessName', e.target.value)}
                error={err('businessName')}
                maxLength={150}
              />
              <TextField
                label="Licence number"
                required={complete}
                value={f.licenseNumber}
                onChange={(e) => set('licenseNumber', e.target.value)}
                error={err('licenseNumber')}
                maxLength={50}
              />
              <FileField
                label="Licence document (PDF, JPG or PNG)"
                required={complete}
                purpose="DIST_LICENSE_DOC"
                accept={DOC}
                value={f.licenseDocKey}
                onChange={(k) => set('licenseDocKey', k)}
                onUploading={busyUpload}
              />
              <TextField
                label="GSTIN (optional)"
                value={f.gstin}
                onChange={(e) => set('gstin', e.target.value)}
                error={err('gstin')}
                maxLength={15}
              />
            </div>
            {err('licenseDocKey') && <p className="mt-1 text-xs text-red-600">{err('licenseDocKey')}</p>}
          </Section>

          <Section title="Address & map">
            <div className="grid gap-4 sm:grid-cols-2">
              <TextArea
                className="sm:col-span-2"
                label="Address"
                required={complete}
                rows={2}
                value={f.addressLine}
                onChange={(e) => set('addressLine', e.target.value)}
                error={err('addressLine')}
                maxLength={250}
              />
              <div className="sm:col-span-2">
                <p className={cn('mb-1 text-sm font-medium text-slate-700', complete && REQUIRED_MARK)}>Village</p>
                <p className="mb-2 text-sm text-slate-800">
                  {f.villagePath || <span className="text-slate-400">Not chosen</span>}{' '}
                  <button type="button" className="ml-2 text-brand-700 underline" onClick={() => setPickVillage((v) => !v)}>
                    {pickVillage ? 'Keep this village' : 'Change village'}
                  </button>
                </p>
                {pickVillage && (
                  <LocationCascade
                    target="VILLAGE"
                    onPick={(loc, path) => {
                      setF((x) => (x ? { ...x, villageId: loc.id, villagePath: path.join(', ') } : x));
                      setPickVillage(false);
                    }}
                  />
                )}
                {err('villageId') && <p className="mt-1 text-xs text-red-600">{err('villageId')}</p>}
              </div>
              <TextField
                label="PIN code"
                required={complete}
                inputMode="numeric"
                value={f.pinCode}
                onChange={(e) => set('pinCode', e.target.value)}
                error={err('pinCode')}
                maxLength={6}
              />
              <TextField
                label="Map address (optional)"
                value={f.mapAddress}
                onChange={(e) => set('mapAddress', e.target.value)}
                error={err('mapAddress')}
                maxLength={300}
              />
              <TextField
                label="Latitude"
                required={complete}
                inputMode="decimal"
                value={f.latitude}
                onChange={(e) => set('latitude', e.target.value)}
                error={err('latitude')}
                placeholder="18.520430"
              />
              <TextField
                label="Longitude"
                required={complete}
                inputMode="decimal"
                value={f.longitude}
                onChange={(e) => set('longitude', e.target.value)}
                error={err('longitude')}
                placeholder="73.856743"
              />
            </div>
          </Section>

          <Section title="Photos">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-start gap-3">
                <ImageThumb fileKey={f.shopPhotoKey} alt="Shop front photo" className="size-16" />
                <FileField
                  label="Shop front photo"
                  required={complete}
                  purpose="DIST_SHOP_PHOTO"
                  accept={PHOTO}
                  value={f.shopPhotoKey}
                  onChange={(k) => set('shopPhotoKey', k)}
                  onUploading={busyUpload}
                />
              </div>
              <div>
                <p className="text-sm font-medium text-slate-700">
                  Additional photos <span className="font-normal text-slate-500">(up to {MAX_PHOTOS})</span>
                </p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {f.additionalPhotoKeys.map((k, i) => (
                    <div key={k} className="relative">
                      <ImageThumb fileKey={k} alt={`Additional photo ${i + 1}`} className="size-16" />
                      <button
                        type="button"
                        aria-label={`Remove additional photo ${i + 1}`}
                        className="absolute -top-1.5 -right-1.5 rounded-full bg-white p-0.5 text-slate-600 shadow ring-1 ring-slate-200 hover:text-red-600"
                        onClick={() =>
                          set(
                            'additionalPhotoKeys',
                            f.additionalPhotoKeys.filter((x) => x !== k),
                          )
                        }
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
                {f.additionalPhotoKeys.length < MAX_PHOTOS && (
                  <div className="mt-2">
                    <FileField
                      label="Add a photo"
                      purpose="DIST_OFFICE_PHOTO"
                      accept={PHOTO}
                      value={null}
                      onChange={(k) => k && setF((x) => (x ? { ...x, additionalPhotoKeys: [...x.additionalPhotoKeys, k] } : x))}
                      onUploading={busyUpload}
                    />
                  </div>
                )}
                {err('additionalPhotoKeys') && <p className="mt-1 text-xs text-red-600">{err('additionalPhotoKeys')}</p>}
              </div>
            </div>
          </Section>

          <Section title="Agricultural details">
            <div className="grid gap-4 sm:grid-cols-3">
              <TextField
                label="Land area (optional)"
                inputMode="decimal"
                value={f.landArea}
                onChange={(e) => set('landArea', e.target.value)}
                error={err('landArea')}
              />
              <Select
                label="Land unit"
                required={!!f.landArea.trim()}
                placeholder="Choose the unit"
                options={unitOptions}
                value={f.landUnitId}
                onChange={(e) => set('landUnitId', e.target.value)}
                error={err('landUnitId')}
              />
              <Select
                label="SCT Vedic user"
                required={complete}
                placeholder="Not answered"
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'no', label: 'No' },
                ]}
                value={f.isSctVedicUser}
                onChange={(e) => set('isSctVedicUser', e.target.value as Form['isSctVedicUser'])}
                error={err('isSctVedicUser')}
              />
            </div>
            <fieldset className="mt-4">
              <legend className="mb-1 text-sm font-medium text-slate-700">Crops (optional)</legend>
              <div className="flex max-h-32 flex-wrap gap-x-5 gap-y-1 overflow-y-auto">
                {cropChoices.map((c) => (
                  <Checkbox
                    key={c.id}
                    label={c.name}
                    checked={f.cropIds.includes(c.id)}
                    onChange={(e) => set('cropIds', e.target.checked ? [...f.cropIds, c.id] : f.cropIds.filter((x) => x !== c.id))}
                  />
                ))}
                {!cropChoices.length && <span className="text-sm text-slate-400">{crops.loading ? 'Loading…' : 'No crops'}</span>}
              </div>
              {err('cropIds') && <p className="mt-1 text-xs text-red-600">{err('cropIds')}</p>}
            </fieldset>
          </Section>

          <Section title="Offices">
            <div className="space-y-3">
              {f.offices.map((o, i) => (
                <div key={i} className="grid items-start gap-3 sm:grid-cols-[1fr_2fr_auto]">
                  <TextField
                    label={`Office ${i + 1} name`}
                    required
                    value={o.name}
                    onChange={(e) =>
                      set(
                        'offices',
                        f.offices.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    error={err(`offices.${i}.name`)}
                    maxLength={100}
                  />
                  <TextField
                    label={`Office ${i + 1} address`}
                    required
                    value={o.address}
                    onChange={(e) =>
                      set(
                        'offices',
                        f.offices.map((x, j) => (j === i ? { ...x, address: e.target.value } : x)),
                      )
                    }
                    error={err(`offices.${i}.address`)}
                    maxLength={250}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-6"
                    aria-label={`Remove office ${i + 1}`}
                    onClick={() =>
                      set(
                        'offices',
                        f.offices.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              {err('offices') && <p className="text-xs text-red-600">{err('offices')}</p>}
              {f.offices.length < MAX_OFFICES && (
                <Button type="button" variant="secondary" onClick={() => set('offices', [...f.offices, { name: '', address: '' }])}>
                  <Plus className="size-4" /> Add office
                </Button>
              )}
            </div>
          </Section>

          <Section title="Field officers">
            <div className="space-y-3">
              <LabeledSwitch
                label="Field officer appointed"
                checked={f.fieldOfficerAppointed}
                onChange={(v) => set('fieldOfficerAppointed', v)}
                hint="At least one field officer is needed when on. Each mobile must be unique across all Distributors."
              />
              {f.fieldOfficers.map((o, i) => (
                <div key={i} className="grid items-start gap-3 sm:grid-cols-[2fr_1fr_auto]">
                  <TextField
                    label={`Field officer ${i + 1} name`}
                    required
                    value={o.name}
                    onChange={(e) =>
                      set(
                        'fieldOfficers',
                        f.fieldOfficers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    error={err(`fieldOfficers.${i}.name`)}
                    maxLength={100}
                  />
                  <TextField
                    label={`Field officer ${i + 1} mobile`}
                    required
                    inputMode="tel"
                    value={o.mobile}
                    onChange={(e) =>
                      set(
                        'fieldOfficers',
                        f.fieldOfficers.map((x, j) => (j === i ? { ...x, mobile: e.target.value } : x)),
                      )
                    }
                    error={err(`fieldOfficers.${i}.mobile`)}
                    maxLength={16}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="mt-6"
                    aria-label={`Remove field officer ${i + 1}`}
                    onClick={() =>
                      set(
                        'fieldOfficers',
                        f.fieldOfficers.filter((_, j) => j !== i),
                      )
                    }
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))}
              {err('fieldOfficers') && <p className="text-xs text-red-600">{err('fieldOfficers')}</p>}
              {f.fieldOfficers.length < MAX_OFFICERS && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => set('fieldOfficers', [...f.fieldOfficers, { name: '', mobile: '' }])}
                >
                  <Plus className="size-4" /> Add field officer
                </Button>
              )}
            </div>
          </Section>

          {Object.keys(errors).some((k) => !k.includes('.') && !(k in fieldLabelsShown)) && (
            <Alert tone="error">
              {Object.entries(errors)
                .filter(([k]) => !k.includes('.') && !(k in fieldLabelsShown))
                .map(([k, v]) => `${fieldLabel(k)}: ${v}`)
                .join(' · ')}
            </Alert>
          )}
        </form>
      )}
    </Modal>
  );
}

/** Field errors shown next to their inputs; anything else is listed at the bottom. */
const fieldLabelsShown: Record<string, true> = Object.fromEntries(
  [
    'ownerName',
    'dateOfBirth',
    'familyMobile',
    'email',
    'selfPhotoKey',
    'businessName',
    'licenseNumber',
    'licenseDocKey',
    'gstin',
    'addressLine',
    'villageId',
    'pinCode',
    'mapAddress',
    'latitude',
    'longitude',
    'additionalPhotoKeys',
    'landArea',
    'landUnitId',
    'isSctVedicUser',
    'cropIds',
    'offices',
    'fieldOfficers',
  ].map((k) => [k, true as const]),
);
