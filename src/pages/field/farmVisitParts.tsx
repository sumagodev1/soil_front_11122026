import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ACCOUNT_STATUS_LABEL } from '@/api/profiles.api';
import type { ExportFormat, NamedRef, TaskDistributorRef, TaskOfficerRef } from '@/api/tasks.api';
import type { DistributorVisitRequest, FarmerRef, FarmerVisitRequest, FarmVisit, VisitPhoto } from '@/api/visits.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import type { Column } from '@/components/common/DataTable';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import type { ListParams } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { ImageThumb, MapLink } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { exportQuery, type DetailError } from '@/pages/support/ticketParts';
import {
  DistributorRequestStatusBadge,
  FarmerVisitStatusBadge,
  formatDistance,
  FREE_OF_COST,
  LocationFlagBadge,
  visitPhotoCaption,
} from './visitParts';

/**
 * FE-1 helpers of the step 18b visit screens (DA24 Farm Visits & Visit Requests, Profiles → Farmer Visit Requests,
 * the farmer record's Visits tab): `?<key>=<id>` links, detail-dialog states, table columns and the filter bar.
 */

// ── Links and detail dialogs ────────────────────────────────────────────────

/**
 * The record shown in a detail dialog from `?<key>=<id>` (the bell / another screen) or a row — `useOpenParam` of
 * ticketParts for any parameter name (`open`, `request`, `visitRequest`). Without the view permission nothing
 * opens: a toast says so and the parameter is removed (replace). Closing the dialog removes the parameter.
 */
export function useLinkParam(key: string, canView: boolean, deniedMessage: string) {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get(key);
  const [openId, setOpenId] = useState<string | null>(canView ? fromUrl : null);
  /** The refused link already announced (StrictMode runs effects twice). */
  const refused = useRef<string | null>(null);
  const dropParam = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(key);
          return next;
        },
        { replace: true },
      ),
    [setParams, key],
  );
  useEffect(() => {
    if (!fromUrl) {
      refused.current = null;
      return;
    }
    if (canView) {
      setOpenId(fromUrl);
      return;
    }
    if (refused.current !== fromUrl) {
      refused.current = fromUrl;
      toast.error(deniedMessage);
    }
    dropParam();
  }, [fromUrl, canView, deniedMessage, dropParam]);
  const close = useCallback(() => {
    setOpenId(null);
    if (fromUrl) dropParam();
  }, [fromUrl, dropParam]);
  return { openId: canView ? openId : null, setOpenId, close };
}

/** A detail dialog whose record answered 403 closes with the "no access" toast. */
export function useCloseOnForbidden(error: DetailError | null, message: string, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (error?.status !== 403) return;
    toast.error(message);
    onCloseRef.current();
  }, [error, message]);
}

/**
 * The body of a detail dialog: nothing on 403 (the dialog closes), the error with Retry when nothing is loaded,
 * a spinner while loading, else the record (with a "could not refresh" note when a reload failed).
 */
export function DetailBody({
  error,
  ready,
  loadingLabel,
  onRetry,
  children,
}: {
  error: DetailError | null;
  ready: boolean;
  loadingLabel: string;
  onRetry: () => void;
  children: () => ReactNode;
}) {
  const retry = (
    <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={onRetry}>
      Retry
    </Button>
  );
  if (error?.status === 403) return null;
  if (error && !ready)
    return (
      <Alert tone="error">
        {error.message}
        {retry}
      </Alert>
    );
  if (!ready)
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
        <Spinner /> {loadingLabel}
      </p>
    );
  return (
    <div className="space-y-4">
      {error && (
        <Alert tone="error">
          Could not refresh: {error.message}
          {retry}
        </Alert>
      )}
      {children()}
    </div>
  );
}

/** "All distributor visits are completely FREE OF COST." */
export function FreeOfCostNote() {
  return <Alert tone="info">{FREE_OF_COST}</Alert>;
}

// ── Cells ───────────────────────────────────────────────────────────────────

export function FarmerCell({ farmer }: { farmer: FarmerRef }) {
  return (
    <div className="min-w-40">
      <p className="font-medium text-slate-900">{farmer.name}</p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{farmer.code}</span> · <span className="tabular-nums">{farmer.mobile}</span>
      </p>
      <p className="line-clamp-1 text-xs text-slate-500" title={farmer.villagePath}>
        {farmer.villagePath}
      </p>
    </div>
  );
}

