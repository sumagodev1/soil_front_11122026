import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  DEALER_ENQUIRY_STATUS_LABEL,
  DEALER_QUESTIONS,
  DEALER_REMARKS_MAX,
  dealerEnquiriesApi,
  type DealerEnquiryDetail,
  type DealerEnquiryStatus,
} from '@/api/monitoring.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { DetailBody } from '@/pages/field/farmVisitParts';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { shownError, useCloseOnDenied } from './cropResultParts';
import { answerText, CallLink, DealerStatusBadge, FINAL_STATUS_NOTE, NO_DEALER_ENQUIRY_ACCESS, REMARKS_PRIVATE_NOTE } from './dealerParts';

/** Props are FIXED by the step 19 contract (FE-2 owns the body). */
export interface DealerEnquiryDetailModalProps {
  /** null = closed. */
  enquiryId: string | null;
  onClose(): void;
  /** Called after a status / remarks change so the list / counts reload. */
  onChanged?(): void;
}

/** The enquiry shown: the one asked for, or one of its previous enquiries opened in place (until `enquiryId` changes). */
function useShownId(enquiryId: string | null) {
  const [state, setState] = useState<{ base: string | null; id: string | null }>({ base: enquiryId, id: enquiryId });
  const shown = state.base === enquiryId ? state.id : enquiryId;
  return [shown, (id: string) => setState({ base: enquiryId, id })] as const;
}

/**
 * One dealer enquiry (GET /dealer-enquiries/:id, dealer_enquiries:view): the applicant (Call applicant), the farmer
 * record (link with farmers:view, or "Farmer record deleted"), the four answers, the status timeline (who, when,
 * remarks), the earlier enquiries of the same mobile (open in place) and, with dealer_enquiries:edit, Update Status:
 * the current status and the allowed next ones, Admin Remarks (≤ 500, Admin Panel only) and Save (expectedUpdatedAt;
 * a 409 offers Reload). Approved / Rejected cannot change status; their remarks can. A 403 closes with a "no access"
 * toast, a 404 with the server's message. Resets on id change.
 */
