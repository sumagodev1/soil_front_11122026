import { useMemo, useState, type ReactNode } from 'react';
import { farmerVisitsApi, type OfficerVisit } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Spinner } from '@/components/common/Spinner';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { FarmerVisitRequestDetailModal } from '@/pages/field/FarmerVisitRequestDetailModal';
import { FarmVisitDetailModal } from '@/pages/field/FarmVisitDetailModal';
import { DistanceFlag, farmerRequestColumns, farmVisitColumns, FreeOfCostNote, OfficerCell } from '@/pages/field/farmVisitParts';
import { OfficerVisitDetailModal } from '@/pages/field/OfficerVisitDetailModal';
import { VISIT_TYPE_LABEL } from '@/pages/field/visitParts';

/**
 * Farmer record → Visits tab (GET /farmers/:id/visits, farmers:view): visit requests, Distributor farm visits and Officer visits; each section hidden when its part is null. Rows open FarmVisitDetailModal / FarmerVisitRequestDetailModal / OfficerVisitDetailModal.
 * STUB with FIXED props (step 18b contract); owner FE-1. Other files render it with exactly these props.
 */
export interface FarmerVisitsTabProps {
  farmerId: string;
}

/** Each part of GET /farmers/:id/visits holds at most this many rows (newest first). */
const PART_MAX = 100;

function Part({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <h3 className="text-sm font-semibold text-slate-900">
        {title} <span className="font-normal text-slate-500 tabular-nums">({count})</span>
      </h3>
      {children}
      {count >= PART_MAX && <p className="text-xs text-slate-500">Showing the latest {PART_MAX}.</p>}
    </section>
  );
}

/**
 * The farmer's visits (Admin Panel §6.1 Visits): visit requests the farmer scheduled and the Distributor farm visits
 * (farm_visits:list), and Officer visits (officer_visits:list); a part the caller may not list is not shown. Rows open
 * the visit / request (farm_visits:view, officer_visits:view). Visits are free of cost.
 */
export function FarmerVisitsTab({ farmerId }: FarmerVisitsTabProps) {
  const { can } = useCan();
  const canViewFarm = can('farm_visits:view');
  const canViewOfficer = can('officer_visits:view');
  const visits = useAsync(() => farmerVisitsApi.get(farmerId), [farmerId]);
  const [requestId, setRequestId] = useState<string | null>(null);
  const [visitId, setVisitId] = useState<string | null>(null);
  const [officerVisitId, setOfficerVisitId] = useState<string | null>(null);

  const requestColumns = useMemo(
    () => farmerRequestColumns({ onOpen: canViewFarm ? setRequestId : undefined, showFarmer: false }),
    [canViewFarm],
  );
  const visitColumns = useMemo(() => farmVisitColumns({ onOpen: canViewFarm ? setVisitId : undefined, showFarmer: false }), [canViewFarm]);
  const officerColumns = useMemo<Column<OfficerVisit>[]>(
    () => [
      {
        key: 'visitedAt',
        header: 'Visited',
        cell: (v) => <span className="text-sm whitespace-nowrap">{formatDateTime(v.visitedAt)}</span>,
      },
      { key: 'officer', header: 'Officer', cell: (v) => <OfficerCell officer={v.officer} /> },
      {
        key: 'type',
        header: 'Type',
        cell: (v) => (
          <span className="flex flex-wrap gap-1 text-sm">
            {VISIT_TYPE_LABEL[v.visitType] ?? v.visitType}
            {v.criticalFollowUp && <Badge tone="red">Critical follow-up</Badge>}
          </span>
        ),
      },
      { key: 'purpose', header: 'Purpose', cell: (v) => <span className="text-sm">{v.purpose.name}</span> },
      {
        key: 'distance',
        header: 'Distance from farm',
        cell: (v) => <DistanceFlag distanceFromFarmM={v.distanceFromFarmM} locationFlag={v.locationFlag} />,
      },
      {
        key: 'remarks',
        header: 'Admin remarks',
        cell: (v) => (v.hasAdminRemarks ? <Badge tone="blue">Added</Badge> : <span className="text-slate-400">—</span>),
      },
      ...(canViewOfficer
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              className: 'text-right',
              cell: (v: OfficerVisit) => (
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2.5 py-1"
                  aria-label={`Open officer visit of ${v.officer.name} on ${formatDateTime(v.visitedAt)}`}
                  onClick={() => setOfficerVisitId(v.id)}
                >
                  Open
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canViewOfficer],
  );

  if (visits.error && !visits.data)
    return (
      <Alert tone="error">
        {visits.error}
        <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void visits.reload()}>
          Retry
        </Button>
      </Alert>
    );

  const v = visits.data;
  if (!v)
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
        <Spinner /> Loading visits…
      </p>
    );
  const none = v.requests === null && v.distributorVisits === null && v.officerVisits === null;

  return (
    <div className="space-y-6">
      {none && <p className="text-sm text-slate-500">You do not have access to this farmer&apos;s visits.</p>}
      {(v.requests || v.distributorVisits) && <FreeOfCostNote />}
      {v.requests && (
        <Part title="Visit requests" count={v.requests.length}>
          <DataTable
            columns={requestColumns}
            rows={v.requests}
            rowKey={(r) => r.id}
            onRowClick={canViewFarm ? (r) => setRequestId(r.id) : undefined}
            rowClassName={(r) => (r.status === 'CANCELLED' ? 'text-slate-500' : undefined)}
            emptyTitle="No visit requests"
            emptyText="Visits the farmer schedules in the Farmer App appear here."
          />
        </Part>
      )}
      {v.distributorVisits && (
        <Part title="Distributor farm visits" count={v.distributorVisits.length}>
          <DataTable
            columns={visitColumns}
            rows={v.distributorVisits}
            rowKey={(x) => x.id}
            onRowClick={canViewFarm ? (x) => setVisitId(x.id) : undefined}
            emptyTitle="No distributor visits"
          />
        </Part>
      )}
      {v.officerVisits && (
        <Part title="Officer visits" count={v.officerVisits.length}>
          <DataTable
            columns={officerColumns}
            rows={v.officerVisits}
            rowKey={(x) => x.id}
            onRowClick={canViewOfficer ? (x) => setOfficerVisitId(x.id) : undefined}
            emptyTitle="No officer visits"
          />
        </Part>
      )}

      <FarmerVisitRequestDetailModal requestId={requestId} onClose={() => setRequestId(null)} />
      <FarmVisitDetailModal visitId={visitId} onClose={() => setVisitId(null)} />
      <OfficerVisitDetailModal visitId={officerVisitId} onClose={() => setOfficerVisitId(null)} onChanged={() => void visits.reload()} />
    </div>
  );
}
