import { Camera } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import type { CropResult, DeletedFilter, MonitoringDistributorRef, MonitoringOfficerRef } from '@/api/monitoring.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import type { Column } from '@/components/common/DataTable';
import { toast } from '@/components/feedback/toast';
import { formatDateTime } from '@/lib/format';
import { ImageThumb } from '@/pages/profiles/BusinessProfileParts';
import type { DetailError } from '@/pages/support/ticketParts';

/** FE-2 helpers of the step 19 Crop Results screens (Admin Panel §6.7, the farmer record's Crop results tab). */

export const NO_CROP_RESULT_ACCESS = 'You do not have access to this crop result';

/** The crop filter's "Other crop" value (cropResultsApi.list `cropId`). */
export const OTHER_CROP = 'OTHER';

/** `deleted` filter options; the empty value = all submissions. */
export const DELETED_FILTER_LABEL: Record<DeletedFilter, string> = { exclude: 'Hide deleted', only: 'Only deleted' };
export const DELETED_FILTERS: DeletedFilter[] = ['exclude', 'only'];

/**
 * A detail dialog whose record answered 403 (no access) or 404 (out of scope / gone) closes with a toast: the
 * "no access" message for 403, the server's message ("Crop result not found.") for 404.
 */
export function useCloseOnDenied(error: DetailError | null, noAccess: string, onClose: () => void) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (error?.status !== 403 && error?.status !== 404) return;
    toast.error(error.status === 403 ? noAccess : error.message);
    onCloseRef.current();
  }, [error, noAccess]);
}

/** The error a detail dialog shows in place (403 / 404 close the dialog instead). */
export const shownError = (error: DetailError | null) => (error && error.status !== 403 && error.status !== 404 ? error : null);

export function DeletedByFarmerBadge({ at }: { at: string }) {
  return (
    <Badge tone="red" title={`Deleted by the farmer in the app on ${formatDateTime(at)}`}>
      Deleted by farmer
    </Badge>
  );
}

/** The plantation's crop, or the Other Crop name with an "Other crop" marker. */
export function CropText({ r }: { r: Pick<CropResult, 'crop' | 'otherCropName'> }) {
  if (r.crop) return <span className="font-medium text-slate-900">{r.crop.name}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-slate-900">{r.otherCropName ?? '—'}</span>
      <Badge>Other crop</Badge>
    </span>
  );
}

/** "Crop · Farm (dd/mm/yyyy)" or a dash (Other Crop, or the plantation was deleted since). */
export const plantationText = (r: Pick<CropResult, 'plantation'>) => r.plantation?.label ?? null;

export function OfficerText({ officer }: { officer: MonitoringOfficerRef | null }) {
  if (!officer) return <span className="text-slate-400">—</span>;
  return (
    <div className="min-w-32">
      <p className="text-sm text-slate-900">{officer.name}</p>
      <p className="font-mono text-xs text-slate-500">{officer.code}</p>
    </div>
  );
}

export function DistributorText({ distributor: d }: { distributor: MonitoringDistributorRef | null }) {
  if (!d) return <span className="text-slate-400">—</span>;
  return (
    <div className="min-w-36">
      <p className="text-sm text-slate-900">{d.businessName}</p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{d.code}</span>
        {d.tier ? ` · ${d.tier.name}` : ''}
      </p>
    </div>
  );
}

/** The farmer's name (a link to the record with farmers:view), code and mobile. */
export function FarmerLinkCell({
  farmer,
  canOpenFarmer,
}: {
  farmer: { id: string; code: string; name: string; mobile?: string; villagePath?: string };
  canOpenFarmer: boolean;
}) {
  return (
    <div className="min-w-40">
      {canOpenFarmer ? (
        <Link to={`/profiles/farmers/${farmer.id}`} className="font-medium text-brand-700 underline" onClick={(e) => e.stopPropagation()}>
          {farmer.name}
        </Link>
      ) : (
        <p className="font-medium text-slate-900">{farmer.name}</p>
      )}
      <p className="text-xs text-slate-500">
        <span className="font-mono">{farmer.code}</span>
        {farmer.mobile ? (
          <>
            {' · '}
            <span className="tabular-nums">{farmer.mobile}</span>
          </>
        ) : null}
      </p>
      {farmer.villagePath && (
        <p className="line-clamp-1 text-xs text-slate-500" title={farmer.villagePath}>
          {farmer.villagePath}
        </p>
      )}
    </div>
  );
}

