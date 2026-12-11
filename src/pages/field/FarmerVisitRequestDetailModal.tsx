import { Link } from 'react-router';
import { farmerVisitRequestsApi, type FarmerVisitRequestDetail } from '@/api/visits.api';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, ImageThumb, Section } from '@/pages/profiles/BusinessProfileParts';
import { useDetail } from '@/pages/support/ticketParts';
import { dayWithName, DetailBody, DistanceFlag, DistributorText, FreeOfCostNote, PhotoGrid, useCloseOnForbidden } from './farmVisitParts';
import { FarmerVisitStatusBadge, NO_VISIT_REQUEST_ACCESS } from './visitParts';

/**
 * Farmer visit request (GET /farmer-visit-requests/:id, farm_visits:view): date / day, note, status timeline, farmer Visit Done (remark, photos), Distributor Visit Done (visit photos with location), cancellation, FREE_OF_COST note. A 403 closes with NO_VISIT_REQUEST_ACCESS.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface FarmerVisitRequestDetailModalProps {
  requestId: string | null;
  onClose(): void;
}

/** The request's history from its timestamps, oldest first. */
function timeline(r: FarmerVisitRequestDetail): { label: string; at: string; note?: string | null }[] {
  const items: { label: string; at: string | null; note?: string | null }[] = [
    { label: 'Scheduled by the farmer', at: r.scheduledOn },
    { label: 'Farmer marked Visit Done', at: r.farmerDoneAt },
    { label: 'Distributor marked Visit Done', at: r.distributorDoneAt },
    { label: 'Not Completed (no Visit Done in time)', at: r.notCompletedAt },
    {
      label: r.cancelledBy === 'SYSTEM' ? 'Cancelled automatically' : 'Cancelled by the farmer',
      at: r.cancelledAt,
      note: r.cancelReason,
    },
  ];
  return items.filter((i): i is { label: string; at: string; note?: string | null } => !!i.at).sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * One farmer visit request (Farmer App Module 17; DA24 / Profiles → Farmer Visit Requests; read-only): the farmer, the
 * Distributor it was scheduled with, the date and day, the note, the status with its timeline, the farmer's Visit Done
 * (remark, photos) and the Distributor's Visit Done (the recorded farm visit: purpose, remarks, live photos, distance and
 * Location flag), and why it was cancelled. Visits are free of cost.
 */
export function FarmerVisitRequestDetailModal({ requestId, onClose }: FarmerVisitRequestDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<FarmerVisitRequestDetail>(requestId, farmerVisitRequestsApi.get);
  const r = detail.data && detail.data.id === requestId ? detail.data : null;
  useCloseOnForbidden(detail.error, NO_VISIT_REQUEST_ACCESS, onClose);

  return (
    <Modal
      open={!!requestId}
      onClose={onClose}
      size="xl"
      title="Farmer visit request"
      description={r ? `${r.farmer.name} · ${dayWithName(r.visitDate, r.visitDay)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      <DetailBody error={detail.error} ready={!!r} loadingLabel="Loading visit request…" onRetry={() => void detail.reload()}>
        {() =>
          r && (
            <>
              <FreeOfCostNote />
              <Section title="Request">
                <Fields>
                  <Field label="Status">
                    <FarmerVisitStatusBadge status={r.status} />
                  </Field>
                  <Field label="Visit date">{dayWithName(r.visitDate, r.visitDay)}</Field>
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
                  <Field label="Distributor">
                    <DistributorText distributor={r.distributor} />
                  </Field>
                  <Field label="Note">{r.note ? <span className="whitespace-pre-line">{r.note}</span> : null}</Field>
                  <Field label="Scheduled on">{formatDateTime(r.scheduledOn)}</Field>
                  {r.status === 'CANCELLED' && (
                    <Field label="Cancelled">
                      {formatDateTime(r.cancelledAt)}
                      {r.cancelledBy === 'SYSTEM' ? ' · automatically' : ' · by the farmer'}
                      {r.cancelReason ? ` · ${r.cancelReason}` : ''}
                    </Field>
                  )}
                </Fields>
              </Section>

              <Section title="Timeline">
                <ol className="space-y-2" aria-label="Request timeline">
                  {timeline(r).map((t) => (
                    <li key={t.label} className="border-l-2 border-slate-200 pl-3 text-sm">
                      <p className="text-slate-800">{t.label}</p>
                      <p className="text-xs text-slate-500">
                        {formatDateTime(t.at)}
                        {t.note ? ` · ${t.note}` : ''}
                      </p>
                    </li>
                  ))}
                </ol>
              </Section>

              <Section title="Farmer's Visit Done">
                {r.farmerDone ? (
                  <div className="space-y-3">
                    <Fields>
                      <Field label="Marked">{formatDateTime(r.farmerDone.at)}</Field>
                      <Field label="Remark">{r.farmerDone.remark}</Field>
                    </Fields>
                    {r.farmerDone.photoKeys.length ? (
                      <ul className="flex flex-wrap gap-3" aria-label="Farmer photos">
                        {r.farmerDone.photoKeys.map((key, i) => (
                          <li key={key}>
                            <ImageThumb fileKey={key} alt={`Farmer photo ${i + 1}`} className="size-28" />
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-sm text-slate-500">No photos.</p>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Not marked by the farmer.</p>
                )}
              </Section>

              <Section title="Distributor's Visit Done">
                {r.distributorDone ? (
                  <div className="space-y-3">
                    <Fields>
                      <Field label="Visited">{formatDateTime(r.distributorDone.at)}</Field>
                      <Field label="Purpose">{r.distributorDone.purpose.name}</Field>
                      <Field label="Remarks">
                        {r.distributorDone.remarks ? <span className="whitespace-pre-line">{r.distributorDone.remarks}</span> : null}
                      </Field>
                      <Field label="Distance from farm">
                        <DistanceFlag
                          distanceFromFarmM={r.distributorDone.distanceFromFarmM}
                          locationFlag={r.distributorDone.locationFlag}
                        />
                      </Field>
                    </Fields>
                    <PhotoGrid photos={r.distributorDone.photos} label="Visit photo" />
                  </div>
                ) : (
                  <p className="text-sm text-slate-500">Not marked by the distributor.</p>
                )}
              </Section>
            </>
          )
        }
      </DetailBody>
    </Modal>
  );
}
