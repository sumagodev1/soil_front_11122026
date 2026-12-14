import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Download, RefreshCw } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { REPORT_EXPORT_STATUS_LABEL, reportsApi, type ReportApp, type ReportExport } from '@/api/reports.api';
import type { PaginationMeta } from '@/api/types';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { toast } from '@/components/feedback/toast';
import { cn } from '@/lib/cn';
import { DOWNLOAD_STARTED, EXPORT_GONE_MESSAGE, EXPORT_STATUS_TONE, FORMAT_LABEL, formatIstDateTime, formatNumber } from './reportParts';

/** Downloads per page. */
const LIMIT = 10;
/** While an export is waiting / being prepared the list is refreshed this often. */
export const EXPORTS_POLL_MS = 10_000;
const pending = (e: ReportExport) => e.status === 'QUEUED' || e.status === 'PROCESSING';

/**
 * "My downloads" of one report family (the caller's OWN exports, newest first; shown only with reports_<app>:export).
 * Ready files are downloaded through a short-lived signed link. The list refreshes every 10 s while one of them is
 * waiting or being prepared, and whenever `refreshKey` changes (a new export was requested). `?export=<id>` (the
 * bell's REPORT_EXPORT link) highlights that download and scrolls to it; one that is not on the page is fetched by id
 * (gone → "This download is no longer available.").
 */
