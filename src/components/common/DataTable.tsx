import { isValidElement, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal, useInModal } from './Modal';
import { Pagination } from './Pagination';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Field sent as ?sortBy= when the header is clicked. Omit for an unsortable column. */
  sortKey?: string;
  className?: string;
  headerClassName?: string;
}

export interface SortState {
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  sort?: SortState;
  onSortChange?: (sort: SortState) => void;
  emptyTitle?: string;
  emptyText?: ReactNode;
  rowClassName?: (row: T) => string | undefined;
  /** Click on a row (outside its buttons, links and menus), e.g. to open its details. */
  onRowClick?: (row: T) => void;
  /**
   * When the onRowClick prop is not given at all, a row click opens a Details popup listing the row's columns. Off by default for a
   * table that is itself inside a popup; pass false to turn it off, true to force it.
   */
  rowDetails?: boolean;
  /** Title of the Details popup (default "Details"). */
  detailsTitle?: (row: T) => string;
  /** Rendered under the table, typically <Pagination>. */
  footer?: ReactNode;
  /** Show the "Sr. No." column (default true). */
  serial?: boolean;
  /** Serial number of the first row. Default: from the <Pagination> footer ((page − 1) × limit + 1), else 1. */
  serialStart?: number;
}

/** Hidden headers of button columns ("Actions", "Restore" …) are shown as "Action"; other hidden headers as their text. */
const ACTION_HEADERS = new Set(['Actions', 'Action', 'Restore', 'Remove', 'Add', 'Details', 'Open']);
function shownHeader(header: ReactNode): ReactNode {
  if (!isValidElement<{ className?: string; children?: ReactNode }>(header) || header.type !== 'span') return header;
  if (!/\bsr-only\b/.test(header.props.className ?? '')) return header;
  const text = typeof header.props.children === 'string' ? header.props.children : '';
  return ACTION_HEADERS.has(text) ? 'Action' : text || header;
}

/** A button column shown as "Action": its header and icons are centred, whatever alignment / width the page gave it. */
const isActionColumn = (c: { header: ReactNode }) => shownHeader(c.header) === 'Action';
const actionCellClass = (className?: string) =>
  cn((className ?? '').replace(/\b(text-(left|right|center)|w-\d+|w-\[[^\]]*\])\b/g, '').trim(), 'w-px text-center whitespace-nowrap');

/** Columns that hold row buttons, links or checkboxes, not data: left out of the Details popup. */
const NOT_DATA = new Set(['actions', 'open', 'restore', 'select', 'pick', 'removeNow', 'download', 'view']);

/**
 * Generic server-side table. It renders what it is given and reports sort clicks; paging,
 * searching and filtering happen in the API. The first load shows skeleton rows; later loads
 * dim the current rows so the page does not jump.
 */