export function DealerEnquiryDetailModal({ enquiryId, onClose, onChanged }: DealerEnquiryDetailModalProps) {
  const { can } = useCan();
  const [shownId, showId] = useShownId(enquiryId);
  const detail = useDetail<DealerEnquiryDetail>(shownId, dealerEnquiriesApi.get);
  const d = detail.data && detail.data.id === shownId ? detail.data : null;
  useCloseOnDenied(detail.error, NO_DEALER_ENQUIRY_ACCESS, onClose);
  const canEdit = can('dealer_enquiries:edit');

  const [status, setStatus] = useState<DealerEnquiryStatus | ''>('');
  const [remarks, setRemarks] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ status?: string; remarks?: string }>({});
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  // The form starts from the enquiry as loaded (another enquiry, or the same one reloaded / saved).
  const dId = d?.id;
  const dUpdatedAt = d?.updatedAt;
  const dStatus = d?.status;
  const dRemarks = d?.adminRemarks;
  useEffect(() => {
    setStatus(dStatus ?? '');
    setRemarks(dRemarks ?? '');
    setFieldErrors({});
    setServer(null);
  }, [dId, dUpdatedAt, dStatus, dRemarks]);

  const final = !!d && d.allowedStatuses.length === 0;
  const trimmed = remarks.trim();
  const remarksChanged = !!d && trimmed !== (d.adminRemarks ?? '');
  const statusChanged = !!d && !!status && status !== d.status;
  const dirty = statusChanged || remarksChanged;

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!d || !status) return;
    setServer(null);
    if (trimmed.length > DEALER_REMARKS_MAX) {
      setFieldErrors({ remarks: `Admin remarks: at most ${DEALER_REMARKS_MAX} characters` });
      return;
    }
    setFieldErrors({});
    if (!dirty) return;
    setSaving(true);
    try {
      // Remarks are sent only when changed (omitted keeps them; '' clears them).
      const next = await dealerEnquiriesApi.setStatus(d.id, {
        status,
        ...(remarksChanged ? { remarks: trimmed } : {}),
        expectedUpdatedAt: d.updatedAt,
      });
      detail.setData(next);
      toast.success(
        statusChanged ? `Enquiry moved to ${DEALER_ENQUIRY_STATUS_LABEL[next.status] ?? next.status}.` : 'Admin remarks saved.',
      );
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      const fields = { status: f.fields['body.status'], remarks: f.fields['body.remarks'] };
      if (fields.status || fields.remarks) setFieldErrors(fields);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  const statusOptions = d
    ? [d.status, ...d.allowedStatuses.filter((s) => s !== d.status)].map((s) => ({
        value: s,
        label: s === d.status ? `${DEALER_ENQUIRY_STATUS_LABEL[s]} (current)` : DEALER_ENQUIRY_STATUS_LABEL[s],
      }))
    : [];

  return (
    <Modal
      open={!!enquiryId}
      onClose={onClose}
      busy={saving}
      size="xl"
      title={d ? `Dealer enquiry ${d.enquiryNo}` : 'Dealer enquiry'}
      description={d ? `${d.applicant.name} · submitted ${formatDateTime(d.submittedAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Done
        </Button>
      }
    >
      <DetailBody error={shownError(detail.error)} ready={!!d} loadingLabel="Loading enquiry…" onRetry={() => void detail.reload()}>
        {() =>
          d && (
            <>
              {shownId !== enquiryId && (
                <Alert tone="info">
                  Showing an earlier enquiry of this mobile.{' '}
                  <Button type="button" variant="ghost" className="px-2 py-0.5" onClick={() => enquiryId && showId(enquiryId)}>
                    Back to the enquiry
                  </Button>
                </Alert>
              )}
              <Section title="Applicant">
                <div className="mb-3 flex flex-wrap items-center gap-2">
                  <DealerStatusBadge status={d.status} />
                  <span className="text-xs text-slate-500">Last status change {formatDateTime(d.statusChangedAt)}</span>
                </div>
                <Fields>
                  <Field label="Name">{d.applicant.name}</Field>
                  <Field label="Mobile">
                    <span className="inline-flex flex-wrap items-center gap-3">
                      <span className="tabular-nums">{d.applicant.mobile}</span>
                      <CallLink mobile={d.applicant.mobile} label="Call applicant" />
                    </span>
                  </Field>
                  <Field label="Village">{d.village?.name ?? null}</Field>
                  <Field label="Taluka">{d.taluka?.name ?? null}</Field>
                  <Field label="District">{d.district?.name ?? null}</Field>
                  <Field label="Farmer record">
                    {d.farmer.deleted ? (
                      <span className="text-slate-500">
                        Farmer record deleted <span className="font-mono text-xs">({d.farmer.code})</span>
                      </span>
                    ) : can('farmers:view') ? (
                      <span>
                        <Link to={`/profiles/farmers/${d.farmer.id}`} className="font-medium text-brand-700 underline">
                          {d.farmer.name}
                        </Link>{' '}
                        <span className="font-mono text-xs text-slate-500">{d.farmer.code}</span>
                      </span>
                    ) : (
                      <span>
                        {d.farmer.name} <span className="font-mono text-xs text-slate-500">{d.farmer.code}</span>
                      </span>
                    )}
                  </Field>
                  <Field label="Submitted">{formatDateTime(d.submittedAt)}</Field>
                </Fields>
              </Section>

              <Section title="Answers">
                <Fields>
                  {DEALER_QUESTIONS.map((q) => (
                    <Field key={q.key} label={q.label}>
                      <span className="font-medium">{answerText(d.answers, q.key)}</span>
                    </Field>
                  ))}
                </Fields>
              </Section>

              <Section title="Update status">
                {canEdit ? (
                  <form className="space-y-3" onSubmit={save} noValidate>
                    {final && <p className="text-sm text-slate-600">{FINAL_STATUS_NOTE}</p>}
                    <Select
                      label="Status"
                      required
                      className="max-w-xs"
                      options={statusOptions}
                      value={status}
                      disabled={final}
                      error={fieldErrors.status}
                      onChange={(e) => setStatus(e.target.value as DealerEnquiryStatus)}
                    />
                    <TextArea
                      label="Admin remarks"
                      rows={3}
                      maxLength={DEALER_REMARKS_MAX}
                      value={remarks}
                      error={fieldErrors.remarks}
                      hint={`${remarks.length}/${DEALER_REMARKS_MAX} characters. ${REMARKS_PRIVATE_NOTE}`}
                      onChange={(e) => setRemarks(e.target.value)}
                    />
                    <FailureAlert
                      error={server}
                      onReload={() => {
                        setServer(null);
                        void detail.reload();
                      }}
                    />
                    <div className="flex justify-end">
                      <Button type="submit" loading={saving} disabled={!dirty}>
                        Save
                      </Button>
                    </div>
                  </form>
                ) : (
                  <Fields>
                    <Field label="Status">
                      <DealerStatusBadge status={d.status} />
                    </Field>
                    <Field label="Admin remarks">
                      {d.adminRemarks ? <span className="whitespace-pre-line">{d.adminRemarks}</span> : null}
                    </Field>
                  </Fields>
                )}
              </Section>

              <Section title="Status history">
                <ol className="space-y-2" aria-label="Status history">
                  {d.history.map((h) => (
                    <li key={h.id} className="border-l-2 border-slate-200 pl-3 text-sm">
                      <p className="flex flex-wrap items-center gap-2 text-slate-900">
                        {h.fromStatus ? (
                          <span>
                            {DEALER_ENQUIRY_STATUS_LABEL[h.fromStatus] ?? h.fromStatus} →{' '}
                            <span className="font-medium">{DEALER_ENQUIRY_STATUS_LABEL[h.toStatus] ?? h.toStatus}</span>
                          </span>
                        ) : (
                          <span className="font-medium">Submitted ({DEALER_ENQUIRY_STATUS_LABEL[h.toStatus] ?? h.toStatus})</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500">
                        {formatDateTime(h.at)} · {h.actorKind === 'FARMER' ? 'Farmer (app)' : (h.actor?.name ?? 'Admin')}
                      </p>
                      {h.remarks && <p className="whitespace-pre-line text-slate-700">{h.remarks}</p>}
                    </li>
                  ))}
                </ol>
              </Section>

              <Section title="Previous enquiries">
                {d.previous.length ? (
                  <ul className="space-y-1" aria-label="Previous enquiries">
                    {d.previous.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <Button
                          type="button"
                          variant="ghost"
                          className="px-2 py-0.5 font-mono text-brand-700"
                          aria-label={`Open enquiry ${p.enquiryNo}`}
                          disabled={saving}
                          onClick={() => showId(p.id)}
                        >
                          {p.enquiryNo}
                        </Button>
                        <DealerStatusBadge status={p.status} />
                        <span className="text-xs text-slate-500">{formatDateTime(p.submittedAt)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">No earlier enquiries from this mobile.</p>
                )}
              </Section>
            </>
          )
        }
      </DetailBody>
    </Modal>
  );
}
