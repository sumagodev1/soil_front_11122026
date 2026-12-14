import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, ExternalLink, FileText, ImageOff, type LucideIcon } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { filesApi } from '@/api/notifications.api';
import { ACCOUNT_STATUS_LABEL, VERIFICATION_LABEL, type VerificationStatus } from '@/api/profiles.api';
import {
  CHANGE_STATUS_LABEL,
  fieldLabel,
  HISTORY_LABEL,
  mapsUrl,
  type ChangeStatus,
  type DistributorFullProfile,
} from '@/api/verification.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';

/** Display pieces of a Distributor's business profile (review, change requests, correction). */

export const VERIFICATION_TONE: Record<VerificationStatus, BadgeTone> = {
  NOT_STARTED: 'gray',
  DRAFT: 'gray',
  PENDING_VERIFICATION: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
};
export const CHANGE_TONE: Record<ChangeStatus, BadgeTone> = { PENDING: 'amber', APPROVED: 'green', REJECTED: 'red', CANCELLED: 'gray' };

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  return <Badge tone={VERIFICATION_TONE[status]}>{VERIFICATION_LABEL[status]}</Badge>;
}
export function ChangeStatusBadge({ status }: { status: ChangeStatus }) {
  return <Badge tone={CHANGE_TONE[status]}>{CHANGE_STATUS_LABEL[status]}</Badge>;
}

/** Whole years since a YYYY-MM-DD date of birth. */
export function ageOn(dob: string, today = new Date()): number {
  const [y, m, d] = dob.split('-').map(Number) as [number, number, number];
  let age = today.getFullYear() - y;
  if (today.getMonth() + 1 < m || (today.getMonth() + 1 === m && today.getDate() < d)) age -= 1;
  return age;
}

const IMAGE_RE = /\.(jpe?g|png|gif|webp)$/i;
export const isImageKey = (key: string) => IMAGE_RE.test(key);

/** A short-lived URL for a stored file (null until loaded or when the key is empty). */
export function useFileUrl(fileKey: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setUrl(null);
    setFailed(false);
    if (!fileKey) return;
    let live = true;
    filesApi
      .url(fileKey)
      .then((u) => live && setUrl(u))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [fileKey]);
  return { url, failed };
}

/** A photo thumbnail; a click opens the full-size file in a new tab. */
export function ImageThumb({ fileKey, alt, className }: { fileKey: string | null | undefined; alt: string; className?: string }) {
  const { url, failed } = useFileUrl(fileKey);
  const box = cn(
    'flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100',
    className,
  );
  if (!fileKey)
    return (
      <div className={box} title={`${alt}: not uploaded`}>
        <ImageOff className="size-6 text-slate-300" aria-label={`${alt}: not uploaded`} />
      </div>
    );
  return (
    <button
      type="button"
      className={cn(box, 'hover:ring-2 hover:ring-brand-200')}
      title={`Open ${alt} full size`}
      aria-label={`Open ${alt} full size`}
      onClick={() => void filesApi.open(fileKey).catch(() => undefined)}
    >
      {url ? (
        <img src={url} alt={alt} className="size-full object-cover" />
      ) : (
        <span className="px-1 text-center text-xs text-slate-400">{failed ? 'Cannot load' : 'Loading…'}</span>
      )}
    </button>
  );
}

/** A licence document: images inline (click for full size), PDFs and others behind an "Open document" button. */
export function DocumentPreview({ fileKey, label = 'Licence document' }: { fileKey: string | null | undefined; label?: string }) {
  const [error, setError] = useState<string | null>(null);
  if (!fileKey) return <span className="text-slate-400">Not uploaded</span>;
  if (isImageKey(fileKey)) return <ImageThumb fileKey={fileKey} alt={label} className="size-32" />;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <FileText className="size-4 text-slate-500" aria-hidden />
      <button
        type="button"
        className="font-medium text-brand-700 underline"
        onClick={() => {
          setError(null);
          filesApi.open(fileKey).catch((err) => setError(toApiError(err).message));
        }}
      >
        Open document
      </button>
      {error && <span className="text-xs text-red-600">{error}</span>}
    </span>
  );
}

