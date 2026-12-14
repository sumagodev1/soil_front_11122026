import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import {
  AREA_ALERT_REMARKS_MAX,
  AREA_ALERT_REVIEW_LABEL,
  AREA_ALERT_TYPE_LABEL,
  areaAlertsApi,
  type AreaAlertDetail,
  type AreaAlertReviewStatus,
  type AreaAlertSale,
} from '@/api/monitoring.api';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { AreaResultBadge, InvoiceStateBadge, money } from '@/pages/commerce/commerceParts';
import { DetailBody } from '@/pages/field/farmVisitParts';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import {
  AreaAlertTypeBadge,
  distributorHref,
  DistributorRefView,
  invoiceHref,
  NO_AREA_ALERT_ACCESS,
  REVIEW_NOTE,
  ReviewStatusBadge,
  useCloseOnDenied,
} from './areaAlertParts';

/** Props are FIXED by the step 19 contract (FE-1 owns the body). */
export interface AreaAlertDetailModalProps {
  /** null = closed. */
  alertId: string | null;
  onClose(): void;
  /** Called after a successful review so the list / counts reload. */
  onChanged?(): void;
}

const REVIEW_OPTIONS = (['NEW', 'REVIEWED'] as AreaAlertReviewStatus[]).map((s) => ({ value: s, label: AREA_ALERT_REVIEW_LABEL[s] }));

/** One sale of the alert: sale no, date, amount, area result, Distributor, farmer, village and the invoice (Open Sale). */
function SaleSection({ title, sale: s }: { title: string; sale: AreaAlertSale }) {
  const { can } = useCan();
  return (
    <Section title={title}>
      <Fields>
        <Field label="Sale no">
          <span className="font-mono">{s.saleNo}</span>
        </Field>
        <Field label="Sale date">{formatDateTime(s.saleAt)}</Field>
        <Field label="Amount">{money(s.amount)}</Field>
        <Field label="Area result">
          <AreaResultBadge result={s.areaResult} />
        </Field>
        <Field label="Distributor">
          <DistributorRefView d={s.distributor} linked={can('distributors:list')} />
        </Field>
        <Field label="Farmer">
          <span>
            {can('farmers:view') ? (
              <Link to={`/profiles/farmers/${s.farmer.id}`} className="font-medium text-brand-700 underline">
                {s.farmer.name}
              </Link>
            ) : (
              <span className="font-medium">{s.farmer.name}</span>
            )}{' '}
            <span className="font-mono text-xs text-slate-500">{s.farmer.code}</span>
          </span>
        </Field>
        <Field label="Farmer village">{s.village ? s.village.path : <span className="text-slate-400">Not recorded</span>}</Field>
        <Field label="Invoice">
          {s.invoice ? (
            <span className="flex flex-wrap items-center gap-2">
              <span className="font-mono">{s.invoice.billNo}</span>
              <InvoiceStateBadge state={s.invoice.state} />
              {can('invoices:list') && can('invoices:view') && (
                <Link
                  to={invoiceHref(s.invoice.id)}
                  className="text-sm font-medium text-brand-700 underline"
                  aria-label={`Open sale ${s.saleNo} (invoice ${s.invoice.billNo})`}
                >
                  Open Sale
                </Link>
              )}
            </span>
          ) : null}
        </Field>
      </Fields>
    </Section>
  );
}

/**
 * One area alert (GET /area-alerts/:id, area_alerts:view): the sale (Cross-Area: both sales), "Area assigned to", the
 * linked alerts on the same sale(s) (they open in place), and the review (Review Status New / Reviewed + Admin Remarks,
 * area_alerts:approve; the opened version is sent as expectedUpdatedAt and a 409 offers Reload). A 403 / 404 closes the
 * dialog with a toast. Reviewing never changes or cancels the sale.
 */
