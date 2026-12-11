import type { ReactNode } from 'react';
import type { InvoiceDocument, InvoiceParty } from '@/api/commerce.api';
import { formatDate, formatDateTime } from '@/lib/format';
import { money, paymentModeLabel } from './commerceParts';

/**
 * The invoice snapshot (`document` of GET /invoices/:id) rendered for the dialog (Admin Panel DA21): the same
 * content as the printable document — title, numbers, parties, lines, total, delivery locations (POI), payment
 * and footer. No tax lines; the GST number only when it was entered. The printable HTML itself comes from the
 * server (Print / Save as PDF).
 */
export function InvoicePreview({ document: doc }: { document: InvoiceDocument }) {
  const poi = doc.type === 'POI';
  return (
    <article
      aria-label={`Invoice ${doc.billNo}`}
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800"
    >
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-start gap-3">
          {doc.company.logoUrl && /^https:\/\//i.test(doc.company.logoUrl) && (
            <img src={doc.company.logoUrl} alt={`${doc.company.name} logo`} className="h-12 w-auto object-contain" />
          )}
          <div>
            <p className="font-semibold text-slate-900">{doc.company.name}</p>
            {doc.company.address && <p className="text-xs whitespace-pre-line text-slate-500">{doc.company.address}</p>}
            {doc.company.gstin && <p className="text-xs text-slate-500">GSTIN: {doc.company.gstin}</p>}
          </div>
        </div>
        <div className="text-right">
          <h3 className="text-base font-semibold tracking-tight text-slate-900">{doc.title}</h3>
          {doc.reissueOf && <p className="text-xs text-slate-500">Reissue of {doc.reissueOf}</p>}
        </div>
      </header>

      <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <Meta label="Bill Number">
          <span className="font-mono">{doc.billNo}</span>
        </Meta>
        <Meta label={poi ? 'Bill Date' : 'Bill Date & Time'}>{poi ? formatDate(doc.billDateTime) : formatDateTime(doc.billDateTime)}</Meta>
        {doc.orderNo && (
          <Meta label="Order ID">
            <span className="font-mono">{doc.orderNo}</span>
          </Meta>
        )}
        {doc.farmerSaleNo && (
          <Meta label="Farmer Sale ID">
            <span className="font-mono">{doc.farmerSaleNo}</span>
          </Meta>
        )}
      </dl>

      <div className="grid gap-3 sm:grid-cols-2">
        <PartyBlock title={poi ? 'Seller' : 'Sold By'} party={doc.seller} />
        {poi && doc.buyer && <PartyBlock title="Buyer" party={doc.buyer} />}
        {!poi && doc.soldTo && (
          <section aria-label="Sold To" className="rounded-lg border border-slate-200 p-3">
            <h4 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Sold To</h4>
            <p className="text-base font-semibold text-slate-900">{doc.soldTo.farmerName}</p>
            <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              <Row label="Farmer ID">
                <span className="font-mono">{doc.soldTo.farmerCode}</span>
              </Row>
              <Row label="Mobile">{doc.soldTo.mobile}</Row>
              <Row label="Village">{doc.soldTo.village}</Row>
              {doc.soldTo.farmName && <Row label="Farm">{doc.soldTo.farmName}</Row>}
            </dl>
          </section>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 text-xs text-slate-500">
            <tr>
              <th className="py-1.5 pr-3 font-medium">Product</th>
              <th className="py-1.5 pr-3 text-right font-medium">Qty</th>
              <th className="py-1.5 pr-3 font-medium">Unit / Pack Size</th>
              <th className="py-1.5 pr-3 text-right font-medium">Rate</th>
              <th className="py-1.5 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {doc.lines.map((l, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="py-1.5 pr-3">{l.productName}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{l.quantity}</td>
                <td className="py-1.5 pr-3">{l.unitPackSize}</td>
                <td className="py-1.5 pr-3 text-right tabular-nums">{money(l.rate)}</td>
                <td className="py-1.5 text-right tabular-nums">{money(l.amount)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="pt-2 pr-3 text-right font-semibold">
                Total
              </td>
              <td className="pt-2 text-right font-semibold tabular-nums" data-testid="invoice-total">
                {money(doc.totalAmount)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {poi && doc.deliveryLocations && doc.deliveryLocations.length > 0 && (
        <section aria-label="Delivery locations">
          <h4 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
            Delivery Location{doc.deliveryLocations.length > 1 ? 's' : ''}
          </h4>
          <ol className="space-y-2">
            {doc.deliveryLocations.map((d) => (
              <li key={d.seq} className="rounded-lg border border-slate-200 p-2 text-xs">
                <p className="text-sm font-medium text-slate-900">
                  {d.seq}. {d.locationName}
                </p>
                <p>
                  {d.address}, {d.village}
                </p>
                <p>
                  Contact: {d.contactPerson} · {d.contactNumber}
                </p>
                {d.deliveryNote && <p className="text-slate-600">Note: {d.deliveryNote}</p>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <section aria-label="Payment">
        <h4 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Payment</h4>
        <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <Meta label="Mode">{paymentModeLabel(doc.payment.mode, doc.payment.onlineType)}</Meta>
          <Meta label="Amount Paid">{money(doc.payment.amountPaid)}</Meta>
          {doc.payment.mode === 'ONLINE' && doc.payment.transactionReference && (
            <Meta label="Reference">
              <span className="font-mono">{doc.payment.transactionReference}</span>
            </Meta>
          )}
          <Meta label="Status">Paid</Meta>
        </dl>
      </section>

      <footer className="space-y-1 border-t border-slate-200 pt-3 text-xs text-slate-600">
        {doc.footer.signatory && <p>Authorised signatory: {doc.footer.signatory}</p>}
        {doc.footer.contact && <p>Contact: {doc.footer.contact}</p>}
        {doc.footer.terms && <p className="whitespace-pre-line">{doc.footer.terms}</p>}
      </footer>
    </article>
  );
}

function Meta({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-2">
      <dt className="text-slate-500">{label}:</dt>
      <dd className="text-slate-900">{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-slate-800">{children}</dd>
    </>
  );
}

/** Seller / Buyer / Sold By: firm, name, role, mobile, licence; GST only when entered. */
function PartyBlock({ title, party }: { title: string; party: InvoiceParty }) {
  return (
    <section aria-label={title} className="rounded-lg border border-slate-200 p-3">
      <h4 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">{title}</h4>
      <p className="font-semibold text-slate-900">{party.firmName}</p>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {party.name && party.name !== party.firmName && <Row label="Name">{party.name}</Row>}
        <Row label="Role">{party.role}</Row>
        {party.mobile && <Row label="Mobile">{party.mobile}</Row>}
        {party.licenseNumber && <Row label="License No.">{party.licenseNumber}</Row>}
        {party.gstNumber && <Row label="GST No.">{party.gstNumber}</Row>}
        {party.address && <Row label="Address">{party.address}</Row>}
      </dl>
    </section>
  );
}