export function MapLink({ lat, lng }: { lat: number | null | undefined; lng: number | null | undefined }) {
  if (lat == null || lng == null) return <span className="text-slate-400">—</span>;
  return (
    <span className="tabular-nums">
      {lat}, {lng}{' '}
      <a
        href={mapsUrl(lat, lng)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-0.5 text-brand-700 underline"
      >
        Open in Google Maps <ExternalLink className="size-3" aria-hidden />
      </a>
    </span>
  );
}

/** A titled block of the profile. */
export function Section({
  title,
  children,
  className,
  icon: Icon,
  description,
}: {
  title: string;
  children: ReactNode;
  className?: string;
  /** Small icon before the title. */
  icon?: LucideIcon;
  description?: string;
}) {
  return (
    <section aria-label={title} className={cn('rounded-xl border border-slate-200 bg-white p-4 shadow-xs', className)}>
      <div className="mb-3 flex items-center gap-2.5 border-b border-slate-100 pb-2.5">
        {Icon && (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700 ring-1 ring-brand-100">
            <Icon className="size-4" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
          {description && <p className="text-xs text-slate-500">{description}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Description list: wrap <Field>s. */
export function Fields({ children }: { children: ReactNode }) {
  return <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(8rem,auto)_1fr]">{children}</dl>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  const empty = children === null || children === undefined || children === '';
  return (
    <>
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-words text-slate-900">{empty ? <span className="text-slate-400">—</span> : children}</dd>
    </>
  );
}

const yesNo = (v: boolean | null) => (v === null ? null : v ? 'Yes' : 'No');

/** The full business profile, section by section (Admin Panel §8.2 review queue). */
export function BusinessProfileView({ profile: p }: { profile: DistributorFullProfile }) {
  return (
    <div className="space-y-4">
      {p.missing.length > 0 && (
        <Alert tone="warning">
          <span className="inline-flex items-start gap-1.5">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>Missing required fields: {p.missing.map(fieldLabel).join(', ')}.</span>
          </span>
        </Alert>
      )}
      {p.verificationStatus === 'REJECTED' && p.verificationRemarks && <Alert tone="error">Rejected: {p.verificationRemarks}</Alert>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Account">
          <Fields>
            <Field label="Code">
              <span className="font-mono">{p.code}</span>
            </Field>
            <Field label="Role (tier)">{p.tier.name}</Field>
            <Field label="Under">{p.parent ? `${p.parent.businessName} (${p.parent.code})` : 'SCT Main Company'}</Field>
            <Field label="Account">
              {ACCOUNT_STATUS_LABEL[p.accountStatus]}
              {!p.loginEnabled && <span className="ml-2 text-xs text-slate-500">Login off</span>}
            </Field>
            <Field label="Profile">
              <VerificationBadge status={p.verificationStatus} />
            </Field>
            <Field label="Submitted">{p.submittedAt && formatDateTime(p.submittedAt)}</Field>
            {p.approvedAt && (
              <Field label="Approved">
                {formatDateTime(p.approvedAt)}
                {p.approvedBy && ` by ${p.approvedBy}`}
              </Field>
            )}
          </Fields>
        </Section>

        <Section title="Personal & contact">
          <div className="flex gap-4">
            <ImageThumb fileKey={p.selfPhotoKey} alt="Self photo" className="size-20 rounded-full" />
            <div className="flex-1">
              <Fields>
                <Field label="Owner">{p.ownerName}</Field>
                <Field label="Date of birth">
                  {p.dateOfBirth && (
                    <>
                      {formatDate(p.dateOfBirth)} <span className="text-slate-500">(age {ageOn(p.dateOfBirth)})</span>
                    </>
                  )}
                </Field>
                <Field label="Mobile">
                  <span className="tabular-nums">{p.mobile}</span>
                </Field>
                <Field label="Family mobile">{p.familyMobile && <span className="tabular-nums">{p.familyMobile}</span>}</Field>
                <Field label="Email">{p.email}</Field>
              </Fields>
            </div>
          </div>
        </Section>

        <Section title="Business & licence">
          <Fields>
            <Field label="Firm name">{p.businessName}</Field>
            <Field label="Licence number">{p.licenseNumber}</Field>
            <Field label="Licence document">
              <DocumentPreview fileKey={p.licenseDocKey} />
            </Field>
          </Fields>
        </Section>

        <Section title="GST">
          <Fields>
            <Field label="GSTIN">{p.gstin && <span className="font-mono">{p.gstin}</span>}</Field>
          </Fields>
        </Section>

        <Section title="Address & map">
          <Fields>
            <Field label="Address">{p.addressLine}</Field>
            <Field label="Village">{p.village?.path}</Field>
            <Field label="PIN code">{p.pinCode}</Field>
            <Field label="Map address">{p.mapAddress}</Field>
            <Field label="Map pin">
              <MapLink lat={p.latitude} lng={p.longitude} />
            </Field>
          </Fields>
        </Section>

        <Section title="Offices">
          {p.offices.length ? (
            <ul className="space-y-2 text-sm">
              {p.offices.map((o) => (
                <li key={o.id}>
                  <p className="font-medium text-slate-900">{o.name}</p>
                  <p className="text-slate-600">{o.address}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-400">No offices</p>
          )}
        </Section>

        <Section title="Photos" className="lg:col-span-2">
          <div className="flex flex-wrap gap-4">
            <figure>
              <ImageThumb fileKey={p.shopPhotoKey} alt="Shop front photo" className="size-32" />
              <figcaption className="mt-1 text-xs text-slate-500">Shop front</figcaption>
            </figure>
            <figure>
              <ImageThumb fileKey={p.selfPhotoKey} alt="Self photo" className="size-32" />
              <figcaption className="mt-1 text-xs text-slate-500">Self</figcaption>
            </figure>
            {p.additionalPhotoKeys.map((k, i) => (
              <figure key={k}>
                <ImageThumb fileKey={k} alt={`Additional photo ${i + 1}`} className="size-32" />
                <figcaption className="mt-1 text-xs text-slate-500">Additional {i + 1}</figcaption>
              </figure>
            ))}
          </div>
        </Section>

        <Section title="Agricultural details">
          <Fields>
            <Field label="Land">{p.landArea != null && `${p.landArea} ${p.landUnit?.name ?? ''}`.trim()}</Field>
            <Field label="Crops">{p.crops.map((c) => c.name).join(', ')}</Field>
            <Field label="SCT Vedic user">{yesNo(p.isSctVedicUser)}</Field>
          </Fields>
        </Section>

        <Section title="Field officers">
          <p className="mb-2 text-sm text-slate-600">Appointed: {p.fieldOfficerAppointed ? 'Yes' : 'No'}</p>
          {p.fieldOfficers.length > 0 && (
            <ul className="space-y-1 text-sm">
              {p.fieldOfficers.map((f) => (
                <li key={f.id}>
                  {f.name} · <span className="tabular-nums">{f.mobile}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>

        <Section title="Verification history" className="lg:col-span-2">
          {p.history.length ? (
            <ol className="space-y-2 text-sm">
              {p.history.map((h) => (
                <li key={h.id} className="flex flex-wrap gap-x-2">
                  <span className="font-medium text-slate-900">{HISTORY_LABEL[h.action]}</span>
                  <span className="text-slate-500">
                    {formatDateTime(h.createdAt)}
                    {h.actorName && ` · ${h.actorName}`}
                  </span>
                  {h.remarks && <span className="w-full text-slate-700">“{h.remarks}”</span>}
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-sm text-slate-400">Not submitted yet</p>
          )}
        </Section>
      </div>
    </div>
  );
}
