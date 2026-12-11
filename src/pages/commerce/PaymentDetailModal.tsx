import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { paymentsApi, type AdminPaymentDetail } from '@/api/commerce.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import {
  COMPANY_NAME,
  INVOICE_STATE_LABEL,
  INVOICE_TYPE_LABEL,
  money,
  ORDER_STATUS_LABEL,
  paymentModeLabel,
  PaymentStatusBadge,
} from './commerceParts';
import { NO_PAYMENT_ACCESS, ReasonForm } from './orderParts';

export interface PaymentDetailModalProps {
  /** The payment to show; null = closed. The modal reloads (and resets its forms) when the id changes. */
  paymentId: string | null;
  onClose(): void;
  /** Called after a reversal so the list can reload. */
  onChanged?(): void;
}

export const REVERSAL_NOTE = 'Refunds are made outside the app. This records the reversal; the original payment is kept.';
const linkClass = 'text-sm text-brand-700 underline-offset-2 hover:underline focus-visible:underline';

/**
 * Payment details + Reverse Payment (DA20). Every field of the record, the reversal block, links to the order /
 * invoice (with their :list + :view). Reverse Payment needs payments:approve and the server's `canReverse`; the
 * reason is 10–250 characters; a 409 (already reversed) offers Reload. A 403 on load closes with a toast.
 */
export function PaymentDetailModal({ paymentId, onClose, onChanged }: PaymentDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<AdminPaymentDetail>(paymentId, paymentsApi.get);
  const p = detail.data && detail.data.id === paymentId ? detail.data : null;
  const loadError = detail.error;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_PAYMENT_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  const [reversing, setReversing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  useEffect(() => {
    setReversing(false);
    setError(null);
  }, [paymentId]);

  const reload = () => void detail.reload();
  const reset = () => {
    setReversing(false);
    setError(null);
  };

  async function reverse(reason: string) {
    if (!p) return;
    setBusy(true);
    setError(null);
    try {
      await paymentsApi.reverse(p.id, { reason });
      toast.success('Payment reversal recorded');
      reset();
      await detail.reload();
      onChanged?.();
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(false);
    }
  }

  const canReverse = !!p?.canReverse && can('payments:approve');
  const canOrderLink = can('orders:list') && can('orders:view');
  const canInvoiceLink = can('invoices:list') && can('invoices:view');
  const ref = p ? (p.billNo ?? p.orderNo ?? p.saleNo ?? '') : '';

  return (
    <Modal
      open={paymentId !== null}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={p ? `Payment · ${ref}` : 'Payment details'}
      description={p ? `Recorded ${formatDateTime(p.recordedAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !p ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !p ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading payment…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <Alert tone="error">
              Could not refresh the payment: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}
          <Section title="Payment">
            <div className="mb-3">
              <PaymentStatusBadge status={p.status} />
            </div>
            <Fields>
              <Field label="Transaction">{p.kind === 'PRODUCT_ORDER' ? 'Distributor order' : 'Farmer sale'}</Field>
              <Field label="Invoice type">
                {p.invoiceType ? `${INVOICE_TYPE_LABEL[p.invoiceType]} (${p.invoiceType})` : 'Not invoiced'}
              </Field>
              {p.billNo && (
                <Field label="Bill No">
                  <span className="font-mono">{p.billNo}</span>
                  {p.invoiceState && ` · ${INVOICE_STATE_LABEL[p.invoiceState]}`}
                </Field>
              )}
              {p.orderNo && (
                <Field label="Order ID">
                  <span className="font-mono">{p.orderNo}</span>
                  {p.orderStatus && ` · ${ORDER_STATUS_LABEL[p.orderStatus]}`}
                </Field>
              )}
              {p.saleNo && (
                <Field label="Farmer Sale ID">
                  <span className="font-mono">{p.saleNo}</span>
                </Field>
              )}
              <Field label="Distributor">
                <span className="font-medium">{p.distributor.businessName}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{p.distributor.code}</span>
                {p.distributor.tier && <span className="text-xs text-slate-500"> · {p.distributor.tier.name}</span>}
              </Field>
              <Field label="Payer">
                {p.payer.name} <span className="font-mono text-xs text-slate-500">{p.payer.code}</span>
                <span className="text-xs text-slate-500"> · {p.payer.type === 'FARMER' ? 'Farmer' : 'Distributor'}</span>
              </Field>
              <Field label="Payee">{p.payee.type === 'COMPANY' ? p.payee.name || COMPANY_NAME : p.payee.name}</Field>
              <Field label="Mode">{paymentModeLabel(p.mode, p.onlineType)}</Field>
              <Field label="Reference">{p.transactionReference}</Field>
              <Field label="Amount">
                <span className="font-semibold tabular-nums">{money(p.amount)}</span>
              </Field>
              <Field label="Recorded">
                {formatDateTime(p.recordedAt)}
                {p.recordedBy ? ` by ${p.recordedBy.name}` : ''}
              </Field>
            </Fields>
            {(p.orderId && canOrderLink) || (p.invoiceId && canInvoiceLink) ? (
              <p className="mt-3 flex flex-wrap gap-4">
                {p.orderId && canOrderLink && (
                  <Link to={`/commerce/orders?open=${p.orderId}`} className={linkClass}>
                    View order
                  </Link>
                )}
                {p.invoiceId && canInvoiceLink && (
                  <Link to={`/commerce/invoices?open=${p.invoiceId}`} className={linkClass}>
                    View invoice
                  </Link>
                )}
              </p>
            ) : null}
          </Section>

          {p.reversal && (
            <Section title="Reversal">
              <Fields>
                <Field label="Amount">{money(p.reversal.amount)}</Field>
                <Field label="Reason">{p.reversal.reason}</Field>
                <Field label="Recorded">
                  {formatDateTime(p.reversal.at)}
                  {p.reversal.by ? ` by ${p.reversal.by.name}` : ''}
                </Field>
              </Fields>
              <p className="mt-2 text-xs text-slate-500">{REVERSAL_NOTE}</p>
            </Section>
          )}

          {canReverse && (
            <Section title="Reverse payment">
              {!reversing ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-600">Record that this payment was refunded or reversed.</p>
                  <Button type="button" variant="secondary" onClick={() => setReversing(true)}>
                    Reverse Payment
                  </Button>
                </div>
              ) : (
                <ReasonForm
                  label="Reason for reversal"
                  note={REVERSAL_NOTE}
                  submitLabel="Confirm reversal"
                  busy={busy}
                  error={error}
                  fieldError={error?.fields['body.reason']}
                  onSubmit={(reason) => void reverse(reason)}
                  onCancel={reset}
                  onReload={() => {
                    reset();
                    reload();
                  }}
                />
              )}
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}
