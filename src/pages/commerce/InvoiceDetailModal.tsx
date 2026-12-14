import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Download, Mail, MessageCircle, Printer, Share2 } from 'lucide-react';
import { invoicesApi, type AdminInvoiceDetail } from '@/api/commerce.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import {
  AreaResultBadge,
  INVOICE_TYPE_LABEL,
  InvoiceStateBadge,
  money,
  paymentModeLabel,
  PaymentStatusBadge,
  REASON_MAX,
  REASON_MIN,
} from './commerceParts';
import {
  canNativeShare,
  downloadInvoiceHtml,
  emailShareUrl,
  invoiceShareText,
  nativeShare,
  printInvoiceHtml,
  whatsappShareUrl,
} from './invoiceActions';
import { InvoicePreview } from './InvoicePreview';

export interface InvoiceDetailModalProps {
  /** The invoice to show; null = closed. The modal reloads (and resets its forms) when the id changes. */
  invoiceId: string | null;
  onClose(): void;
  /** Called after Cancel & Reissue so the list can reload. */
  onChanged?(): void;
}

export const NO_INVOICE_ACCESS = 'You do not have access to this invoice';
export const REISSUE_NOTE = 'The original invoice is kept as Cancelled and a new invoice with a new Bill Number is issued.';

/** Checks a Cancel & Reissue reason; returns the message to show, or null. */
export function reasonError(reason: string): string | null {
  const t = reason.trim();
  if (t.length < REASON_MIN || t.length > REASON_MAX) return `Enter a reason of ${REASON_MIN} to ${REASON_MAX} characters.`;
  return null;
}

type DocAction = 'print' | 'download';

/**
 * Invoice preview (Admin Panel DA21): the snapshot document, the Cancelled banner, links between a cancelled
 * invoice and its reissue (they switch the dialog), links to the order / payment (with the target's :list and
 * :view), Print / Save as PDF and Download (the server's printable HTML), Share (system share sheet, else
 * WhatsApp Web / email with a short text — never the payment reference) and Cancel & Reissue
 * (`canCancelReissue`, reason 10–250). Loads GET /invoices/:id (invoices:view); a 403 closes the dialog with a
 * "no access" toast.
 */
