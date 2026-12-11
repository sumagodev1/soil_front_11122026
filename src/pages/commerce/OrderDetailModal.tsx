import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { MapPin } from 'lucide-react';
import { ordersApi, type AdminOrderDetail, type OrderActorKind } from '@/api/commerce.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { InvoiceStateBadge, money, ORDER_STATUS_LABEL, OrderStatusBadge, paymentModeLabel, PaymentStatusBadge } from './commerceParts';
import { NO_ORDER_ACCESS, ReasonForm } from './orderParts';

export interface OrderDetailModalProps {
  /** The order to show; null = closed. The modal reloads (and resets its forms) when the id changes. */
  orderId: string | null;
  onClose(): void;
  /** Called after an accept / reject so the list can reload. */
  onChanged?(): void;
}

const ACTOR_LABEL: Record<OrderActorKind, string> = { BUYER: 'Buyer', SUPPLIER: 'Supplier', ADMIN: 'SCT Admin', SYSTEM: 'System' };
const ACCEPT_CONFIRM = 'Accept this order? The Product Order Invoice is generated at once.';
const linkClass = 'text-sm text-brand-700 underline-offset-2 hover:underline focus-visible:underline';

/**
 * Order Details – Admin (DA19): summary, lines (no tax), delivery locations, payment, timeline, the rejection /
 * cancellation reason and the order's invoices. Accept (confirm; the POI is generated at once) and Reject (reason
 * 10–250) are offered only per the server's `allowedActions` (Company orders with orders:edit, upstream Distributor
 * orders with the orders:approve override) and send `expectedUpdatedAt`; a 409 offers Reload. Links to the invoice /
 * payment screens are shown with their :list + :view. A 403 on load closes the dialog with a "no access" toast.
 */
