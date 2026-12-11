import { distributorVisitRequestsApi, type DistributorVisitRequestDetail } from '@/api/visits.api';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { DetailBody, DistributorText, useCloseOnForbidden } from './farmVisitParts';
import { DISTRIBUTOR_REQUEST_STATUS_LABEL, DistributorRequestStatusBadge, NO_VISIT_REQUEST_ACCESS } from './visitParts';

/**
 * Distributor visit request to a senior (GET /distributor-visit-requests/:id, farm_visits:view): requester, recipient, purpose, preferred / planned date, village, description, reject reason, completion remarks, history. Read-only. A 403 closes with NO_VISIT_REQUEST_ACCESS.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface DistributorVisitRequestDetailModalProps {
  requestId: string | null;
  onClose(): void;
}

/** A Distributor's visit request to a senior on their network (Distributor App Module 14; DA24 tab 3; view-only). */
export function DistributorVisitRequestDetailModal({ requestId, onClose }: DistributorVisitRequestDetailModalProps) {
  const detail = useDetail<DistributorVisitRequestDetail>(requestId, distributorVisitRequestsApi.get);
  const r = detail.data && detail.data.id === requestId ? detail.data : null;
  useCloseOnForbidden(detail.error, NO_VISIT_REQUEST_ACCESS, onClose);

  return (
    <Modal
      open={!!requestId}
      onClose={onClose}
      size="lg"
      title="Distributor visit request"
      description={r ? `${r.requester.businessName} → ${r.recipient.businessName}` : undefined}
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
              <Section title="Request">
                <Fields>
                  <Field label="Status">
                    <DistributorRequestStatusBadge status={r.status} />
                  </Field>
                  <Field label="Requested by">
                    <DistributorText distributor={r.requester} />
                  </Field>
                  <Field label="Senior">
                    <DistributorText distributor={r.recipient} />
                  </Field>
                  <Field label="Purpose">{r.purpose.name}</Field>
                  <Field label="Preferred date">{formatDay(r.preferredDate)}</Field>
                  <Field label="Planned visit date">{r.plannedVisitDate ? formatDay(r.plannedVisitDate) : null}</Field>
                  <Field label="Village">{r.village.path || r.village.name}</Field>
                  <Field label="Raised">{formatDateTime(r.createdAt)}</Field>
                </Fields>
              </Section>
              <Section title="Description">
                <p className="text-sm whitespace-pre-line text-slate-800">{r.description}</p>
              </Section>
              {r.rejectReason && (
                <Section title="Reject reason">
                  <p className="text-sm whitespace-pre-line text-slate-800">{r.rejectReason}</p>
                </Section>
              )}
              {r.completionRemarks && (
                <Section title="Completion remarks">
                  <p className="text-sm whitespace-pre-line text-slate-800">{r.completionRemarks}</p>
                </Section>
              )}
              <Section title="History">
                {r.history.length ? (
                  <ol className="space-y-2" aria-label="Request history">
                    {r.history.map((h) => (
                      <li key={`${h.status}-${h.at}`} className="border-l-2 border-slate-200 pl-3 text-sm">
                        <p className="text-slate-800">{DISTRIBUTOR_REQUEST_STATUS_LABEL[h.status] ?? h.status}</p>
                        <p className="text-xs text-slate-500">{formatDateTime(h.at)}</p>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-slate-500">No history.</p>
                )}
              </Section>
            </>
          )
        }
      </DetailBody>
    </Modal>
  );
}