export function InvoiceDetailModal({ invoiceId, onClose, onChanged }: InvoiceDetailModalProps) {
  const { can } = useCan();
  /** The invoice shown: the one asked for, or the reissue / original reached through the links. */
  // Tied to the asked-for id, so a new invoiceId always starts from that invoice (no stale link target).
  const [nav, setNav] = useState<{ base: string | null; id: string | null }>({ base: invoiceId, id: invoiceId });
  const shownId = invoiceId && nav.base === invoiceId ? nav.id : invoiceId;
  const setCurrentId = (id: string) => setNav({ base: invoiceId, id });

  const detail = useDetail<AdminInvoiceDetail>(shownId, invoicesApi.get);
  // A previous invoice is never shown for another id.
  const inv = detail.data && detail.data.id === shownId ? detail.data : null;
  const loadError = detail.error;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_INVOICE_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  const [docBusy, setDocBusy] = useState<DocAction | null>(null);
  const [docError, setDocError] = useState<{ action: DocAction; message: string } | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  /** The Cancel & Reissue step: null = not started; otherwise the reason being typed. */
  const [reason, setReason] = useState<string | null>(null);
  const [reasonErr, setReasonErr] = useState<string | undefined>();
  const [reissueError, setReissueError] = useState<Failure | null>(null);
  const [reissueBusy, setReissueBusy] = useState(false);

  useEffect(() => {
    setDocBusy(null);
    setDocError(null);
    setShareOpen(false);
    setReason(null);
    setReasonErr(undefined);
    setReissueError(null);
  }, [shownId]);

  const reload = () => void detail.reload();
  const busy = reissueBusy;

  async function runDoc(action: DocAction) {
    if (!inv) return;
    const id = inv.id;
    const billNo = inv.billNo;
    setDocBusy(action);
    setDocError(null);
    try {
      const html = await invoicesApi.document(id);
      if (action === 'print') printInvoiceHtml(html);
      else downloadInvoiceHtml(html, billNo);
    } catch (err) {
      setDocError({ action, message: failure(err).message || 'Could not open the invoice document.' });
    } finally {
      setDocBusy(null);
    }
  }

  async function share() {
    if (!inv) return;
    const text = invoiceShareText(inv.document);
    if (canNativeShare()) {
      try {
        await nativeShare(`${inv.document.title} ${inv.billNo}`, text);
        return;
      } catch {
        // The share sheet failed: offer the links instead.
      }
    }
    setShareOpen((o) => !o);
  }

  async function confirmReissue(e: FormEvent) {
    e.preventDefault();
    if (reason === null || !inv) return;
    const err = reasonError(reason);
    setReasonErr(err ?? undefined);
    setReissueError(null);
    if (err) return;
    setReissueBusy(true);
    try {
      const r = await invoicesApi.cancelReissue(inv.id, { reason: reason.trim() });
      toast.success(`Invoice ${r.cancelled.billNo} cancelled and reissued as ${r.reissued.billNo}`);
      onChanged?.();
      setCurrentId(r.reissued.id);
    } catch (error) {
      const f = failure(error);
      setReissueError(f);
      if (f.fields['body.reason']) setReasonErr(f.fields['body.reason']);
    } finally {
      setReissueBusy(false);
    }
  }

  const canOpenOrder = can('orders:list') && can('orders:view');
  const canOpenPayment = can('payments:list') && can('payments:view');
  const cancelled = inv?.state === 'CANCELLED';

  return (
    <Modal
      open={!!invoiceId}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={inv ? `${INVOICE_TYPE_LABEL[inv.type]} ${inv.billNo}` : 'Invoice'}
      description={inv ? `Issued ${formatDateTime(inv.billDate)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !inv ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !inv ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading invoice…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <Alert tone="error">
              Could not refresh the invoice: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}

          <div className="flex flex-wrap items-center gap-2 text-sm">
            <InvoiceStateBadge state={inv.state} />
            <PaymentStatusBadge status={inv.payment.status} />
            {inv.areaResult && <AreaResultBadge result={inv.areaResult} />}
            <span className="text-slate-600">
              {paymentModeLabel(inv.payment.mode, inv.payment.onlineType)} · {money(inv.payment.amount)}
            </span>
          </div>

          {cancelled && (
            <Alert tone="warning">
              <span className="font-semibold">CANCELLED</span>
              {inv.cancelledAt ? ` on ${formatDateTime(inv.cancelledAt)}` : ''}
              {inv.cancelledBy ? ` by ${inv.cancelledBy.name}` : ''}.{inv.cancelReason ? ` Reason: ${inv.cancelReason}` : ''}
            </Alert>
          )}

          {(inv.reissuedTo || inv.reissuedFrom || (inv.orderId && canOpenOrder) || canOpenPayment) && (
            <nav aria-label="Related records" className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              {inv.reissuedTo && (
                <button
                  type="button"
                  className="text-brand-700 underline-offset-2 hover:underline focus-visible:underline"
                  onClick={() => setCurrentId(inv.reissuedTo!.id)}
                >
                  Reissued as {inv.reissuedTo.billNo}
                </button>
              )}
              {inv.reissuedFrom && (
                <button
                  type="button"
                  className="text-brand-700 underline-offset-2 hover:underline focus-visible:underline"
                  onClick={() => setCurrentId(inv.reissuedFrom!.id)}
                >
                  Reissue of {inv.reissuedFrom.billNo}
                </button>
              )}
              {inv.orderId && canOpenOrder && (
                <Link
                  to={`/commerce/orders?open=${encodeURIComponent(inv.orderId)}`}
                  className="text-brand-700 underline-offset-2 hover:underline"
                >
                  View order {inv.orderNo}
                </Link>
              )}
              {canOpenPayment && (
                <Link
                  to={`/commerce/payments?open=${encodeURIComponent(inv.payment.id)}`}
                  className="text-brand-700 underline-offset-2 hover:underline"
                >
                  View payment
                </Link>
              )}
            </nav>
          )}

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              loading={docBusy === 'print'}
              disabled={!!docBusy}
              onClick={() => void runDoc('print')}
            >
              <Printer className="size-4" /> Print / Save as PDF
            </Button>
            <Button
              type="button"
              variant="secondary"
              loading={docBusy === 'download'}
              disabled={!!docBusy}
              onClick={() => void runDoc('download')}
            >
              <Download className="size-4" /> Download
            </Button>
            <Button type="button" variant="secondary" aria-expanded={canNativeShare() ? undefined : shareOpen} onClick={() => void share()}>
              <Share2 className="size-4" /> Share
            </Button>
            {inv.canCancelReissue && reason === null && (
              <Button type="button" variant="danger" onClick={() => setReason('')}>
                Cancel &amp; Reissue
              </Button>
            )}
          </div>

          {docError && (
            <Alert tone="error">
              {docError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void runDoc(docError.action)}>
                Retry
              </Button>
            </Alert>
          )}

          {shareOpen && (
            <div role="group" aria-label="Share invoice" className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-3 text-sm">
              <span className="text-slate-600">Share the bill number, date, seller and total:</span>
              <a
                href={whatsappShareUrl(invoiceShareText(inv.document))}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-brand-700 underline-offset-2 hover:underline"
              >
                <MessageCircle className="size-4" aria-hidden /> WhatsApp Web
              </a>
              <a
                href={emailShareUrl(`${inv.document.title} ${inv.billNo}`, invoiceShareText(inv.document))}
                className="inline-flex items-center gap-1 text-brand-700 underline-offset-2 hover:underline"
              >
                <Mail className="size-4" aria-hidden /> Email
              </a>
            </div>
          )}

          {inv.canCancelReissue && reason !== null && (
            <form
              aria-label="Cancel and reissue"
              className="space-y-2 rounded-xl border border-red-200 p-4"
              onSubmit={confirmReissue}
              noValidate
            >
              <Alert tone="warning">{REISSUE_NOTE}</Alert>
              <TextArea
                label="Reason for cancelling"
                required
                rows={3}
                maxLength={REASON_MAX}
                value={reason}
                data-autofocus
                error={reasonErr}
                hint={`${reason.length}/${REASON_MAX} characters (at least ${REASON_MIN}).`}
                onChange={(e) => setReason(e.target.value)}
              />
              <FailureAlert
                error={reissueError}
                onReload={() => {
                  setReason(null);
                  setReissueError(null);
                  reload();
                }}
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={reissueBusy}
                  onClick={() => {
                    setReason(null);
                    setReasonErr(undefined);
                    setReissueError(null);
                  }}
                >
                  Keep invoice
                </Button>
                <Button type="submit" variant="danger" loading={reissueBusy}>
                  Confirm cancel &amp; reissue
                </Button>
              </div>
            </form>
          )}

          <InvoicePreview document={inv.document} />
        </div>
      )}
    </Modal>
  );
}
