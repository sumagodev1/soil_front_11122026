import { useMemo } from 'react';
import type { ReportCell, ReportColumn, ReportResult } from '@/api/reports.api';
import type { PaginationMeta } from '@/api/types';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { cn } from '@/lib/cn';
import {
  formatCell,
  formatIstDateTime,
  formatPeriod,
  formatSummaryValue,
  isNumericColumn,
  NO_RECORDS_MESSAGE,
  REPORT_PAGE_SIZES,
} from './reportParts';

type Row = { k: string; r: Record<string, ReportCell> };

/**
 * A viewed report page: heading (title, period, generated at; the applied filters in print), summary cards over all
 * filtered rows, the rows of this page in the result's own columns (formatted by kind), and paging (20 / 50 / 100).
 */
export function ReportResultTable({
  result,
  fallbackColumns,
  meta,
  loading,
  error,
  onRetry,
  filterLines,
  onPageChange,
  onLimitChange,
}: {
  result: ReportResult | null;
  /** Columns shown (as skeleton) until the first page arrives: the type's default layout. */
  fallbackColumns: ReportColumn[];
  meta: PaginationMeta | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  /** "Label: value" lines of the applied filters (printed under the title). */
  filterLines: string[];
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
}) {
  const columns = useMemo<Column<Row>[]>(
    () =>
      (result?.columns ?? fallbackColumns).map((c) => ({
        key: c.key,
        header: c.label,
        cell: (row: Row) => formatCell(c, row.r[c.key] ?? null),
        className: cn(isNumericColumn(c) && 'text-right tabular-nums', c.kind !== 'text' && 'whitespace-nowrap'),
        headerClassName: isNumericColumn(c) ? 'text-right' : undefined,
      })),
    [result, fallbackColumns],
  );
  const rows = useMemo<Row[]>(
    () => (result?.rows ?? []).map((r, i) => ({ k: `${meta?.page ?? 1}-${i}-${String(r.id ?? '')}`, r })),
    [result, meta?.page],
  );
  const period = result ? formatPeriod(result.period) : null;

  return (
    <section aria-label="Report result" className="space-y-4">
      {result && (
        <div>
          <h2 className="text-lg font-semibold text-slate-900">{result.title}</h2>
          <p className="text-sm text-slate-500">
            {period ? `Period: ${period}` : 'Current position'} · Generated {formatIstDateTime(result.generatedAt)}
          </p>
          {filterLines.length > 0 && (
            <p className="hidden text-sm text-slate-600 print:block" data-testid="print-filters">
              Filters: {filterLines.join(' · ')}
            </p>
          )}
        </div>
      )}
      {result && result.summary.length > 0 && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Summary">
          {result.summary.map((s) => (
            <div key={s.key} className="rounded-xl bg-white px-4 py-3 ring-1 ring-slate-200">
              <dt className="text-xs text-slate-500">{s.label}</dt>
              <dd className="text-lg font-semibold text-slate-900 tabular-nums">{formatSummaryValue(s)}</dd>
            </div>
          ))}
        </dl>
      )}
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.k}
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyTitle={NO_RECORDS_MESSAGE}
        footer={
          meta && meta.total > 0 ? (
            <div className="flex flex-wrap items-center justify-between print:hidden">
              <div className="min-w-0 flex-1">
                <Pagination meta={meta} onPageChange={onPageChange} />
              </div>
              <label className="flex items-center gap-2 px-4 py-3 text-sm text-slate-600">
                Rows per page
                <select
                  value={meta.limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="rounded-md border border-slate-300 bg-white py-1 pr-7 pl-2 text-sm"
                >
                  {REPORT_PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          ) : undefined
        }
      />
    </section>
  );
}