export function ExportsPanel({ app, refreshKey }: { app: ReportApp; refreshKey: number }) {
  const [params, setParams] = useSearchParams();
  const exportId = params.get('export');
  const [page, setPage] = useState(1);
  // A new export is the newest: back to page 1, where it is on top.
  const [seenKey, setSeenKey] = useState(refreshKey);
  if (seenKey !== refreshKey) {
    setSeenKey(refreshKey);
    setPage(1);
  }
  const [rows, setRows] = useState<ReportExport[] | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  /** The bell's export when it is not on the loaded page. */
  const [pinned, setPinned] = useState<ReportExport | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const container = useRef<HTMLDivElement>(null);
  /** The ids already looked up / scrolled to (StrictMode runs effects twice). */
  const lookedUp = useRef<string | null>(null);
  const scrolled = useRef<string | null>(null);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    reportsApi
      .exports({ app, page, limit: LIMIT }, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setRows(r.data);
        setMeta(r.meta ?? { page, limit: LIMIT, total: r.data.length, totalPages: 1 });
      })
      .catch((err) => {
        if (!ctrl.signal.aborted) setError(toApiError(err).message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [app, page, refreshKey, tick]);

  const dropExportParam = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('export');
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  // ?export=<id> not on the loaded page → fetch it by id (once per id; again on a poll while it is being prepared).
  useEffect(() => {
    if (!exportId) {
      lookedUp.current = null;
      setPinned(null);
      return;
    }
    if (!rows || rows.some((e) => e.id === exportId)) {
      if (rows) setPinned(null);
      return;
    }
    if (lookedUp.current === exportId && !(pinned && pinned.id === exportId && pending(pinned))) return;
    lookedUp.current = exportId;
    let live = true;
    reportsApi
      .getExport(exportId)
      .then((e) => live && setPinned(e))
      .catch((err) => {
        if (!live) return;
        const e = toApiError(err);
        toast.error(e.status === 404 ? EXPORT_GONE_MESSAGE : e.message);
        setPinned(null);
        dropExportParam();
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `pinned` is read only to decide whether to re-fetch.
  }, [exportId, rows, dropExportParam]);

  const shown = useMemo(() => {
    const list = rows ?? [];
    return pinned && !list.some((e) => e.id === pinned.id) ? [pinned, ...list] : list;
  }, [rows, pinned]);

  // Poll while something is waiting or being prepared.
  const anyPending = shown.some(pending);
  useEffect(() => {
    if (!anyPending) return;
    const timer = setTimeout(reload, EXPORTS_POLL_MS);
    return () => clearTimeout(timer);
  }, [anyPending, shown, reload]);

  // Scroll the bell's export into view once it is shown.
  useEffect(() => {
    if (!exportId || scrolled.current === exportId) return;
    const el = [...(container.current?.querySelectorAll<HTMLElement>('[data-export-id]') ?? [])].find(
      (n) => n.dataset.exportId === exportId,
    );
    if (!el) return;
    scrolled.current = exportId;
    el.closest('tr')?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [exportId, shown]);

  const download = useCallback(
    async (e: ReportExport) => {
      setBusy(e.id);
      try {
        await reportsApi.download(e.id);
        toast.success(DOWNLOAD_STARTED);
      } catch (err) {
        const ae = toApiError(err);
        toast.error(ae.message);
        // Not ready / expired / gone meanwhile: show the current state.
        if (ae.status === 409 || ae.status === 404) reload();
      } finally {
        setBusy(null);
      }
    },
    [reload],
  );

  const columns = useMemo<Column<ReportExport>[]>(
    () => [
      {
        key: 'title',
        header: 'Report',
        cell: (e) => (
          <div className="min-w-40" data-export-id={e.id} aria-current={e.id === exportId || undefined}>
            <p className="font-medium text-slate-900">{e.title}</p>
            {e.fileName && <p className="font-mono text-xs text-slate-500">{e.fileName}</p>}
          </div>
        ),
      },
      { key: 'format', header: 'Format', cell: (e) => FORMAT_LABEL[e.format] ?? e.format },
      { key: 'requestedAt', header: 'Requested', className: 'whitespace-nowrap', cell: (e) => formatIstDateTime(e.requestedAt) },
      {
        key: 'rowCount',
        header: 'Rows',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (e) => (e.rowCount === null ? '—' : formatNumber(e.rowCount)),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (e) => (
          <div className="max-w-64">
            <Badge tone={EXPORT_STATUS_TONE[e.status] ?? 'gray'}>{REPORT_EXPORT_STATUS_LABEL[e.status] ?? e.status}</Badge>
            {e.status === 'FAILED' && e.error && <p className="mt-1 text-xs text-red-600">{e.error}</p>}
          </div>
        ),
      },
      {
        key: 'expiresAt',
        header: 'Expires',
        className: 'whitespace-nowrap',
        cell: (e) => (e.status === 'READY' ? formatIstDateTime(e.expiresAt) : '—'),
      },
      {
        key: 'download',
        header: <span className="sr-only">Actions</span>,
        cell: (e) =>
          e.status === 'READY' ? (
            <Button
              type="button"
              variant="secondary"
              className="px-2.5 py-1"
              loading={busy === e.id}
              aria-label={`Download ${e.title}${e.fileName ? ` (${e.fileName})` : ''}`}
              onClick={() => void download(e)}
            >
              <Download className="size-4" aria-hidden /> Download
            </Button>
          ) : null,
      },
    ],
    [busy, download, exportId],
  );

  return (
    <section className="mt-8 print:hidden" aria-label="My downloads" ref={container}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">My downloads</h2>
          <p className="text-sm text-slate-500">Reports you downloaded or asked to prepare. Files are removed after a few days.</p>
        </div>
        <Button type="button" variant="ghost" onClick={reload} aria-label="Refresh downloads">
          <RefreshCw className={cn('size-4', loading && 'animate-spin')} aria-hidden /> Refresh
        </Button>
      </div>
      <DataTable
        columns={columns}
        rows={shown}
        rowKey={(e) => e.id}
        loading={loading && rows === null}
        error={error}
        onRetry={reload}
        emptyTitle="No downloads yet"
        emptyText="Use Download Excel or Download CSV above; large reports appear here when they are ready."
        rowClassName={(e) => (e.id === exportId ? 'bg-accent-50 ring-2 ring-accent-300 ring-inset' : undefined)}
        footer={meta && meta.totalPages > 1 ? <Pagination meta={meta} onPageChange={setPage} /> : undefined}
      />
    </section>
  );
}
