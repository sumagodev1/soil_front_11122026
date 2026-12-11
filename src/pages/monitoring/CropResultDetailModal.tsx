import { Link } from 'react-router';
import { cropResultsApi, type CropResultDetail } from '@/api/monitoring.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { DetailBody } from '@/pages/field/farmVisitParts';
import { Field, Fields, ImageThumb, Section } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { CropText, DistributorText, NO_CROP_RESULT_ACCESS, OfficerText, shownError, useCloseOnDenied } from './cropResultParts';

/** Props are FIXED by the step 19 contract (FE-2 owns the body). */
export interface CropResultDetailModalProps {
  /** null = closed. */
  cropResultId: string | null;
  onClose(): void;
}

/**
 * One crop result (GET /crop-results/:id, crop_results:view; read-only): the 1–5 photos (click for full size), the crop
 * and plantation or the Other Crop name, the SCT products used, the description, when it was submitted and the farmer
 * (link to the record with farmers:view) with their Officer and Distributor; "Deleted by farmer on …" when the farmer
 * deleted it in the app. A 403 closes with a "no access" toast, a 404 with the server's message. Resets on id change.
 */
export function CropResultDetailModal({ cropResultId, onClose }: CropResultDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<CropResultDetail>(cropResultId, cropResultsApi.get);
  const r = detail.data && detail.data.id === cropResultId ? detail.data : null;
  useCloseOnDenied(detail.error, NO_CROP_RESULT_ACCESS, onClose);

  return (
    <Modal
      open={!!cropResultId}
      onClose={onClose}
      size="xl"
      title={r ? `Crop result · ${r.crop?.name ?? r.otherCropName ?? ''}` : 'Crop result'}
      description={r ? `${r.farmer.name} · ${r.farmer.code} · submitted ${formatDateTime(r.submittedAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <DetailBody error={shownError(detail.error)} ready={!!r} loadingLabel="Loading crop result…" onRetry={() => void detail.reload()}>
        {() =>
          r && (
            <>
              {r.deletedByFarmerAt && (
                <Alert tone="warning">
                  Deleted by farmer on {formatDateTime(r.deletedByFarmerAt)}. The farmer no longer sees it in the app; it stays here for the
                  record.
                </Alert>
              )}
              <Section title="Photos">
                <ul className="flex flex-wrap gap-3" aria-label="Crop result photos">
                  {r.photoKeys.map((key, i) => (
                    <li key={key}>
                      <ImageThumb fileKey={key} alt={`Crop result photo ${i + 1} of ${r.photoKeys.length}`} className="size-32" />
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-xs text-slate-500">Click a photo to open it full size.</p>
              </Section>

              <Section title="Crop result">
                <Fields>
                  <Field label="Crop">
                    <CropText r={r} />
                  </Field>
                  {r.plantationInfo ? (
                    <>
                      <Field label="Plantation">{r.plantation?.label ?? null}</Field>
                      <Field label="Variety">{r.plantationInfo.variety}</Field>
                      <Field label="Farm">{r.plantationInfo.farmName}</Field>
                      <Field label="Plantation date">{formatDay(r.plantationInfo.plantationDate)}</Field>
                    </>
                  ) : r.crop ? (
                    <Field label="Plantation">
                      {r.plantation?.label ?? <span className="text-slate-500">The plantation was deleted since.</span>}
                    </Field>
                  ) : null}
                  <Field label="SCT products used">
                    {r.products.length ? (
                      <ul className="list-inside list-disc" aria-label="SCT products used">
                        {r.products.map((p) => (
                          <li key={p.id}>{p.name}</li>
                        ))}
                      </ul>
                    ) : null}
                  </Field>
                  <Field label="Description">{r.description ? <span className="whitespace-pre-line">{r.description}</span> : null}</Field>
                  <Field label="Submitted on">{formatDateTime(r.submittedAt)}</Field>
                </Fields>
              </Section>

              <Section title="Farmer">
                <Fields>
                  <Field label="Farmer">
                    <span>
                      {can('farmers:view') ? (
                        <Link to={`/profiles/farmers/${r.farmer.id}`} className="font-medium text-brand-700 underline">
                          {r.farmer.name}
                        </Link>
                      ) : (
                        <span className="font-medium">{r.farmer.name}</span>
                      )}{' '}
                      <span className="font-mono text-xs text-slate-500">{r.farmer.code}</span>
                      <span className="block text-xs text-slate-500">
                        {r.farmer.mobile} · {r.farmer.villagePath}
                      </span>
                    </span>
                  </Field>
                  <Field label="Officer">{r.officer ? <OfficerText officer={r.officer} /> : null}</Field>
                  <Field label="Distributor">
                    {r.distributor ? (
                      can('distributors:list') ? (
                        <Link
                          to={`/profiles/distributors?search=${encodeURIComponent(r.distributor.code)}`}
                          className="text-brand-700 underline"
                          aria-label={`Distributor ${r.distributor.businessName} (${r.distributor.code})`}
                        >
                          <DistributorText distributor={r.distributor} />
                        </Link>
                      ) : (
                        <DistributorText distributor={r.distributor} />
                      )
                    ) : null}
                  </Field>
                </Fields>
              </Section>
            </>
          )
        }
      </DetailBody>
    </Modal>
  );
}
