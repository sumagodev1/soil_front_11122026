import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { officerVisitsApi, type OfficerVisitDetail } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, MapLink, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, formatDay, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { counter } from './officerVisitParts';
import {
  ADMIN_REMARKS_MAX,
  EnquiryStatusBadge,
  formatDistance,
  LocationFlagBadge,
  NO_OFFICER_VISIT_ACCESS,
  VISIT_TYPE_LABEL,
  VisitPhotoList,
} from './visitParts';

/**
 * Officer visit (GET /officer-visits/:id, officer_visits:view): officer, farmer / enquiry, visit type, purpose, activities, outcome, next follow-up, remarks, VisitPhotoList, address, distance + flag, assigned visit, Admin Remarks (officer_visits:edit, POST :id/remarks). A 403 closes with NO_OFFICER_VISIT_ACCESS. Also opened from the farmer Visits tab (FE-1) and critical farmer follow-ups (FE-1).
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface OfficerVisitDetailModalProps {
  visitId: string | null;
  onClose(): void;
  onChanged?(): void;
}

/**
 * One Officer visit (A12 View Visit). The visit proof is read-only; with officer_visits:edit the Admin Remarks can be
 * set, replaced or cleared ('' clears; ≤ 500; stale record → 409 with Reload). Resets whenever `visitId` changes.
 */
