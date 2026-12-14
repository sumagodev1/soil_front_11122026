import { useEffect, useRef, useState, type FormEvent } from 'react';
import { farmerEnquiriesApi, type FarmerEnquiryDetail } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, formatDay, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { AssignedVisitDetailModal } from './AssignedVisitDetailModal';
import { AssignVisitModal } from './AssignVisitModal';
import { OfficerVisitDetailModal } from './OfficerVisitDetailModal';
import { counter, lengthError } from './officerVisitParts';
import {
  AssignedStatusBadge,
  CLOSING_REMARKS_MAX,
  CLOSING_REMARKS_MIN,
  EnquiryStatusBadge,
  LocationFlagBadge,
  NO_ENQUIRY_ACCESS,
  VISIT_TYPE_LABEL,
} from './visitParts';

/**
 * Farmer Enquiry (GET /farmer-enquiries/:id, officer_visits:view): person, mobile, area, address, crops, details, status, visits, assigned visits; Assign Visit (create), Close Enquiry (edit, remarks 10–300). A 403 closes with NO_ENQUIRY_ACCESS.
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface EnquiryDetailModalProps {
  enquiryId: string | null;
  onClose(): void;
  onChanged?(): void;
}

/**
 * One Farmer Enquiry (A11 View). Visits open the visit dialog; assigned visits open their dialog. While the enquiry is
 * not CLOSED: Assign Visit (officer_visits:create; the enquiry's officer must be ACTIVE) and Close Enquiry
 * (officer_visits:edit; Closing Remarks 10–300; open assigned visits on it are cancelled). Resets when `enquiryId` changes.
 */
