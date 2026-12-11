import { useMemo, useState } from 'react';
import { cropResultsApi } from '@/api/monitoring.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { DataTable } from '@/components/common/DataTable';
import { Spinner } from '@/components/common/Spinner';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { CropResultDetailModal } from '@/pages/monitoring/CropResultDetailModal';
import { cropResultColumns } from '@/pages/monitoring/cropResultParts';

/** Props are FIXED by the step 19 contract (FE-2 owns this file and renders it from FarmerDetailPage). */
export interface FarmerCropResultsTabProps {
  farmerId: string;
}

/** GET /farmers/:id/crop-results returns at most this many submissions (newest first). */
const MAX_ROWS = 100;

/**
 * Farmer record → Crop results (GET /farmers/:id/crop-results; farmers:view + crop_results:list): every submission of
 * the farmer, newest first, including those the farmer deleted in the app (flagged). A row opens the crop result with
 * crop_results:view.
 */
export function FarmerCropResultsTab({ farmerId }: FarmerCropResultsTabProps) {
  const { can } = useCan();
  const canView = can('crop_results:view');
  const results = useAsync(() => cropResultsApi.forFarmer(farmerId), [farmerId]);
  const [openId, setOpenId] = useState<string | null>(null);
  const columns = useMemo(
    () => cropResultColumns({ onOpen: canView ? setOpenId : undefined, canOpenFarmer: false, showFarmer: false }),
    [canView],
  );

  if (results.error && !results.data)
    return (
      <Alert tone="error">
        {results.error}
        <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void results.reload()}>
          Retry
        </Button>
      </Alert>
    );
  const rows = results.data;
  if (!rows)
    return (
      <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
        <Spinner /> Loading crop results…
      </p>
    );

  return (
    <div className="space-y-3">
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        onRowClick={canView ? (r) => setOpenId(r.id) : undefined}
        rowClassName={(r) => (r.deletedByFarmerAt ? 'text-slate-500' : undefined)}
        emptyTitle="No crop results"
        emptyText="Crop results the farmer submits in the Farmer App appear here."
      />
      {rows.length >= MAX_ROWS && <p className="text-xs text-slate-500">Showing the latest {MAX_ROWS}.</p>}
      <CropResultDetailModal cropResultId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