/**
 * Placeholder of the list thumbnail when the user cannot open the photos: crop result photos are served only with
 * crop_results:view (the `crop_result` file-access rule), so crop_results:list alone shows the photo count instead.
 */
export function PhotoCountChip({ count }: { count: number }) {
  const label = `${count} ${count === 1 ? 'photo' : 'photos'}`;
  return (
    <span
      className="flex size-12 shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-500"
      title={label}
      aria-label={label}
    >
      <Camera className="size-4 text-slate-400" aria-hidden />
      <span className="tabular-nums">{count}</span>
    </span>
  );
}

const cropLabel = (r: CropResult) => r.crop?.name ?? r.otherCropName ?? 'crop result';

/**
 * Columns of the crop result lists. `onOpen` absent (no crop_results:view) = no Open buttons, and the thumbnail is
 * replaced by a photo-count chip (the photos are served only with crop_results:view). `showFarmer` false (the farmer
 * record's tab) leaves out the photo, farmer, Officer and Distributor.
 */
export function cropResultColumns({
  onOpen,
  canOpenFarmer,
  showFarmer = true,
}: {
  onOpen?: (id: string) => void;
  canOpenFarmer: boolean;
  showFarmer?: boolean;
}): Column<CropResult>[] {
  const canSeePhotos = !!onOpen;
  const cols: Column<CropResult>[] = [];
  if (showFarmer)
    cols.push({
      key: 'photo',
      header: <span className="sr-only">Photo</span>,
      cell: (r) =>
        canSeePhotos ? (
          <ImageThumb fileKey={r.thumbnailKey} alt={`Crop result photo of ${r.farmer.name}`} className="size-12" />
        ) : (
          <PhotoCountChip count={r.photoCount} />
        ),
    });
  cols.push({
    key: 'submittedAt',
    header: 'Submitted',
    sortKey: showFarmer ? 'submittedAt' : undefined,
    cell: (r) => <span className="text-sm whitespace-nowrap">{formatDateTime(r.submittedAt)}</span>,
  });
  if (showFarmer)
    cols.push({ key: 'farmer', header: 'Farmer', cell: (r) => <FarmerLinkCell farmer={r.farmer} canOpenFarmer={canOpenFarmer} /> });
  cols.push(
    { key: 'crop', header: 'Crop', cell: (r) => <CropText r={r} /> },
    {
      key: 'plantation',
      header: 'Plantation',
      cell: (r) => <span className="text-sm text-slate-700">{plantationText(r) ?? <span className="text-slate-400">—</span>}</span>,
    },
    {
      key: 'photoCount',
      header: 'Photos',
      className: 'text-right tabular-nums',
      headerClassName: 'text-right',
      cell: (r) => r.photoCount,
    },
    {
      key: 'productCount',
      header: 'Products',
      className: 'text-right tabular-nums',
      headerClassName: 'text-right',
      cell: (r) => r.productCount,
    },
  );
  if (showFarmer)
    cols.push(
      { key: 'officer', header: 'Officer', cell: (r) => <OfficerText officer={r.officer} /> },
      { key: 'distributor', header: 'Distributor', cell: (r) => <DistributorText distributor={r.distributor} /> },
    );
  cols.push({
    key: 'deleted',
    header: <span className="sr-only">Deleted</span>,
    cell: (r) => (r.deletedByFarmerAt ? <DeletedByFarmerBadge at={r.deletedByFarmerAt} /> : null),
  });
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (r) => (
        // A real button so keyboard and screen-reader users can open the record (the row click is mouse-only).
        <Button
          type="button"
          variant="secondary"
          className="px-2.5 py-1"
          aria-label={`Open crop result ${cropLabel(r)} of ${r.farmer.name} on ${formatDateTime(r.submittedAt)}`}
          onClick={(e) => {
            e.stopPropagation();
            onOpen(r.id);
          }}
        >
          Open
        </Button>
      ),
    });
  return cols;
}
