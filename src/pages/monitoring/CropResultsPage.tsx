import { useMemo, useState } from 'react';
import { cropResultsApi, type CropResult } from '@/api/monitoring.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange, DistributorFilter, OfficerFilter } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { CropResultDetailModal } from './CropResultDetailModal';
import { cropResultColumns, DELETED_FILTER_LABEL, DELETED_FILTERS, NO_CROP_RESULT_ACCESS, OTHER_CROP } from './cropResultParts';

const FILTERS = ['cropId', 'locationId', 'officerId', 'distributorId', 'productId', 'deleted', 'from', 'to'] as const;

/**
 * Monitoring → Crop Results (Admin Panel §6.7): crop result photos farmers submit in the Farmer App (view only). Filters:
 * crop (incl. Other crop), area (locations:list), Officer (officers:list), Distributor (distributors:list), submitted
 * from / to, deleted by farmer (All / Hide deleted / Only deleted), search. Export with crop_results:export; Open with
 * crop_results:view; `?open=<cropResultId>` opens a submission (without crop_results:view: a "no access" toast).
 */
export function CropResultsPage() {
  const { can } = useCan();
  const canView = can('crop_results:view');
  const list = useListQuery<CropResult>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal): Promise<ListResult<CropResult>> =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : cropResultsApi.list(q, signal),
    defaultSort: { sortBy: 'submittedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const options = useAsync(() => cropResultsApi.options(), []);
  const [locationKey, setLocationKey] = useState(0);
  const { openId, setOpenId, close } = useOpenParam(canView, NO_CROP_RESULT_ACCESS);
  const canOpenFarmer = can('farmers:view');
  const columns = useMemo(
    () => cropResultColumns({ onOpen: canView ? setOpenId : undefined, canOpenFarmer }),
    [canView, setOpenId, canOpenFarmer],
  );
  const filtered = list.hasFilters([]);

  const cropOptions = [
    ...(options.data?.crops ?? []).map((c) => ({ value: c.id, label: c.name })),
    { value: OTHER_CROP, label: 'Other crop' },
    // Keep a chosen crop selectable while the options load (or when it is no longer offered).
    ...(f.cropId && f.cropId !== OTHER_CROP && !options.data?.crops.some((c) => c.id === f.cropId)
      ? [{ value: f.cropId, label: 'Chosen crop' }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Crop Results"
        description="Crop result photos farmers share in the Farmer App, with the SCT products they used. View only: submissions deleted by the farmer stay here, flagged."
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search farmer, Farmer ID, mobile or other crop"
        />
        <Select
          searchable
          className="w-44"
          aria-label="Crop"
          placeholder="All crops"
          options={cropOptions}
          value={f.cropId}
          onChange={(e) => setFilter({ cropId: e.target.value })}
        />
        <OfficerFilter value={f.officerId ?? ''} onChange={(officerId) => setFilter({ officerId })} enabled={can('officers:list')} />
        <DistributorFilter
          value={f.distributorId ?? ''}
          onChange={(distributorId) => setFilter({ distributorId })}
          enabled={can('distributors:list')}
        />
        <Select
          className="w-40"
          aria-label="Deleted by farmer"
          placeholder="All submissions"
          options={DELETED_FILTERS.map((d) => ({ value: d, label: DELETED_FILTER_LABEL[d] }))}
          value={f.deleted}
          onChange={(e) => setFilter({ deleted: e.target.value })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label="Submitted" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton
          active={filtered}
          onClick={() => {
            list.clearFilters([]);
            setLocationKey((k) => k + 1);
          }}
        />
        {can('crop_results:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Submitted"
              onExport={(format) => runExport(() => cropResultsApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}
      {f.productId && (
        <p className="mb-3 text-sm text-slate-600">
          Showing results that used one product.{' '}
          <button type="button" className="text-brand-700 underline" onClick={() => setFilter({ productId: '' })}>
            Show all
          </button>
        </p>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (r) => setOpenId(r.id) : undefined}
        rowClassName={(r) => (r.deletedByFarmerAt ? 'text-slate-500' : undefined)}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No crop results found' : 'No crop results yet'}
        emptyText={
          rangeBad
            ? `Submitted: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Crop results farmers submit in the Farmer App appear here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <CropResultDetailModal cropResultId={openId} onClose={close} />
    </>
  );
}