export function AreaAlertDetailModal({ alertId, onClose, onChanged }: AreaAlertDetailModalProps) {
  const { can } = useCan();
  /** The alert shown: the one opened, or a linked alert opened in place. */
  const [viewId, setViewId] = useState<string | null>(alertId);
  const [prevAlertId, setPrevAlertId] = useState(alertId);
  if (prevAlertId !== alertId) {
    setPrevAlertId(alertId);
    setViewId(alertId);
  }
  const shownId = alertId ? viewId : null;
  const detail = useDetail<AreaAlertDetail>(shownId, areaAlertsApi.get);
  const a = detail.data && detail.data.id === shownId ? detail.data : null;
  useCloseOnDenied(detail.error, NO_AREA_ALERT_ACCESS, onClose);

  const canReview = can('area_alerts:approve');
  const [status, setStatus] = useState<AreaAlertReviewStatus>('NEW');
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  // The form starts from the alert as loaded (again after a save or a reload).
  const formKey = a ? `${a.id}|${a.updatedAt}` : null;
  useEffect(() => {
    if (!a) return;
    setStatus(a.reviewStatus);
    setRemarks(a.remarks ?? '');
    setRemarksError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formKey]);
  useEffect(() => {
    setServer(null);
    setRemarksError(null);
  }, [shownId]);

  const dirty = !!a && (status !== a.reviewStatus || remarks.trim() !== (a.remarks ?? ''));

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!a) return;
    const text = remarks.trim();
    const err = text.length > AREA_ALERT_REMARKS_MAX ? `Remarks: at most ${AREA_ALERT_REMARKS_MAX} characters` : null;
    setRemarksError(err);
    setServer(null);
    if (err) return;
    setSaving(true);
    try {
      const next = await areaAlertsApi.review(a.id, { reviewStatus: status, remarks: text, expectedUpdatedAt: a.updatedAt });
      detail.setData(next);
      toast.success(next.reviewStatus === 'REVIEWED' ? 'Alert marked reviewed.' : 'Alert set back to new.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.remarks']) setRemarksError(f.fields['body.remarks']);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  const cross = a?.type === 'CROSS_AREA';
  return (
    <Modal
      open={!!alertId}
      onClose={onClose}
      busy={saving}
      size="xl"
      title={a ? `${AREA_ALERT_TYPE_LABEL[a.type] ?? a.type} alert` : 'Area alert'}
      description={a ? `${a.sale.saleNo} · ${formatDateTime(a.sale.saleAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Done
        </Button>
      }
    >
      <DetailBody error={detail.error} ready={!!a} loadingLabel="Loading alert…" onRetry={() => void detail.reload()}>
        {() =>
          a && (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <AreaAlertTypeBadge type={a.type} />
                <ReviewStatusBadge status={a.reviewStatus} />
                {viewId !== alertId && (
                  <Button type="button" variant="ghost" className="ml-auto px-2 py-1" onClick={() => setViewId(alertId)}>
                    Back to the first alert
                  </Button>
                )}
              </div>
              {cross && (
                <p className="text-sm text-slate-700">
                  {a.sale.distributor.businessName} and {a.relatedSale?.distributor.businessName ?? 'another Distributor'} sold to farmers
                  in each other’s assigned areas.
                </p>
              )}
              <SaleSection title={cross ? `Sale by ${a.sale.distributor.businessName}` : 'Sale'} sale={a.sale} />
              {a.relatedSale && <SaleSection title={`Earlier sale by ${a.relatedSale.distributor.businessName}`} sale={a.relatedSale} />}

              <Section title="Area assigned to">
                {a.areaAssignedTo.length ? (
                  <ul className="space-y-1 text-sm" aria-label="Area assigned to">
                    {a.areaAssignedTo.map((d) => (
                      <li key={d.id}>
                        {can('distributors:list') ? (
                          <Link to={distributorHref(d.code)} className="font-medium text-brand-700 underline">
                            {d.businessName}
                          </Link>
                        ) : (
                          <span className="font-medium">{d.businessName}</span>
                        )}{' '}
                        <span className="font-mono text-xs text-slate-500">{d.code}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-slate-500">
                    {a.type === 'AREA_NOT_VERIFIED'
                      ? 'The farmer’s village could not be checked against the assigned areas.'
                      : 'No other Distributor was recorded for the farmer’s village.'}
                  </p>
                )}
              </Section>

              {a.linkedAlerts.length > 0 && (
                <Section title="Linked alerts">
                  <ul className="space-y-2" aria-label="Linked alerts">
                    {a.linkedAlerts.map((l) => (
                      <li key={l.id} className="flex flex-wrap items-center gap-2 text-sm">
                        <AreaAlertTypeBadge type={l.type} />
                        <ReviewStatusBadge status={l.reviewStatus} />
                        <span className="font-mono text-slate-700">{l.saleNo}</span>
                        <span className="text-xs text-slate-500">{formatDateTime(l.saleAt)}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          className="ml-auto px-2 py-0.5 text-brand-700"
                          aria-label={`Open ${AREA_ALERT_TYPE_LABEL[l.type] ?? l.type} alert for sale ${l.saleNo}`}
                          onClick={() => setViewId(l.id)}
                        >
                          Open
                        </Button>
                      </li>
                    ))}
                  </ul>
                </Section>
              )}

              <Section title="Review">
                <p className="mb-3 text-sm text-slate-600">{REVIEW_NOTE}</p>
                {canReview ? (
                  <form className="space-y-3" onSubmit={save} noValidate>
                    <Select
                      className="w-48"
                      label="Review status"
                      required
                      options={REVIEW_OPTIONS}
                      value={status}
                      onChange={(e) => setStatus(e.target.value as AreaAlertReviewStatus)}
                    />
                    <TextArea
                      label="Admin remarks (optional)"
                      rows={3}
                      maxLength={AREA_ALERT_REMARKS_MAX}
                      value={remarks}
                      error={remarksError ?? undefined}
                      hint={`${remarks.length}/${AREA_ALERT_REMARKS_MAX} characters`}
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
                    <Field label="Review status">{AREA_ALERT_REVIEW_LABEL[a.reviewStatus]}</Field>
                    <Field label="Admin remarks">{a.remarks ? <span className="whitespace-pre-line">{a.remarks}</span> : null}</Field>
                  </Fields>
                )}
                {a.reviewedAt && (
                  <p className="mt-3 text-xs text-slate-500">
                    Reviewed {formatDateTime(a.reviewedAt)}
                    {a.reviewedBy ? ` by ${a.reviewedBy.name}` : ''}
                  </p>
                )}
              </Section>
            </>
          )
        }
      </DetailBody>
    </Modal>
  );
}
