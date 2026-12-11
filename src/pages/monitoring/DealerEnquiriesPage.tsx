import { useMemo, useState } from 'react';
import {
  DEALER_ENQUIRY_STATUS_LABEL,
  DEALER_ENQUIRY_STATUSES,
  dealerEnquiriesApi,
  NEAREST_DISTRIBUTOR_LABEL,
  type DealerEnquiry,
} from '@/api/monitoring.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListResult } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { DealerEnquiryDetailModal } from './DealerEnquiryDetailModal';
import { ANSWER_SHORT_LABEL, dealerColumns, NEAREST_OPTIONS, NO_DEALER_ENQUIRY_ACCESS, YES_NO_KEYS } from './dealerParts';

const FILTERS = [
  'status',
  'existingSctUser',
  'farmerLicense',
  'krushisevaLicense',
  'nearestDistributor',
  'locationId',
  'from',
  'to',
] as const;

const YES_NO_OPTIONS = [
  { value: 'YES', label: 'Yes' },
  { value: 'NO', label: 'No' },
];

/**
 * Monitoring → Dealer Enquiries (Admin Panel §6.8): "Become an SCT Dealer" enquiries from the Farmer App. Count chips
 * per status (quick filters), filters status (several; default all), the four answers, area (locations:list),
 * submitted from / to, search. Export with dealer_enquiries:export; Open with dealer_enquiries:view (Update Status
 * inside needs dealer_enquiries:edit); `?open=<enquiryId>` opens an enquiry (the notification bell's link).
 */
export function DealerEnquiriesPage() {
  const { can } = useCan();
  const canView = can('dealer_enquiries:view');
  const list = useListQuery<DealerEnquiry>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 422).
    fetcher: (q, signal): Promise<ListResult<DealerEnquiry>> =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : dealerEnquiriesApi.list(q, signal),
    defaultSort: { sortBy: 'submittedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);
  const counts = useAsync(() => dealerEnquiriesApi.counts(), []);
  const [locationKey, setLocationKey] = useState(0);
  const { openId, setOpenId, close } = useOpenParam(canView, NO_DEALER_ENQUIRY_ACCESS);
  const columns = useMemo(() => dealerColumns({ onOpen: canView ? setOpenId : undefined }), [canView, setOpenId]);
  const filtered = list.hasFilters([]);
  const c = counts.data;

  const changed = () => {
    reload();
    void counts.reload();
  };

  return (
    <>
      <PageHeader
        title="Dealer Enquiries"
        description="Farmers who asked to become an SCT dealer in the Farmer App. Contact them, then move the enquiry to Approved or Rejected."
      />
      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Enquiry counts">
        <button
          type="button"
          aria-pressed={!f.status}
          onClick={() => setFilter({ status: '' })}
          className={cn(
            'rounded-xl border px-4 py-2 text-left',
            !f.status ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
          )}
        >
          <span className="block text-xs text-slate-500">All</span>
          <span className="block text-lg font-semibold text-slate-900 tabular-nums">{c ? c.total : counts.error ? '–' : '…'}</span>
        </button>
        {DEALER_ENQUIRY_STATUSES.map((s) => {
          const on = f.status === s;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter({ status: on ? '' : s })}
              className={cn(
                'rounded-xl border px-4 py-2 text-left',
                on ? 'border-accent-400 bg-accent-50' : 'border-slate-200 bg-white hover:bg-slate-50',
              )}
            >
              <span className="block text-xs text-slate-500">{DEALER_ENQUIRY_STATUS_LABEL[s]}</span>
              <span className="block text-lg font-semibold text-slate-900 tabular-nums">{c ? c[s] : counts.error ? '–' : '…'}</span>
            </button>
          );
        })}
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Status"
          allLabel="All statuses"
          values={DEALER_ENQUIRY_STATUSES}
          labels={DEALER_ENQUIRY_STATUS_LABEL}
          selected={parseList(f.status, DEALER_ENQUIRY_STATUSES)}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search enquiry ID, applicant or mobile"
        />
        {YES_NO_KEYS.map((k) => (
          <Select
            key={k}
            className="w-44"
            aria-label={ANSWER_SHORT_LABEL[k]}
            placeholder={`${ANSWER_SHORT_LABEL[k]}: any`}
            options={YES_NO_OPTIONS.map((o) => ({ value: o.value, label: `${ANSWER_SHORT_LABEL[k]}: ${o.label}` }))}
            value={f[k]}
            onChange={(e) => setFilter({ [k]: e.target.value })}
          />
        ))}
        <Select
          className="w-48"
          aria-label={ANSWER_SHORT_LABEL.nearestDistributor}
          placeholder="Any distance"
          options={NEAREST_OPTIONS.map((n) => ({ value: n, label: NEAREST_DISTRIBUTOR_LABEL[n] }))}
          value={f.nearestDistributor}
          onChange={(e) => setFilter({ nearestDistributor: e.target.value })}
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
        {can('dealer_enquiries:export') && (
          <div className="ml-auto">
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Submitted"
              onExport={(format) => runExport(() => dealerEnquiriesApi.export(exportQuery(params), format))}
            />
          </div>
        )}
      </div>
      {can('locations:list') && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}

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
        rowClassName={(e) => (e.status === 'APPROVED' || e.status === 'REJECTED' ? 'text-slate-500' : undefined)}
        emptyTitle={rangeBad ? 'Check the dates' : filtered ? 'No enquiries found' : 'No dealer enquiries yet'}
        emptyText={
          rangeBad
            ? `Submitted: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : filtered
              ? 'Try a different search or filter.'
              : 'Enquiries farmers send with "Become an SCT Dealer" in the Farmer App appear here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <DealerEnquiryDetailModal enquiryId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
