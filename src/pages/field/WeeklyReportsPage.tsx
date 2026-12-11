import { useMemo } from 'react';
import { weeklyReportsApi, type WeeklyReport, type WeeklyReportStatus } from '@/api/officerOps.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { BAD_RANGE_MESSAGE, badRange, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import { exportQuery, useOpenParam } from '@/pages/support/ticketParts';
import { CountStrip, OfficerSelect } from './officerVisitParts';
import { OfficerCell } from './officerTaskParts';
import { NO_WEEKLY_REPORT_ACCESS, WEEKLY_REPORT_STATUS_LABEL, WEEKLY_REPORT_STATUSES, WeeklyReportStatusBadge } from './visitParts';
import { WeeklyReportDetailModal } from './WeeklyReportDetailModal';

const FILTERS = ['officerId', 'status', 'distributorId', 'from', 'to'] as const;

/**
 * Weekly Distributor Reports (Admin Panel A14, /field/weekly-reports, weekly_reports:list): reports Officers upload in
 * the app (1–5 documents) about their Distributors. Count chips (filter by status), filters (Officer, status, covered
 * Distributor with distributors:list, submitted date), Export CSV / Excel of the register (weekly_reports:export);
 * `?open=<reportId>` opens a report (weekly_reports:view) with Mark Reviewed / Request Clarification (weekly_reports:approve).
 */
export function WeeklyReportsPage() {
  const { can } = useCan();
  const list = useListQuery<WeeklyReport>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : weeklyReportsApi.list(q, signal),
    defaultSort: { sortBy: 'submittedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const counts = useAsync(() => weeklyReportsApi.counts(), []);
  const officers = useAsync(() => weeklyReportsApi.officers(), []);
  const canView = can('weekly_reports:view');
  const { openId, setOpenId, close } = useOpenParam(canView, NO_WEEKLY_REPORT_ACCESS);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });
  const statuses = parseList<WeeklyReportStatus>(f.status, WEEKLY_REPORT_STATUSES);

  const changed = () => {
    reload();
    void counts.reload();
  };

  const columns = useMemo<Column<WeeklyReport>[]>(() => {
    const cols: Column<WeeklyReport>[] = [
      { key: 'officer', header: 'Officer', cell: (r) => <OfficerCell officer={r.officer} /> },
      {
        key: 'submittedAt',
        header: 'Submitted',
        sortKey: 'submittedAt',
        cell: (r) => <span className="whitespace-nowrap text-sm text-slate-600">{formatDateTime(r.submittedAt)}</span>,
      },
      {
        key: 'files',
        header: 'Files',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (r) => r.fileCount,
      },
      {
        key: 'distributors',
        header: 'Distributors covered',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (r) => r.coveredDistributorCount,
      },
      { key: 'status', header: 'Status', cell: (r) => <WeeklyReportStatusBadge status={r.status} /> },
      {
        key: 'review',
        header: 'Reviewed / clarification',
        cell: (r) => (
          <div className="min-w-32 text-xs text-slate-500">
            {r.reviewedAt && <p className="whitespace-nowrap">Reviewed {formatDateTime(r.reviewedAt)}</p>}
            {r.clarificationAt && <p className="whitespace-nowrap">Clarification {formatDateTime(r.clarificationAt)}</p>}
            {!r.reviewedAt && !r.clarificationAt && <span className="text-slate-400">—</span>}
          </div>
        ),
      },
    ];
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (r) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open report of ${r.officer.name} submitted ${formatDateTime(r.submittedAt)}`}
            onClick={() => setOpenId(r.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [canView, setOpenId]);

  const only = (s: WeeklyReportStatus) => statuses.length === 1 && statuses[0] === s;
  const toggle = (s: WeeklyReportStatus) => () => setFilter({ status: only(s) ? '' : s });

  return (
    <>
      <PageHeader
        title="Weekly Distributor Reports"
        description="Reports Officers upload in the app about the Distributors mapped to them."
        actions={
          can('weekly_reports:export') && (
            <ExportMenu
              rangeBad={rangeBad}
              rangeLabel="Submitted"
              onExport={(format) => runExport(() => weeklyReportsApi.export(exportQuery(params), format))}
            />
          )
        }
      />

      <CountStrip
        label="Report counts"
        failed={!!counts.error}
        items={[
          { key: 'submitted', label: 'Submitted', value: counts.data?.submitted, pressed: only('SUBMITTED'), onClick: toggle('SUBMITTED') },
          {
            key: 'clarification',
            label: 'Clarification required',
            value: counts.data?.clarificationRequired,
            pressed: only('CLARIFICATION_REQUIRED'),
            onClick: toggle('CLARIFICATION_REQUIRED'),
          },
          { key: 'reviewed', label: 'Reviewed', value: counts.data?.reviewed, pressed: only('REVIEWED'), onClick: toggle('REVIEWED') },
        ]}
      />

      <div className="mb-3">
        <MultiToggle
          label="Status"
          values={WEEKLY_REPORT_STATUSES}
          labels={WEEKLY_REPORT_STATUS_LABEL}
          selected={statuses}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search officer name or code"
        />
        <OfficerSelect officers={officers.data} value={f.officerId} onChange={(officerId) => setFilter({ officerId })} />
        {can('distributors:list') && (
          <DistributorPicker className="w-64" value={f.distributorId ?? ''} onChange={(distributorId) => setFilter({ distributorId })} />
        )}
        <DateRange label="Submitted" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>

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
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No reports found' : 'No weekly reports yet'}
        emptyText={
          rangeBad
            ? `Submitted: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Reports appear here when Officers submit them in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <WeeklyReportDetailModal reportId={openId} onClose={close} onChanged={changed} />
    </>
  );
}
