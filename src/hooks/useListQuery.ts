import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { toApiError } from '@/api/errors';
import type { PaginationMeta } from '@/api/types';

export interface ListParams {
  page: number;
  limit: number;
  search: string;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
  /** Extra filters (status, roleId, deleted…). Empty string = not set. */
  filters: Record<string, string>;
}

export interface ListResult<T> {
  data: T[];
  meta?: PaginationMeta;
}

interface Options<T> {
  fetcher: (query: Record<string, string | number>, signal: AbortSignal) => Promise<ListResult<T>>;
  defaultSort: { sortBy: string; sortOrder: 'asc' | 'desc' };
  defaultLimit?: number;
  filterKeys?: readonly string[];
  /** Keep state in the address bar (default). Turn off for lists inside dialogs or tabs. */
  syncUrl?: boolean;
}

/**
 * State + loading for a server-side paginated list.
 *
 * Paging, search, sort and filters live in the URL (?page=2&search=jo&status=active), so a list
 * can be bookmarked or shared and the browser Back button restores it. Every change cancels the
 * previous request, so a slow old response can never overwrite a newer one.
 */
export function useListQuery<T>({ fetcher, defaultSort, defaultLimit = 10, filterKeys = [], syncUrl = true }: Options<T>) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [localParams, setLocalParams] = useState<URLSearchParams>(() => new URLSearchParams());
  const source = syncUrl ? searchParams : localParams;

  const params: ListParams = useMemo(() => {
    const num = (k: string, d: number) => {
      const n = Number(source.get(k));
      return Number.isInteger(n) && n > 0 ? n : d;
    };
    const order = source.get('sortOrder');
    return {
      page: num('page', 1),
      limit: Math.min(num('limit', defaultLimit), 100),
      search: source.get('search') ?? '',
      sortBy: source.get('sortBy') ?? defaultSort.sortBy,
      sortOrder: order === 'asc' || order === 'desc' ? order : defaultSort.sortOrder,
      filters: Object.fromEntries(filterKeys.map((k) => [k, source.get(k) ?? ''])),
    };
    // filterKeys is a static list per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, defaultLimit, defaultSort.sortBy, defaultSort.sortOrder]);

  /** Merge a change into the params. Anything other than a page change goes back to page 1. */
  const setParams = useCallback(
    (patch: Partial<Omit<ListParams, 'filters'>> & { filters?: Record<string, string> }) => {
      const apply = (prev: URLSearchParams) => {
        const next = new URLSearchParams(prev);
        const set = (k: string, v: string | number | undefined, dflt?: string | number) => {
          if (v === undefined) return;
          if (v === '' || v === dflt) next.delete(k);
          else next.set(k, String(v));
        };
        set('limit', patch.limit, defaultLimit);
        set('search', patch.search);
        set('sortBy', patch.sortBy, defaultSort.sortBy);
        set('sortOrder', patch.sortOrder, defaultSort.sortOrder);
        for (const [k, v] of Object.entries(patch.filters ?? {})) set(k, v);
        if (patch.page !== undefined) set('page', patch.page, 1);
        else next.delete('page');
        return next;
      };
      if (syncUrl) setSearchParams(apply, { replace: false });
      else setLocalParams(apply);
    },
    [setSearchParams, syncUrl, defaultLimit, defaultSort.sortBy, defaultSort.sortOrder],
  );

  const [rows, setRows] = useState<T[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | undefined>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const queryKey = JSON.stringify(params);
  useEffect(() => {
    const ctrl = new AbortController();
    const p: ListParams = JSON.parse(queryKey);
    const query: Record<string, string | number> = { page: p.page, limit: p.limit, sortBy: p.sortBy, sortOrder: p.sortOrder };
    if (p.search) query.search = p.search;
    for (const [k, v] of Object.entries(p.filters)) if (v) query[k] = v;

    setLoading(true);
    setError(null);
    fetcherRef
      .current(query, ctrl.signal)
      .then((res) => {
        // Deleting the last row of the last page: step back a page instead of showing nothing.
        if (res.data.length === 0 && res.meta && p.page > 1 && p.page > res.meta.totalPages) {
          setParams({ page: res.meta.totalPages });
          return;
        }
        setRows(res.data);
        setMeta(res.meta);
        setLoading(false);
      })
      .catch((err) => {
        const e = toApiError(err);
        if (e.code === 'CANCELED') return;
        setError(e.message);
        setRows([]);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [queryKey, version, setParams]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  /** Replace one row in place (e.g. after a status toggle) without reloading the page. */
  const updateRow = useCallback((match: (row: T) => boolean, next: T) => {
    setRows((rs) => rs.map((r) => (match(r) ? next : r)));
  }, []);

  /**
   * Clear the search and every filter except those in `keep` (e.g. the deleted/live switch).
   * Sort and page size stay as they are.
   */
  const clearFilters = useCallback(
    (keep: readonly string[] = ['deleted']) =>
      setParams({ search: '', filters: Object.fromEntries(filterKeys.filter((k) => !keep.includes(k)).map((k) => [k, ''])) }),
    // filterKeys is a static list per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setParams],
  );
  /** Whether the search or a filter (other than `keep`) is set. */
  const hasFilters = (keep: readonly string[] = ['deleted']) =>
    !!params.search || Object.entries(params.filters).some(([k, v]) => v && !keep.includes(k));

  return { rows, meta, loading, error, params, setParams, reload, updateRow, clearFilters, hasFilters };
}
