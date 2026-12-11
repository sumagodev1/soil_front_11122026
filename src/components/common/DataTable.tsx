import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Alert } from './Alert';
import { Button } from './Button';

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
  /** Rendered under the table, typically <Pagination>. */
  footer?: ReactNode;
}

/**
 * Generic server-side table. It renders what it is given and reports sort clicks; paging,
 * searching and filtering happen in the API. The first load shows skeleton rows; later loads
 * dim the current rows so the page does not jump.
 */
export function DataTable<T>({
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
  footer,
}: Props<T>) {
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
              {columns.map((c) => {
                const active = !!c.sortKey && sort?.sortBy === c.sortKey;
                return (
                  <th
                    key={c.key}
                    scope="col"
                    aria-sort={active ? (sort!.sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}
                    className={cn(
                      'px-4 py-3 text-left text-xs font-semibold tracking-wide whitespace-nowrap text-slate-500 uppercase',
                      c.headerClassName,
                    )}
                  >
                    {c.sortKey && onSortChange ? (
                      <button
                        type="button"
                        onClick={() => toggleSort(c.sortKey!)}
                        className="inline-flex items-center gap-1 uppercase hover:text-slate-800"
                      >
                        {c.header}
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
                      c.header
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
                    {columns.map((c) => (
                      <td key={c.key} className="px-4 py-3.5">
                        <div className="h-4 animate-pulse rounded bg-slate-100" />
                      </td>
                    ))}
                  </tr>
                ))
              : rows.map((row) => (
                  <tr
                    key={rowKey(row)}
                    className={cn(
                      'transition-opacity hover:bg-slate-50/70',
                      loading && 'opacity-50',
                      onRowClick && 'cursor-pointer',
                      rowClassName?.(row),
                    )}
                    onClick={
                      onRowClick &&
                      ((e) => {
                        // Buttons, links and row menus (rendered in a portal) handle their own clicks.
                        if ((e.target as HTMLElement).closest('button, a, input, select, textarea, label, [role="menu"]')) return;
                        onRowClick(row);
                      })
                    }
                  >
                    {columns.map((c) => (
                      <td key={c.key} className={cn('px-4 py-3 align-middle', c.className)}>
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
    </div>
  );
}