export function DistributorCell({ distributor: d }: { distributor: TaskDistributorRef }) {
  return (
    <div className="min-w-40">
      <p className="font-medium text-slate-900">{d.businessName}</p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{d.code}</span>
        {d.tier ? ` · ${d.tier.name}` : ''}
      </p>
      <p className="text-xs text-slate-500">{d.ownerName}</p>
    </div>
  );
}

export function OfficerCell({ officer: o }: { officer: TaskOfficerRef }) {
  return (
    <div className="min-w-36">
      <p className="font-medium text-slate-900">{o.name}</p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{o.code}</span>
        {o.designation ? ` · ${o.designation.name}` : ''}
      </p>
    </div>
  );
}

/** "DST-000001 · Sr. FSC · owner · mobile" under the business name (detail dialogs). */
export function DistributorText({ distributor: d }: { distributor: TaskDistributorRef }) {
  return (
    <span>
      <span className="font-medium">{d.businessName}</span> <span className="font-mono text-xs text-slate-500">{d.code}</span>
      <span className="block text-xs text-slate-500">
        {[d.tier?.name, d.ownerName, d.mobile].filter(Boolean).join(' · ')}
        {d.accountStatus !== 'ACTIVE' ? ` · ${ACCOUNT_STATUS_LABEL[d.accountStatus] ?? d.accountStatus}` : ''}
      </span>
    </span>
  );
}

/** Live-camera photos without the farm line (the farm pin is not part of a request's Visit Done). */
export function PhotoGrid({ photos, label }: { photos: VisitPhoto[]; label: string }) {
  if (!photos.length) return <p className="text-sm text-slate-500">No photos.</p>;
  return (
    <ul className="flex flex-wrap gap-4" aria-label={`${label}s`}>
      {photos.map((p, i) => (
        <li key={p.fileKey} className="w-56 space-y-1 text-xs text-slate-600">
          <ImageThumb fileKey={p.fileKey} alt={`${label} ${i + 1}`} className="size-32" />
          <p className="tabular-nums">{visitPhotoCaption(p)}</p>
          <MapLink lat={p.latitude} lng={p.longitude} />
        </li>
      ))}
    </ul>
  );
}

/** The distance from the farm with the Location flag. */
export function DistanceFlag({ distanceFromFarmM, locationFlag }: Pick<FarmVisit, 'distanceFromFarmM' | 'locationFlag'>) {
  return (
    <span className="flex flex-wrap items-center gap-1.5 whitespace-nowrap">
      <span className="text-sm tabular-nums">{formatDistance(distanceFromFarmM)}</span>
      <LocationFlagBadge flag={locationFlag} />
    </span>
  );
}

/** A calendar date with its weekday ("12 Dec 2026 · Saturday"). */
export const dayWithName = (day: string, weekday?: string | null) => (weekday ? `${formatDay(day)} · ${weekday}` : formatDay(day));

const openButton = (label: string, onClick: () => void) => (
  // A real button so keyboard and screen-reader users can open the record (the row click is mouse-only).
  <Button type="button" variant="secondary" className="px-2.5 py-1" aria-label={label} onClick={onClick}>
    Open
  </Button>
);

// ── Columns ─────────────────────────────────────────────────────────────────

