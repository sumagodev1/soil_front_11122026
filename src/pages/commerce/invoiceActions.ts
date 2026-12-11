import type { InvoiceDocument } from '@/api/commerce.api';
import { formatDate } from '@/lib/format';
import { money } from './commerceParts';

/**
 * Print / download / share helpers of the invoice dialog (Admin Panel DA21, build step 17). The printable
 * document is the server's self-contained HTML (GET /invoices/:id/document); there is no server PDF yet, so
 * "Save as PDF" is the browser's print dialog.
 */

/** "POI-2026-27-000118.html": the bill number with its slashes replaced (file names cannot hold "/"). */
export const invoiceFileName = (billNo: string) => `${billNo.replace(/[\\/:*?"<>|]+/g, '-')}.html`;

const htmlBlob = (html: string) => new Blob([html], { type: 'text/html;charset=utf-8' });

/** Thrown when the browser refuses to open the print window (pop-ups blocked). */
export const POPUP_BLOCKED = 'The browser blocked the print window. Allow pop-ups for this site and try again.';

/**
 * Opens the document in a new window and starts the browser's print dialog there ("Save as PDF" is one of
 * its printers). Throws when the window could not be opened.
 */
export function printInvoiceHtml(html: string): void {
  const href = URL.createObjectURL(htmlBlob(html));
  const win = window.open(href, '_blank');
  if (!win) {
    URL.revokeObjectURL(href);
    throw new Error(POPUP_BLOCKED);
  }
  const print = () => {
    try {
      win.focus();
      win.print();
    } catch {
      // The window was closed meanwhile: nothing to print.
    }
  };
  if (win.document?.readyState === 'complete' && win.location?.href === href) print();
  else win.addEventListener('load', print, { once: true });
  // Long enough for the window to load the document; the window keeps its own copy afterwards.
  setTimeout(() => URL.revokeObjectURL(href), 60_000);
}

/** Saves the document as `<billNo>.html`. */
export function downloadInvoiceHtml(html: string, billNo: string): void {
  const href = URL.createObjectURL(htmlBlob(html));
  const a = document.createElement('a');
  a.href = href;
  a.download = invoiceFileName(billNo);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}

/**
 * The text shared for an invoice: "<title> <billNo> dated <date>, <seller>, total <money>". Never the payment
 * reference, the mobile numbers or anything else of the document.
 */
export function invoiceShareText(doc: InvoiceDocument): string {
  const seller = doc.seller.firmName || doc.seller.name;
  return `${doc.title} ${doc.billNo} dated ${formatDate(doc.billDateTime)}, ${seller}, total ${money(doc.totalAmount)}`;
}

export const whatsappShareUrl = (text: string) => `https://web.whatsapp.com/send?text=${encodeURIComponent(text)}`;
export const emailShareUrl = (subject: string, text: string) =>
  `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;

/** Whether the browser has the system share sheet (phones, some desktop browsers). */
export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Shares the text through the system share sheet. Resolves true when shared or dismissed by the user,
 * false when the browser has no share sheet (the caller offers WhatsApp Web / email instead).
 */
export async function nativeShare(title: string, text: string): Promise<boolean> {
  if (!canNativeShare()) return false;
  try {
    await navigator.share({ title, text });
  } catch (err) {
    // The user closed the share sheet: not an error.
    if (err instanceof DOMException && err.name === 'AbortError') return true;
    throw err;
  }
  return true;
}