export function OfficerVisitDetailModal({ visitId, onClose, onChanged }: OfficerVisitDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<OfficerVisitDetail>(visitId, officerVisitsApi.get);
  const v = detail.data && detail.data.id === visitId ? detail.data : null;
  const loadError = detail.error;
  const [editing, setEditing] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_OFFICER_VISIT_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setEditing(false);
    setRemarks('');
    setRemarksError(null);
    setServer(null);
  }, [visitId]);

  const reload = () => void detail.reload();
  const canEdit = can('officer_visits:edit');
  const canViewFarmer = can('farmers:view');
  const canViewEnquiry = can('officer_visits:view');

  function startEdit() {
    setRemarks(v?.adminRemarks ?? '');
    setRemarksError(null);
    setServer(null);
    setEditing(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!v) return;
    const text = remarks.trim();
    if (text.length > ADMIN_REMARKS_MAX) {
      setRemarksError(`Admin remarks can be at most ${ADMIN_REMARKS_MAX} characters.`);
      return;
    }
    setRemarksError(null);
    setServer(null);
    setSaving(true);
    try {
      const next = await officerVisitsApi.saveRemarks(v.id, { adminRemarks: text, expectedUpdatedAt: v.updatedAt });
      detail.setData(next);
      setEditing(false);
      toast.success(text ? 'Admin remarks saved.' : 'Admin remarks cleared.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.adminRemarks']) setRemarksError(f.fields['body.adminRemarks']);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  const target = v?.farmer ? v.farmer.name : v?.enquiry ? v.enquiry.personName : null;

  return (
    <Modal
      open={!!visitId}
      onClose={onClose}
      busy={saving}
      size="xl"
      title={v ? `Visit to ${target ?? '—'}` : 'Officer visit'}
      description={v ? `${v.officer.name} (${v.officer.code}) · ${formatDateTime(v.visitedAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !v ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !v ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading visit…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <Alert tone="error">
              Could not refresh the visit: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}
          <Section title="Visit">
            <div className="mb-3 flex flex-wrap items-center gap-1">
              <Badge tone="brand">{VISIT_TYPE_LABEL[v.visitType] ?? v.visitType}</Badge>
              {v.criticalFollowUp && <Badge tone="red">Critical follow-up</Badge>}
              <LocationFlagBadge flag={v.locationFlag} />
            </div>
            <Fields>
              <Field label="Officer">
                <span className="font-medium">{v.officer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{v.officer.code}</span>
                {v.officer.designation ? ` · ${v.officer.designation.name}` : ''}
                {v.officer.status !== 'ACTIVE' ? ` · ${v.officer.status.toLowerCase()}` : ''}
              </Field>
              {v.farmer && (
                <Field label="Farmer">
                  {canViewFarmer ? (
                    <Link to={`/profiles/farmers/${v.farmer.id}`} className="text-brand-700 underline" onClick={onClose}>
                      {v.farmer.name}
                    </Link>
                  ) : (
                    v.farmer.name
                  )}{' '}
                  <span className="font-mono text-xs text-slate-500">{v.farmer.code}</span>
                  <span className="block text-xs text-slate-500">{v.farmer.villagePath}</span>
                </Field>
              )}
              {v.enquiry && (
                <Field label="Farmer enquiry">
                  {canViewEnquiry ? (
                    <Link
                      to={`/field/farmer-enquiries?open=${encodeURIComponent(v.enquiry.id)}`}
                      className="text-brand-700 underline"
                      onClick={onClose}
                    >
                      {v.enquiry.personName}
                    </Link>
                  ) : (
                    v.enquiry.personName
                  )}{' '}
                  <EnquiryStatusBadge status={v.enquiry.status} />
                  <span className="block text-xs text-slate-500">
                    {[v.enquiry.village, v.enquiry.areaPath].filter(Boolean).join(', ')} · {v.enquiry.mobile}
                  </span>
                </Field>
              )}
              <Field label="Purpose">{v.purpose.name}</Field>
              <Field label="Visited at">{formatDateTime(v.visitedAt)}</Field>
              {v.assignedVisitId && (
                <Field label="Assigned visit">
                  <Link
                    to={`/field/officer-visits?tab=assigned&assigned=${encodeURIComponent(v.assignedVisitId)}`}
                    className="text-brand-700 underline"
                    onClick={onClose}
                  >
                    View assigned visit
                  </Link>
                </Field>
              )}
              <Field label="Next follow-up">{v.nextFollowUpDate ? formatDay(v.nextFollowUpDate) : null}</Field>
            </Fields>
          </Section>

          <Section title="Activities and outcome">
            <Fields>
              <Field label="Activities performed">
                <span className="whitespace-pre-line">{v.activitiesPerformed}</span>
              </Field>
              <Field label="Visit outcome">
                <span className="whitespace-pre-line">{v.visitOutcome}</span>
              </Field>
              <Field label="Officer remarks">{v.remarks ? <span className="whitespace-pre-line">{v.remarks}</span> : null}</Field>
            </Fields>
          </Section>

          <Section title="Location">
            <Fields>
              <Field label="Location check">
                <span className="inline-flex flex-wrap items-center gap-2">
                  <LocationFlagBadge flag={v.locationFlag} />
                  <span>
                    {v.distanceFromFarmM != null ? `${formatDistance(v.distanceFromFarmM)} from the farm` : 'No farm location to compare'}
                  </span>
                </span>
              </Field>
              <Field label="Mismatch distance">{`${formatDistance(v.mismatchThresholdM)} (setting when saved)`}</Field>
              <Field label="Coordinates">
                <span className="tabular-nums">
                  {v.location.latitude}, {v.location.longitude} · ±{Math.round(v.location.accuracyM)} m
                </span>{' '}
                <MapLink lat={v.location.latitude} lng={v.location.longitude} />
              </Field>
              <Field label="Address">{v.location.address}</Field>
            </Fields>
          </Section>

          <Section title="Photos">
            <VisitPhotoList photos={v.photos} farm={v.farmLocation} />
          </Section>

          <Section title="Admin remarks">
            {!editing ? (
              <div className="space-y-2">
                {v.adminRemarks ? (
                  <>
                    <p className="text-sm whitespace-pre-line text-slate-800">{v.adminRemarks}</p>
                    {v.adminRemarksAt && (
                      <p className="text-xs text-slate-500">
                        {formatDateTime(v.adminRemarksAt)}
                        {v.adminRemarksBy ? ` · ${v.adminRemarksBy.name}` : ''}
                      </p>
                    )}
                  </>
                ) : (
                  <p className="text-sm text-slate-500">No admin remarks.</p>
                )}
                {canEdit && (
                  <Button variant="secondary" onClick={startEdit}>
                    {v.adminRemarks ? 'Edit admin remarks' : 'Add admin remarks'}
                  </Button>
                )}
              </div>
            ) : (
              <form className="space-y-2" onSubmit={save} noValidate>
                <TextArea
                  label="Admin remarks"
                  rows={3}
                  maxLength={ADMIN_REMARKS_MAX}
                  value={remarks}
                  data-autofocus
                  error={remarksError ?? undefined}
                  hint={counter(remarks, ADMIN_REMARKS_MAX, 'Leave empty to clear. The visit proof never changes.')}
                  onChange={(e) => setRemarks(e.target.value)}
                />
                <FailureAlert error={server} onReload={reload} />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" loading={saving}>
                    Save remarks
                  </Button>
                </div>
              </form>
            )}
          </Section>
        </div>
      )}
    </Modal>
  );
}