/** Distributor farm visits. `onOpen` absent (no farm_visits:view) = no Open buttons. */
export function farmVisitColumns({ onOpen, showFarmer = true }: { onOpen?: (id: string) => void; showFarmer?: boolean }) {
  const cols: Column<FarmVisit>[] = [
    {
      key: 'visitedAt',
      header: 'Visited',
      sortKey: 'visitedAt',
      cell: (v) => <span className="text-sm whitespace-nowrap">{formatDateTime(v.visitedAt)}</span>,
    },
  ];
  if (showFarmer) cols.push({ key: 'farmer', header: 'Farmer', cell: (v) => <FarmerCell farmer={v.farmer} /> });
  cols.push(
    { key: 'distributor', header: 'Distributor', cell: (v) => <DistributorCell distributor={v.distributor} /> },
    { key: 'purpose', header: 'Purpose', cell: (v) => <span className="text-sm">{v.purpose.name}</span> },
    {
      key: 'photos',
      header: 'Photos',
      cell: (v) => (
        <span className="flex items-center gap-2">
          <ImageThumb fileKey={v.thumbnailKey} alt={`Visit photo of ${v.farmer.name}`} className="size-12" />
          <span className="text-xs text-slate-500 tabular-nums">{v.photoCount}</span>
        </span>
      ),
    },
    {
      key: 'distance',
      header: 'Distance from farm',
      sortKey: 'distance',
      cell: (v) => <DistanceFlag distanceFromFarmM={v.distanceFromFarmM} locationFlag={v.locationFlag} />,
    },
    {
      key: 'links',
      header: 'Linked to',
      cell: (v) =>
        v.farmerRequestId || v.taskId || v.linkedTaskId ? (
          <span className="flex flex-wrap gap-1">
            {v.farmerRequestId && <Badge tone="brand">Farmer request</Badge>}
            {(v.taskId || v.linkedTaskId) && <Badge tone="blue">Task</Badge>}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
  );
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (v) => openButton(`Open visit to ${v.farmer.name} on ${formatDateTime(v.visitedAt)}`, () => onOpen(v.id)),
    });
  return cols;
}

/** Farmer visit requests. */
export function farmerRequestColumns({ onOpen, showFarmer = true }: { onOpen?: (id: string) => void; showFarmer?: boolean }) {
  const cols: Column<FarmerVisitRequest>[] = [
    {
      key: 'visitDate',
      header: 'Visit date',
      sortKey: 'visitDate',
      cell: (r) => (
        <div className="text-sm whitespace-nowrap">
          <p className="text-slate-900">{formatDay(r.visitDate)}</p>
          <p className="text-xs text-slate-500">{r.visitDay}</p>
        </div>
      ),
    },
  ];
  if (showFarmer) cols.push({ key: 'farmer', header: 'Farmer', cell: (r) => <FarmerCell farmer={r.farmer} /> });
  cols.push(
    { key: 'distributor', header: 'Distributor', cell: (r) => <DistributorCell distributor={r.distributor} /> },
    {
      key: 'note',
      header: 'Note',
      cell: (r) =>
        r.note ? (
          <p className="line-clamp-2 max-w-56 text-sm text-slate-700" title={r.note}>
            {r.note}
          </p>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => (
        <div className="min-w-28">
          <FarmerVisitStatusBadge status={r.status} />
          {r.status === 'CANCELLED' && (
            <p className="mt-0.5 text-xs text-slate-500" title={r.cancelReason ?? undefined}>
              {r.cancelledBy === 'SYSTEM' ? (r.cancelReason ?? 'Cancelled automatically') : 'By the farmer'}
            </p>
          )}
          {r.status === 'VISIT_DONE' && <p className="mt-0.5 text-xs text-slate-500">{doneBy(r)}</p>}
        </div>
      ),
    },
    {
      key: 'scheduledOn',
      header: 'Scheduled on',
      sortKey: 'scheduledOn',
      cell: (r) => <span className="text-sm whitespace-nowrap">{formatDateTime(r.scheduledOn)}</span>,
    },
  );
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (r) => openButton(`Open visit request of ${r.farmer.name} for ${formatDay(r.visitDate)}`, () => onOpen(r.id)),
    });
  return cols;
}

/** Who confirmed a done visit ("Farmer and distributor", "Farmer", "Distributor"). */
export function doneBy(r: Pick<FarmerVisitRequest, 'farmerDoneAt' | 'distributorDoneAt'>): string {
  if (r.farmerDoneAt && r.distributorDoneAt) return 'Farmer and distributor';
  if (r.farmerDoneAt) return 'Farmer';
  if (r.distributorDoneAt) return 'Distributor';
  return '';
}