export function EnquiryDetailModal({ enquiryId, onClose, onChanged }: EnquiryDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<FarmerEnquiryDetail>(enquiryId, farmerEnquiriesApi.get);
  const q = detail.data && detail.data.id === enquiryId ? detail.data : null;
  const loadError = detail.error;
  const [closing, setClosing] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [assignedId, setAssignedId] = useState<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_ENQUIRY_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setClosing(false);
    setRemarks('');
    setRemarksError(null);
    setServer(null);
    setAssigning(false);
    setVisitId(null);
    setAssignedId(null);
  }, [enquiryId]);

  const reload = () => void detail.reload();
  const isOpen = !!q && q.status !== 'CLOSED';
  const canAssign = can('officer_visits:create') && isOpen;
  const officerActive = q?.officer.status === 'ACTIVE';
  const canClose = can('officer_visits:edit') && isOpen;
  const canOpen = can('officer_visits:view');
  const childChanged = () => {
    reload();
    onChanged?.();
  };

  async function closeEnquiry(e: FormEvent) {
    e.preventDefault();
    if (!q) return;
    const err = lengthError('Closing remarks', remarks, CLOSING_REMARKS_MIN, CLOSING_REMARKS_MAX);
    setRemarksError(err);
    setServer(null);
    if (err) return;
    setSaving(true);
    try {
      const next = await farmerEnquiriesApi.close(q.id, { closingRemarks: remarks.trim(), expectedUpdatedAt: q.updatedAt });
      detail.setData(next);
      setClosing(false);
      setRemarks('');
      toast.success('Enquiry closed.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.closingRemarks']) setRemarksError(f.fields['body.closingRemarks']);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Modal
        open={!!enquiryId && !assigning && !visitId && !assignedId}
        onClose={onClose}
        busy={saving}
        size="xl"
        title={q ? `Enquiry: ${q.personName}` : 'Farmer enquiry'}
        description={q ? `${q.officer.name} (${q.officer.code}) · created ${formatDateTime(q.createdAt)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Done
          </Button>
        }
      >
        {loadError?.status === 403 ? null : loadError && !q ? (
          <Alert tone="error">
            {loadError.message}
            <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
              Retry
            </Button>
          </Alert>
        ) : !q ? (
          <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
            <Spinner /> Loading enquiry…
          </p>
        ) : (
          <div className="space-y-4">
            {loadError && (
              <Alert tone="error">
                Could not refresh the enquiry: {loadError.message}
                <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                  Retry
                </Button>
              </Alert>
            )}
            <Section title="Enquiry">
              <div className="mb-3">
                <EnquiryStatusBadge status={q.status} />
              </div>
              <Fields>
                <Field label="Person">{q.personName}</Field>
                <Field label="Mobile">
                  <span className="tabular-nums">{q.mobile}</span>
                </Field>
                <Field label="Village">{q.village}</Field>
                <Field label="Taluka / District">
                  {q.taluka.name}, {q.district.name}
                </Field>
                <Field label="Address / landmark">{q.addressLandmark}</Field>
                <Field label="Crops of interest">{q.cropsOfInterest}</Field>
                <Field label="Details">
                  <span className="whitespace-pre-line">{q.enquiryDetails}</span>
                </Field>
                <Field label="Officer">
                  <span className="font-medium">{q.officer.name}</span>{' '}
                  <span className="font-mono text-xs text-slate-500">{q.officer.code}</span>
                  {q.officer.designation ? ` · ${q.officer.designation.name}` : ''}
                  {q.officer.status !== 'ACTIVE' ? ` · ${q.officer.status.toLowerCase()}` : ''}
                </Field>
                <Field label="Created">{formatDateTime(q.createdAt)}</Field>
                {q.closedAt && (
                  <Field label="Closed">
                    {formatDateTime(q.closedAt)}
                    {q.closedBy ? ` · ${q.closedBy.name} (${q.closedBy.kind === 'ADMIN' ? 'Admin' : 'Officer'})` : ''}
                  </Field>
                )}
                {q.closingRemarks && (
                  <Field label="Closing remarks">
                    <span className="whitespace-pre-line">{q.closingRemarks}</span>
                  </Field>
                )}
              </Fields>
            </Section>

            <Section title={`Visits (${q.visits.length})`}>
              {q.visits.length === 0 ? (
                <p className="text-sm text-slate-500">No visits recorded yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100" aria-label="Visits">
                  {q.visits.map((v) => (
                    <li key={v.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="space-y-0.5">
                        <span className="block text-slate-900">
                          {formatDateTime(v.visitedAt)} · {v.purpose.name}
                        </span>
                        <span className="flex flex-wrap items-center gap-1 text-xs text-slate-500">
                          {v.officer.name} · {VISIT_TYPE_LABEL[v.visitType] ?? v.visitType}
                          <LocationFlagBadge flag={v.locationFlag} />
                          {v.hasAdminRemarks && <Badge tone="blue">Admin remarks</Badge>}
                        </span>
                      </span>
                      {canOpen && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="px-2 py-1"
                          aria-label={`Open visit of ${formatDateTime(v.visitedAt)}`}
                          onClick={() => setVisitId(v.id)}
                        >
                          Open
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section title={`Assigned visits (${q.assignedVisits.length})`}>
              {q.assignedVisits.length === 0 ? (
                <p className="text-sm text-slate-500">No visits assigned.</p>
              ) : (
                <ul className="divide-y divide-slate-100" aria-label="Assigned visits">
                  {q.assignedVisits.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                      <span className="space-y-0.5">
                        <span className="flex flex-wrap items-center gap-2 text-slate-900">
                          Due {formatDay(a.dueDate)} <AssignedStatusBadge status={a.status} />
                        </span>
                        <span className="line-clamp-1 block text-xs text-slate-500" title={a.instructions}>
                          {a.instructions}
                        </span>
                      </span>
                      {canOpen && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="px-2 py-1"
                          aria-label={`Open assigned visit due ${formatDay(a.dueDate)}`}
                          onClick={() => setAssignedId(a.id)}
                        >
                          Open
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            {(canAssign || canClose) && (
              <Section title="Actions">
                {!closing ? (
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-2">
                      {canAssign && (
                        <Button variant="secondary" disabled={!officerActive} onClick={() => setAssigning(true)}>
                          Assign Visit
                        </Button>
                      )}
                      {canClose && (
                        <Button
                          variant="danger"
                          onClick={() => {
                            setClosing(true);
                            setServer(null);
                          }}
                        >
                          Close Enquiry
                        </Button>
                      )}
                    </div>
                    {canAssign && !officerActive && (
                      <p className="text-xs text-slate-500">The officer is not active: a visit cannot be assigned to them.</p>
                    )}
                  </div>
                ) : (
                  <form className="space-y-2" onSubmit={closeEnquiry} noValidate>
                    <TextArea
                      label="Closing remarks"
                      required
                      rows={3}
                      maxLength={CLOSING_REMARKS_MAX}
                      value={remarks}
                      data-autofocus
                      error={remarksError ?? undefined}
                      hint={counter(
                        remarks,
                        CLOSING_REMARKS_MAX,
                        `At least ${CLOSING_REMARKS_MIN} characters. Open assigned visits on this enquiry are cancelled.`,
                      )}
                      onChange={(e) => setRemarks(e.target.value)}
                    />
                    <FailureAlert error={server} onReload={reload} />
                    <div className="flex justify-end gap-2">
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={saving}
                        onClick={() => {
                          setClosing(false);
                          setRemarksError(null);
                        }}
                      >
                        Keep open
                      </Button>
                      <Button type="submit" variant="danger" loading={saving}>
                        Close Enquiry
                      </Button>
                    </div>
                  </form>
                )}
              </Section>
            )}
          </div>
        )}
      </Modal>
      {q && (
        <AssignVisitModal
          open={assigning}
          officerId={q.officer.id}
          enquiryId={q.id}
          onClose={() => setAssigning(false)}
          onSaved={() => {
            setAssigning(false);
            childChanged();
          }}
        />
      )}
      <OfficerVisitDetailModal visitId={visitId} onClose={() => setVisitId(null)} onChanged={childChanged} />
      <AssignedVisitDetailModal assignedVisitId={assignedId} onClose={() => setAssignedId(null)} onChanged={childChanged} />
    </>
  );
}
