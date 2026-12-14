import { useMemo } from 'react';
import { farmerEnquiriesApi, officerVisitsApi, type EnquiryStatus, type FarmerEnquiry } from '@/api/visits.api';
import { locationsApi } from '@/api/locations.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { EnquiryDetailModal } from './EnquiryDetailModal';
import { CountStrip, OfficerSelect } from './officerVisitParts';
import { OfficerCell } from './officerTaskParts';
import { ENQUIRY_STATUS_LABEL, ENQUIRY_STATUSES, EnquiryStatusBadge, NO_ENQUIRY_ACCESS } from './visitParts';

const FILTERS = ['officerId', 'status', 'districtId', 'talukaId', 'from', 'to'] as const;

/**
 * Farmer Enquiries (Admin Panel A11, /field/farmer-enquiries, officer_visits:list): people who are not registered
 * farmers, recorded by Officers in the app. Count chips (filter by status), filters (Officer, status, District, Taluka,
 * created date), Export CSV / Excel (officer_visits:export); `?open=<enquiryId>` opens the enquiry (officer_visits:view)
 * with its visits, assigned visits, Assign Visit (officer_visits:create) and Close Enquiry (officer_visits:edit).
 */
export function FarmerEnquiriesPage() {
  const { can } = useCan();
  const list = useListQuery<FarmerEnquiry>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : farmerEnquiriesApi.list(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const counts = useAsync(() => farmerEnquiriesApi.counts(), []);
  const options = useAsync(() => officerVisitsApi.options(), []);
  const officers = useAsync(() => officerVisitsApi.officers(), []);
  const canLocations = can('locations:list');
  const talukas = useAsync(
    () => (f.districtId ? locationsApi.options(f.districtId, 'TALUKA') : Promise.resolve([])),
    [f.districtId],
    canLocations && !!f.districtId,
  );
  const canView = can('officer_visits:view');
  const { openId, setOpenId, close } = useOpenParam(canView, NO_ENQUIRY_ACCESS);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const statuses = parseList<EnquiryStatus>(f.status, ENQUIRY_STATUSES);

  const changed = () => {
    reload();
    void counts.reload();
  };

  const columns = useMemo<Column<FarmerEnquiry>[]>(() => {
    const cols: Column<FarmerEnquiry>[] = [
      {
        key: 'person',
        header: 'Person',
        cell: (e) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{e.personName}</p>
            <p className="text-xs text-slate-500 tabular-nums">{e.mobile}</p>
          </div>
        ),
      },
      {
        key: 'area',
        header: 'Area',
        cell: (e) => (
          <div className="min-w-36 text-sm">
            <p className="text-slate-800">{e.village ?? '—'}</p>
            <p className="text-xs text-slate-500">
              {e.taluka.name}, {e.district.name}
            </p>
          </div>
        ),
      },
      { key: 'officer', header: 'Officer', cell: (e) => <OfficerCell officer={e.officer} /> },
      { key: 'status', header: 'Status', cell: (e) => <EnquiryStatusBadge status={e.status} /> },
      {
        key: 'createdAt',
        header: 'Created',
        sortKey: 'createdAt',
        cell: (e) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(e.createdAt)}</span>,
      },
      {
        key: 'lastVisitAt',
        header: 'Visits',
        sortKey: 'lastVisitAt',
        cell: (e) => (
          <div className="min-w-28 text-sm">
            <p className="tabular-nums">{e.visitCount}</p>
            {e.lastVisitAt && <p className="text-xs whitespace-nowrap text-slate-500">Last {formatDateTime(e.lastVisitAt)}</p>}
          </div>
        ),
      },
      {
        key: 'openAssigned',
        header: 'Open assigned visits',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (e) => e.openAssignedVisits,
      },
    ];
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (e) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open enquiry ${e.personName}`}
            onClick={() => setOpenId(e.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [canView, setOpenId]);

  const only = (s: EnquiryStatus) => statuses.length === 1 && statuses[0] === s;
  const toggle = (s: EnquiryStatus) => () => setFilter({ status: only(s) ? '' : s });
  const districts = options.data?.districts ?? [];

  return (
    <>
      <PageHeader
        title="Farmer Enquiries"
        description="People interested in SCT who are not registered farmers yet, recorded by Officers in the app."
        actions={
          can('officer_visits:export') && (
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Created"
              onExport={(format) => runExport(() => farmerEnquiriesApi.export(exportQuery(params), format))}
            />
          )
        }
      />

      <CountStrip
        label="Enquiry counts"
        failed={!!counts.error}
        items={[
          { key: 'open', label: 'Open', value: counts.data?.open, pressed: only('OPEN'), onClick: toggle('OPEN') },
          { key: 'visited', label: 'Visited', value: counts.data?.visited, pressed: only('VISITED'), onClick: toggle('VISITED') },
          { key: 'closed', label: 'Closed', value: counts.data?.closed, pressed: only('CLOSED'), onClick: toggle('CLOSED') },
        ]}
      />

      <div className="mb-3">
        <MultiToggle
          label="Status"
          values={ENQUIRY_STATUSES}
          labels={ENQUIRY_STATUS_LABEL}
          selected={statuses}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, mobile or village"
        />
        <OfficerSelect officers={officers.data} value={f.officerId} onChange={(officerId) => setFilter({ officerId })} />
        <Select
          searchable
          className="w-48"
          aria-label="District"
          placeholder="All districts"
          options={[
            ...districts.map((d) => ({ value: d.id, label: d.name })),
            ...(f.districtId && !districts.some((d) => d.id === f.districtId) ? [{ value: f.districtId, label: 'Chosen district' }] : []),
          ]}
          value={f.districtId}
          // A taluka belongs to one district: changing the district clears it.
          onChange={(e) => setFilter({ districtId: e.target.value, talukaId: '' })}
        />
        {canLocations && f.districtId && (
          <Select
            searchable
            className="w-44"
            aria-label="Taluka"
            placeholder={talukas.loading ? 'Loading talukas…' : 'All talukas'}
            options={[
              ...(talukas.data ?? []).map((t) => ({ value: t.id, label: t.name })),
              ...(f.talukaId && !talukas.data?.some((t) => t.id === f.talukaId) ? [{ value: f.talukaId, label: 'Chosen taluka' }] : []),
            ]}
            value={f.talukaId}
            onChange={(e) => setFilter({ talukaId: e.target.value })}
          />
        )}
        <DateRange label="Created" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(e) => e.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (e) => setOpenId(e.id) : undefined}
        rowClassName={(e) => (e.status === 'CLOSED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No enquiries found' : 'No farmer enquiries yet'}
        emptyText={
          rangeBad
            ? `Created: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Enquiries appear here when Officers record them in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <EnquiryDetailModal enquiryId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