/** Distributor visit requests to seniors. */
export function distributorRequestColumns({ onOpen }: { onOpen?: (id: string) => void }) {
  const cols: Column<DistributorVisitRequest>[] = [
    {
      key: 'createdAt',
      header: 'Raised',
      sortKey: 'createdAt',
      cell: (r) => <span className="text-sm whitespace-nowrap">{formatDateTime(r.createdAt)}</span>,
    },
    { key: 'requester', header: 'Requested by', cell: (r) => <DistributorCell distributor={r.requester} /> },
    { key: 'recipient', header: 'Senior', cell: (r) => <DistributorCell distributor={r.recipient} /> },
    { key: 'purpose', header: 'Purpose', cell: (r) => <span className="text-sm">{r.purpose.name}</span> },
    {
      key: 'preferredDate',
      header: 'Preferred date',
      sortKey: 'preferredDate',
      cell: (r) => (
        <div className="text-sm whitespace-nowrap">
          <p>{formatDay(r.preferredDate)}</p>
          {r.plannedVisitDate && <p className="text-xs text-slate-500">Planned {formatDay(r.plannedVisitDate)}</p>}
        </div>
      ),
    },
    {
      key: 'village',
      header: 'Village',
      cell: (r) => (
        <span className="text-sm" title={r.village.path}>
          {r.village.name}
        </span>
      ),
    },
    { key: 'status', header: 'Status', cell: (r) => <DistributorRequestStatusBadge status={r.status} /> },
  ];
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (r) => openButton(`Open visit request of ${r.requester.businessName} to ${r.recipient.businessName}`, () => onOpen(r.id)),
    });
  return cols;
}

// ── Filters ─────────────────────────────────────────────────────────────────

type ListLike = {
  params: ListParams;
  setParams: (patch: Partial<Omit<ListParams, 'filters'>> & { filters?: Record<string, string> }) => void;
  hasFilters: (keep?: readonly string[]) => boolean;
  clearFilters: (keep?: readonly string[]) => void;
};

/** Options of a master-value select; inactive values are marked, a chosen value not in the list stays selectable. */
export function namedOptions(items: (NamedRef & { isActive?: boolean })[] | undefined, value: string | undefined, chosen: string) {
  return [
    ...(items ?? []).map((i) => ({ value: i.id, label: i.isActive === false ? `${i.name} (inactive)` : i.name })),
    ...(value && !items?.some((i) => i.id === value) ? [{ value, label: chosen }] : []),
  ];
}

/**
 * Filter bar of the visit lists (kept in the URL by useListQuery): search, Distributor (distributors:list), role (tier,
 * when `tiers` is given), a date range, `children` (status / purpose / flag), area (locations:list), Clear filters and
 * Export (when `onExport` is given; disabled while the date range is inverted).
 */
export function VisitFilterBar({
  list,
  searchPlaceholder,
  dateLabel,
  tiers,
  knownDistributor,
  onExport,
  top,
  children,
}: {
  list: ListLike;
  searchPlaceholder: string;
  dateLabel: string;
  tiers?: NamedRef[] | null;
  knownDistributor?: { id: string; code: string; businessName: string };
  onExport?: (query: Record<string, string>, format: ExportFormat) => Promise<void>;
  /** A row above the search (multi-value toggles). */
  top?: ReactNode;
  children?: ReactNode;
}) {
  const { can } = useCan();
  const { params, setParams } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const [locationKey, setLocationKey] = useState(0);
  const rangeBad = badRange(f.from, f.to);
  return (
    <>
      {top && <div className="mb-3 flex flex-wrap items-center gap-3">{top}</div>}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder={searchPlaceholder}
        />
        {can('distributors:list') && (
          <DistributorPicker
            className="w-64"
            value={f.distributorId ?? ''}
            knownLabel={knownDistributor}
            onChange={(distributorId) => setFilter({ distributorId })}
          />
        )}
        {tiers !== undefined && (
          <Select
            searchable
            className="w-40"
            aria-label="Role"
            placeholder="All roles"
            options={namedOptions(tiers ?? undefined, f.tierId, 'Chosen role')}
            value={f.tierId}
            onChange={(e) => setFilter({ tierId: e.target.value })}
          />
        )}
        {children}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label={dateLabel} from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton
          active={list.hasFilters([])}
          onClick={() => {
            list.clearFilters([]);
            setLocationKey((k) => k + 1);
          }}
        />
        {onExport && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel={dateLabel}
              onExport={(format) => runExport(() => onExport(exportQuery(params), format))}
            />
          </div>
        )}
      </div>
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}
    </>
  );
}
