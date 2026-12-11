import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { farmVisitsApi, type FarmVisitDetail } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, MapLink, Section } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { DetailBody, DistanceFlag, DistributorText, useCloseOnForbidden } from './farmVisitParts';
import { FarmerVisitRequestDetailModal } from './FarmerVisitRequestDetailModal';
import { formatDistance, FarmerVisitStatusBadge, NO_FARM_VISIT_ACCESS, VisitPhotoList } from './visitParts';

/**
 * View Visit (GET /farm-visits/:id, farm_visits:view): farmer, Distributor, purpose, remarks, VisitPhotoList with the farm pin, distance + LocationFlagBadge, linked farmer request and task copy. A 403 closes with NO_FARM_VISIT_ACCESS. Resets when visitId changes.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface FarmVisitDetailModalProps {
  visitId: string | null;
  onClose(): void;
}

/**
 * A Distributor's verified farm visit (DA24 View Visit; read-only — visits are immutable): who, when (server time),
 * purpose, remarks, the 1–3 live photos with location / accuracy / time / distance and the farm pin, the visit location
 * and the Location flag against the threshold in force at save. The farmer request it completed opens in place
 * ("View request"); the task copy links to Distributor Tasks (distributor_tasks:list + view).
 */
export function FarmVisitDetailModal({ visitId, onClose }: FarmVisitDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<FarmVisitDetail>(visitId, farmVisitsApi.get);
  // A previous visit's data is never shown for another id.
  const v = detail.data && detail.data.id === visitId ? detail.data : null;
  useCloseOnForbidden(detail.error, NO_FARM_VISIT_ACCESS, onClose);

  /** The linked farmer request, shown in place of the visit (Back returns to it). */
  const [requestId, setRequestId] = useState<string | null>(null);
  useEffect(() => setRequestId(null), [visitId]);

  const canOpenTask = can('distributor_tasks:list') && can('distributor_tasks:view');

  return (
    <>
      <Modal
        open={!!visitId && !requestId}
        onClose={onClose}
        size="xl"
        title="Farm visit"
        description={v ? `${v.farmer.name} · ${formatDateTime(v.visitedAt)}` : undefined}
        footer={
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        }
      >
        <DetailBody error={detail.error} ready={!!v} loadingLabel="Loading visit…" onRetry={() => void detail.reload()}>
          {() =>
            v && (
              <>
                {v.locationFlag === 'LOCATION_MISMATCH' && (
                  <Alert tone="warning">
                    Location Mismatch: recorded {formatDistance(v.distanceFromFarmM)} from the farmer&apos;s saved farm location (more than{' '}
                    {formatDistance(v.mismatchThresholdM)}).
                  </Alert>
                )}
                <Section title="Visit">
                  <Fields>
                    <Field label="Visited">{formatDateTime(v.visitedAt)}</Field>
                    <Field label="Distributor">
                      <DistributorText distributor={v.distributor} />
                    </Field>
                    <Field label="Farmer">
                      <span>
                        {can('farmers:view') ? (
                          <Link to={`/profiles/farmers/${v.farmer.id}`} className="font-medium text-brand-700 underline">
                            {v.farmer.name}
                          </Link>
                        ) : (
                          <span className="font-medium">{v.farmer.name}</span>
                        )}{' '}
                        <span className="font-mono text-xs text-slate-500">{v.farmer.code}</span>
                        <span className="block text-xs text-slate-500">
                          {v.farmer.mobile} · {v.farmer.villagePath}
                        </span>
                      </span>
                    </Field>
                    <Field label="Purpose">{v.purpose.name}</Field>
                    <Field label="Remarks">{v.remarks ? <span className="whitespace-pre-line">{v.remarks}</span> : null}</Field>
                  </Fields>
                </Section>

                <Section title="Location">
                  <Fields>
                    <Field label="Distance from farm">
                      <DistanceFlag distanceFromFarmM={v.distanceFromFarmM} locationFlag={v.locationFlag} />
                    </Field>
                    <Field label="Visit location">
                      <span>
                        <MapLink lat={v.location.latitude} lng={v.location.longitude} />
                        <span className="block text-xs text-slate-500">Accuracy ±{Math.round(v.location.accuracyM)} m (first photo)</span>
                      </span>
                    </Field>
                    <Field label="Saved farm location">
                      {v.farmLocation ? (
                        <MapLink lat={v.farmLocation.latitude} lng={v.farmLocation.longitude} />
                      ) : (
                        'Not saved (distance not applicable)'
                      )}
                    </Field>
                    <Field label="Mismatch distance">{`${v.mismatchThresholdM} m (setting when the visit was saved)`}</Field>
                  </Fields>
                </Section>

                <Section title="Photos">
                  <VisitPhotoList photos={v.photos} farm={v.farmLocation} />
                </Section>

                {(v.farmerRequest || v.task) && (
                  <Section title="Linked to">
                    <Fields>
                      {v.farmerRequest && (
                        <Field label="Farmer visit request">
                          <span className="inline-flex flex-wrap items-center gap-2">
                            <span>{formatDay(v.farmerRequest.visitDate)}</span>
                            <FarmerVisitStatusBadge status={v.farmerRequest.status} />
                            <Button
                              type="button"
                              variant="ghost"
                              className="px-2 py-0.5 text-brand-700"
                              onClick={() => setRequestId(v.farmerRequest!.id)}
                            >
                              View request
                            </Button>
                          </span>
                        </Field>
                      )}
                      {v.task && (
                        <Field label="Distributor task">
                          {canOpenTask ? (
                            <Link
                              to={`/field/distributor-tasks?open=${encodeURIComponent(v.task.batchId)}&distributor=${encodeURIComponent(v.distributor.id)}`}
                              className="text-brand-700 underline"
                            >
                              {v.task.title}
                            </Link>
                          ) : (
                            v.task.title
                          )}
                        </Field>
                      )}
                    </Fields>
                  </Section>
                )}
              </>
            )
          }
        </DetailBody>
      </Modal>
      <FarmerVisitRequestDetailModal requestId={requestId} onClose={() => setRequestId(null)} />
    </>
  );
}