export function OrderDetailModal({ orderId, onClose, onChanged }: OrderDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<AdminOrderDetail>(orderId, ordersApi.get);
  // A previous order's data is never shown for another id.
  const o = detail.data && detail.data.id === orderId ? detail.data : null;
  const loadError = detail.error;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_ORDER_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  /** The step in progress: null, the accept confirmation or the reject reason form. */
  const [step, setStep] = useState<'accept' | 'reject' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);

  useEffect(() => {
    setStep(null);
    setError(null);
  }, [orderId]);

  const reload = () => void detail.reload();
  const reset = () => {
    setStep(null);
    setError(null);
  };
  const reloadAfterConflict = () => {
    reset();
    reload();
  };

  async function run(action: () => Promise<AdminOrderDetail>, done: (r: AdminOrderDetail) => string) {
    setBusy(true);
    setError(null);
    try {
      const result = await action();
      toast.success(done(result));
      reset();
      await detail.reload();
      onChanged?.();
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  const accept = () =>
    o &&
    void run(
      () => ordersApi.accept(o.id, { expectedUpdatedAt: o.updatedAt }),
      (r) => `Order ${r.orderNo} accepted${r.invoice ? `. Invoice ${r.invoice.billNo} generated.` : '.'}`,
    );
  const reject = (reason: string) =>
    o &&
    void run(
      () => ordersApi.reject(o.id, { reason, expectedUpdatedAt: o.updatedAt }),
      (r) => `Order ${r.orderNo} rejected`,
    );

  const canInvoiceLink = can('invoices:list') && can('invoices:view');
  const canPaymentLink = can('payments:list') && can('payments:view');
  const canAccept = !!o?.allowedActions.includes('ACCEPT');
  const canReject = !!o?.allowedActions.includes('REJECT');

  return (
    <Modal
      open={orderId !== null}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={o ? `Order ${o.orderNo}` : 'Order details'}
      description={o ? `Placed ${formatDateTime(o.orderDate)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !o ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !o ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading order…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <Alert tone="error">
              Could not refresh the order: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}

          {(canAccept || canReject) && (
            <Section title="Process order">
              {step === null && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-600">
                    {o.supplier.type === 'COMPANY'
                      ? 'This order is placed with SCT Vedic Main Company and waits for processing.'
                      : 'Placed with an upstream Distributor. You can accept or reject it on behalf of the supplier.'}
                  </p>
                  <div className="flex gap-2">
                    {canReject && (
                      <Button type="button" variant="secondary" onClick={() => setStep('reject')}>
                        Reject
                      </Button>
                    )}
                    {canAccept && (
                      <Button type="button" onClick={() => setStep('accept')}>
                        Accept
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {step === 'accept' && (
                <div className="space-y-2">
                  <p className="text-sm text-slate-700">{ACCEPT_CONFIRM}</p>
                  <FailureAlert error={error} onReload={reloadAfterConflict} />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="ghost" disabled={busy} onClick={reset}>
                      Cancel
                    </Button>
                    <Button type="button" loading={busy} data-autofocus onClick={accept}>
                      Confirm accept
                    </Button>
                  </div>
                </div>
              )}
              {step === 'reject' && (
                <ReasonForm
                  label="Reason for rejection"
                  note="The buyer is notified with this reason. Any refund is made outside the app."
                  submitLabel="Confirm reject"
                  busy={busy}
                  error={error}
                  fieldError={error?.fields['body.reason']}
                  onSubmit={reject}
                  onCancel={reset}
                  onReload={reloadAfterConflict}
                />
              )}
            </Section>
          )}
          {o.viewOnlyReason && <Alert tone="info">{o.viewOnlyReason}</Alert>}

          <Section title="Summary">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={o.status} />
            </div>
            <Fields>
              <Field label="Order ID">
                <span className="font-mono">{o.orderNo}</span>
              </Field>
              <Field label="Date">{formatDateTime(o.orderDate)}</Field>
              <Field label="Buyer">
                <span className="font-medium">{o.buyer.businessName}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{o.buyer.code}</span>
                <span className="block text-xs text-slate-500">
                  {o.buyer.ownerName} · {o.buyerTierName} · {o.buyer.mobile}
                </span>
              </Field>
              <Field label="Supplier">
                <span className="font-medium">{o.supplier.name}</span>
                {o.supplier.distributor && (
                  <>
                    {' '}
                    <span className="font-mono text-xs text-slate-500">{o.supplier.distributor.code}</span>
                    <span className="block text-xs text-slate-500">
                      {o.supplier.distributor.ownerName}
                      {o.supplier.distributor.tier ? ` · ${o.supplier.distributor.tier.name}` : ''} · {o.supplier.distributor.mobile}
                    </span>
                  </>
                )}
              </Field>
              <Field label="Division">{o.division?.name}</Field>
              <Field label="Remarks">{o.remarks ? <span className="whitespace-pre-line">{o.remarks}</span> : null}</Field>
              {o.rejectionReason && <Field label="Rejection reason">{o.rejectionReason}</Field>}
              {o.cancelReason && <Field label="Cancellation reason">{o.cancelReason}</Field>}
            </Fields>
          </Section>

          <Section title="Items">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="py-1.5 pr-3 font-medium">Product</th>
                    <th className="py-1.5 pr-3 font-medium">Unit / Pack</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Qty</th>
                    <th className="py-1.5 pr-3 text-right font-medium">Rate</th>
                    <th className="py-1.5 text-right font-medium">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {o.lines.map((l) => (
                    <tr key={l.id} className="border-b border-slate-100">
                      <td className="py-1.5 pr-3">{l.productName}</td>
                      <td className="py-1.5 pr-3">{l.unitPackSize}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{l.quantity}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.rate)}</td>
                      <td className="py-1.5 text-right tabular-nums">{money(l.amount)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="pt-2 pr-3 text-right font-medium">
                      Total
                    </td>
                    <td className="pt-2 text-right font-semibold tabular-nums">{money(o.totalAmount)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-2 text-xs text-slate-500">No tax. Rates are the buyer tier&rsquo;s prices when the order was placed.</p>
          </Section>

          <Section title="Delivery locations">
            {o.deliveryLocations.length === 0 ? (
              <p className="text-sm text-slate-500">No delivery location.</p>
            ) : (
              <ol className="space-y-3">
                {o.deliveryLocations.map((d) => (
                  <li key={d.seq} className="rounded-lg border border-slate-100 p-3 text-sm">
                    <p className="font-medium text-slate-900">
                      {d.seq}. {d.locationName}
                    </p>
                    <p className="text-slate-700">{d.address}</p>
                    <p className="text-xs text-slate-500">{d.villagePath}</p>
                    <p className="mt-1 text-slate-700">
                      Contact: {d.contactPerson} · {d.contactNumber}
                    </p>
                    {d.location && (
                      <a
                        href={`https://www.google.com/maps?q=${d.location.latitude},${d.location.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className={`mt-1 inline-flex items-center gap-1 ${linkClass}`}
                        aria-label={`Open ${d.locationName} on the map`}
                      >
                        <MapPin className="size-3.5" aria-hidden /> View on map
                      </a>
                    )}
                    {d.deliveryNote && <p className="mt-1 text-slate-700">Delivery Note: {d.deliveryNote}</p>}
                  </li>
                ))}
              </ol>
            )}
          </Section>

          <Section title="Payment">
            <Fields>
              <Field label="Mode">{paymentModeLabel(o.payment.mode, o.payment.onlineType)}</Field>
              <Field label="Reference">{o.payment.transactionReference}</Field>
              <Field label="Amount">{money(o.payment.amount)}</Field>
              <Field label="Status">
                <PaymentStatusBadge status={o.payment.status} />
              </Field>
              <Field label="Recorded">
                {formatDateTime(o.payment.recordedAt)}
                {o.payment.recordedBy ? ` by ${o.payment.recordedBy.name}` : ''}
              </Field>
              {o.payment.reversal && (
                <Field label="Reversal">
                  {money(o.payment.reversal.amount)} on {formatDateTime(o.payment.reversal.at)}
                  {o.payment.reversal.by ? ` by ${o.payment.reversal.by.name}` : ''} · {o.payment.reversal.reason}
                </Field>
              )}
            </Fields>
            {canPaymentLink && (
              <p className="mt-2">
                <Link to={`/commerce/payments?open=${o.payment.id}`} className={linkClass}>
                  View payment
                </Link>
              </p>
            )}
          </Section>

          <Section title="Invoices">
            {o.invoices.length === 0 ? (
              <p className="text-sm text-slate-500">No invoice yet. The Product Order Invoice is generated when the order is accepted.</p>
            ) : (
              <ul className="space-y-1.5">
                {o.invoices.map((inv) => (
                  <li key={inv.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-mono">{inv.billNo}</span>
                    <InvoiceStateBadge state={inv.state} />
                    {canInvoiceLink && (
                      <Link to={`/commerce/invoices?open=${inv.id}`} className={linkClass} aria-label={`View invoice ${inv.billNo}`}>
                        View Invoice
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Timeline">
            <ol className="space-y-2" aria-label="Order timeline">
              {o.timeline.map((t, i) => (
                <li key={i} className="border-l-2 border-slate-200 pl-3 text-sm">
                  <p className="font-medium text-slate-800">{ORDER_STATUS_LABEL[t.status]}</p>
                  <p className="text-xs text-slate-500">
                    {formatDateTime(t.at)} · {ACTOR_LABEL[t.actorKind]}
                    {t.actor ? ` · ${t.actor.name}` : ''}
                  </p>
                  {t.note && <p className="text-slate-700">{t.note}</p>}
                </li>
              ))}
            </ol>
          </Section>
        </div>
      )}
    </Modal>
  );
}