export function DataTable<T>(props: Props<T>) {
  const {
    columns,
    rows,
    rowKey,
    loading,
    error,
    onRetry,
    sort,
    onSortChange,
    emptyTitle = 'Nothing here yet',
    emptyText,
    rowClassName,
    onRowClick,
    rowDetails,
    detailsTitle,
    footer,
    serial = true,
  } = props;
  const pager =
    isValidElement<{ meta?: { page: number; limit: number } }>(footer) && footer.type === Pagination ? footer.props.meta : undefined;
  const firstSerial = props.serialStart ?? (pager ? (Math.max(1, pager.page) - 1) * pager.limit + 1 : 1);
  const inModal = useInModal();
  const [detail, setDetail] = useState<{ row: T } | null>(null);
  // A page that passes onRowClick (even undefined, e.g. without the view permission) decides row clicks itself.
  const ownsRowClick = 'onRowClick' in props;
  const rowClick = ownsRowClick ? onRowClick : (rowDetails ?? !inModal) ? (row: T) => setDetail({ row }) : undefined;
  const detailColumns = columns.filter(
    (c) => !NOT_DATA.has(c.key) && (typeof c.header === 'string' || typeof c.header === 'number') && String(c.header).trim() !== '',
  );
  const toggleSort = (key: string) => {
    if (!onSortChange) return;
    const order = sort?.sortBy === key && sort.sortOrder === 'asc' ? 'desc' : 'asc';
    onSortChange({ sortBy: key, sortOrder: order });
  };

  return (
    <div className="overflow-hidden rounded-xl bg-white ring-1 ring-slate-200">
      {error && (
        <div className="p-4">
          <Alert tone="error">
            {error}
            {onRetry && (
              <Button variant="ghost" className="ml-2 px-2 py-0.5" onClick={onRetry}>
                Retry
              </Button>
            )}
          </Alert>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 text-sm" aria-busy={loading || undefined}>
          <thead className="bg-slate-50">
            <tr>
              {serial && (
                <th
                  scope="col"
                  className="w-14 px-4 py-3 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase"
                >
                  Sr. No.
                </th>
              )}
              {columns.map((c) => {
                const active = !!c.sortKey && sort?.sortBy === c.sortKey;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(
                      'px-4 py-3 text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase',
                      isActionColumn(c) ? 'text-center' : 'text-left',
                      c.headerClassName,
                    )}
                  >
                    {c.sortKey && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sortKey!)}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        {shownHeader(c.header)}
                        {active ? (
                          sort!.sortOrder === 'asc' ? (
                            <ArrowUp className="size-3.5" />
                          ) : (
                            <ArrowDown className="size-3.5" />
                          )
                        ) : (
                          <ArrowUpDown className="size-3.5 opacity-40" />
                        )}
                      </button>
                    ) : (
                      shownHeader(c.header)
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && rows.length === 0
              ? Array.from({ length: 5 }, (_, i) => (
                  <tr key={`sk-${i}`}>
                    {serial && (
                      <td className="px-4 py-3.5">
                        <div className="h-4 animate-pulse rounded bg-slate-100" />
                      </td>
                    )}
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3.5">
                        <div className="h-4 animate-pulse rounded bg-slate-100" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row, index) => (
                  <tr
                    key={rowKey(row)}
                    className={cn(
                      'transition-opacity hover:bg-slate-50/70',
                      loading && 'opacity-50',
                      rowClick && 'cursor-pointer',
                      rowClassName?.(row),
                    )}
                    onClick={
                      rowClick &&
                      ((e) => {
                        // Buttons, links and row menus (rendered in a portal) handle their own clicks.
                        if (
                          (e.target as HTMLElement).closest('button, a, input, select, textarea, label, [role="menu"], [role="combobox"]')
                        )
                          return;
                        // Selecting text in a row is not a click on it.
                        if (window.getSelection?.()?.toString()) return;
                        rowClick(row);
                      })
                    }
                  >
                    {serial && (
                      <td className="px-4 py-3 align-middle whitespace-nowrap text-slate-500 tabular-nums">{firstSerial + index}</td>
                    )}
                    {columns.map((c) => (
                      <td
                        key={c.key}
                        className={cn('px-4 py-3 align-middle', isActionColumn(c) ? actionCellClass(c.className) : c.className)}
                      >
                        {c.cell(row)}
                      </td>
                    ))}
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
      {!loading && !error && rows.length === 0 && (
        <div className="flex flex-col items-center px-4 py-12 text-center">
          <Inbox className="size-10 text-slate-300" aria-hidden />
          <p className="mt-3 font-medium">{emptyTitle}</p>
          {emptyText && <p className="mt-1 text-sm text-slate-500">{emptyText}</p>}
        </div>
      )}
      {footer}
      <Modal
        open={!!detail}
        onClose={() => setDetail(null)}
        title={detail ? (detailsTitle?.(detail.row) ?? 'Details') : 'Details'}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setDetail(null)}>
            Close
          </Button>
        }
      >
        {detail && (
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {detailColumns.map((c) => (
              <div key={c.key} className="min-w-0">
                <dt className="text-xs font-semibold tracking-wide text-slate-500 uppercase">{c.header}</dt>
                <dd className="mt-1 text-sm break-words text-slate-900">{c.cell(detail.row)}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>
    </div>
  );
}
