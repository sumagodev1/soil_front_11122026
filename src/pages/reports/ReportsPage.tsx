import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { FileSpreadsheet, FileText, Printer } from 'lucide-react';
import { toApiError } from '@/api/errors';
import {
  BACKGROUND_EXPORT_MESSAGE,
  REPORT_APP_LABEL,
  REPORT_PERMISSIONS,
  reportsApi,
  type ExportFormat,
  type ReportApp,
  type ReportOptions,
  type ReportResult,
  type ReportTypeInfo,
} from '@/api/reports.api';
import type { PaginationMeta } from '@/api/types';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { ExportsPanel } from './ExportsPanel';
import { ReportFilters } from './ReportFilters';
import { ReportResultTable } from './ReportResultTable';
import {
  BACKGROUND_NOTE,
  describeFilters,
  DOWNLOAD_STARTED,
  initialValues,
  needsOptions,
  NO_REPORTS_MESSAGE,
  queryOf,
  ReportPrintStyles,
  serverFieldErrors,
  validateValues,
  type FieldErrors,
  type FilterValues,
} from './reportParts';

/**
 * Reports & Downloads (build step 20; Admin Panel §10.3 Farmer reports, DA31 Distributor reports, A17 Officer reports).
 * One screen per family (`reports_<app>:list`): the report types the user may use on the left (`?type=<TYPE>`, default
 * the first), the chosen report's filters, View Report → summary + rows; Download Excel / CSV (`reports_<app>:export`;
 * large files are prepared in the background and announced in the bell); Print / Save as PDF prints the on-screen
 * page. "My downloads" (with :export) lists the user's own files; `?export=<id>` (bell) highlights one.
 */
export function ReportScreen({ app }: { app: ReportApp }) {
  const { can } = useCan();
  const canExport = can(REPORT_PERMISSIONS[app].export);
  const [params, setParams] = useSearchParams();
  const types = useAsync(() => reportsApi.types(app), [app]);
  const list = useMemo(() => types.data ?? [], [types.data]);
  const wanted = params.get('type');
  const selected = list.find((t) => t.type === wanted) ?? list[0] ?? null;
  const options = useAsync(() => reportsApi.options(), [], needsOptions(list));
  const [exportsKey, setExportsKey] = useState(0);

  const choose = (type: string) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('type', type);
        return next;
      },
      { replace: true },
    );

  return (
    <>
      <ReportPrintStyles />
      <div className="print:hidden">
        <PageHeader
          title={REPORT_APP_LABEL[app]}
          description="Choose a report, set the filters and view it on screen, download it as Excel or CSV, or print it."
        />
      </div>
      {types.error ? (
        <Alert tone="error">
          {types.error}
          <Button variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void types.reload()}>
            Retry
          </Button>
        </Alert>
      ) : types.loading && !types.data ? (
        <p className="text-sm text-slate-500" role="status">
          Loading reports…
        </p>
      ) : !list.length ? (
        <Alert tone="info">{NO_REPORTS_MESSAGE}</Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
          <nav aria-label="Reports" className="print:hidden">
            <ul className="space-y-1">
              {list.map((t) => {
                const on = t.type === selected?.type;
                return (
                  <li key={t.type}>
                    <button
                      type="button"
                      aria-current={on ? 'page' : undefined}
                      onClick={() => choose(t.type)}
                      className={cn(
                        'w-full rounded-lg px-3 py-2 text-left',
                        on ? 'bg-accent-50 ring-1 ring-accent-300' : 'hover:bg-slate-100',
                      )}
                    >
                      <span className={cn('block text-sm text-slate-900', on && 'font-semibold')}>{t.title}</span>
                      <span className="line-clamp-2 block text-xs text-slate-500">{t.description}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <div className="min-w-0">
            {selected && (
              // Keyed: another report starts with its own default filters and no result.
              <ReportPanel
                key={selected.type}
                info={selected}
                options={options.data}
                optionsError={options.error}
                canLocations={can('locations:list')}
                onExported={() => setExportsKey((k) => k + 1)}
              />
            )}
          </div>
        </div>
      )}
      {canExport && <ExportsPanel app={app} refreshKey={exportsKey} />}
    </>
  );
}

/** One report: filter card, export / print buttons and the viewed result. */
function ReportPanel({
  info,
  options,
  optionsError,
  canLocations,
  onExported,
}: {
  info: ReportTypeInfo;
  options: ReportOptions | null;
  optionsError: string | null;
  canLocations: boolean;
  onExported: () => void;
}) {
  const [values, setValues] = useState<FilterValues>(() => initialValues(info));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [parties, setParties] = useState<Record<string, string>>({});
  const [locationKey, setLocationKey] = useState(0);
  /** The filters of the viewed report (null = not viewed yet); `n` makes View re-fetch the same filters. */
  const [request, setRequest] = useState<{ query: FilterValues; values: FilterValues; n: number } | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);

  const change = (key: string, value: string, label?: string) => {
    setValues((v) => ({ ...v, [key]: value }));
    setErrors((e) => {
      if (!e[key] && !((key === 'from' || key === 'to') && (e.from || e.to))) return e;
      const next = { ...e };
      delete next[key];
      if (key === 'from' || key === 'to') {
        delete next.from;
        delete next.to;
      }
      return next;
    });
    if (label !== undefined || !value) setParties((p) => ({ ...p, [key]: label ?? '' }));
  };

  /** Client checks; the filters to send, or null (errors shown). */
  const checked = (): FilterValues | null => {
    const errs = validateValues(info, values);
    setErrors(errs);
    return Object.keys(errs).length ? null : queryOf(info, values);
  };

  const view = () => {
    const query = checked();
    if (!query) return;
    setPage(1);
    setRequest((r) => ({ query, values: { ...values }, n: (r?.n ?? 0) + 1 }));
  };

  const reset = () => {
    setValues(initialValues(info));
    setErrors({});
    setParties({});
    setLocationKey((k) => k + 1);
    setRequest(null);
    setResult(null);
    setMeta(null);
    setError(null);
    setPage(1);
  };

  const showServerError = useCallback(
    (err: unknown, setAlert: (m: string) => void) => {
      const e = toApiError(err);
      if (e.status === 422) {
        const { fields, other } = serverFieldErrors(e, info);
        if (Object.keys(fields).length) setErrors((prev) => ({ ...prev, ...fields }));
        if (other.length) setAlert(other.join(' '));
        else if (!Object.keys(fields).length) setAlert(e.message);
        return;
      }
      setAlert(e.message);
    },
    [info],
  );

  const [retryN, setRetryN] = useState(0);
  useEffect(() => {
    if (!request) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    reportsApi
      .view(info.type, { ...request.query, page, limit }, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setResult(r.data);
        setMeta(r.meta ?? { page, limit, total: r.data.rows.length, totalPages: 1 });
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        showServerError(err, setError);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, [info.type, request, page, limit, retryN, showServerError]);

  async function exportAs(format: ExportFormat) {
    const filters = checked();
    if (!filters) return;
    setExporting(format);
    try {
      const exp = await reportsApi.export(info.type, { format, filters });
      onExported();
      if (exp.status === 'READY') {
        await reportsApi.download(exp.id);
        toast.success(DOWNLOAD_STARTED);
      } else if (exp.status === 'FAILED') {
        toast.error(exp.error ?? 'The report could not be prepared. Please try again.');
      } else {
        toast.info(BACKGROUND_EXPORT_MESSAGE);
      }
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 422) {
        const { fields, other } = serverFieldErrors(e, info);
        if (Object.keys(fields).length) setErrors((prev) => ({ ...prev, ...fields }));
        toast.error(other.length ? other.join(' ') : Object.keys(fields).length ? 'Check the filters.' : e.message);
      } else toast.error(e.message);
    } finally {
      setExporting(null);
    }
  }

  const filterLines = request ? describeFilters(info, request.values, options, parties) : [];

  return (
    <div>
      <div className="mb-3 print:hidden">
        <h2 className="text-lg font-semibold text-slate-900">{info.title}</h2>
        <p className="text-sm text-slate-500">{info.description}</p>
      </div>
      <ReportFilters
        info={info}
        values={values}
        errors={errors}
        onChange={change}
        options={options}
        optionsError={optionsError}
        parties={parties}
        canLocations={canLocations}
        locationKey={locationKey}
        onView={view}
        onReset={reset}
        viewing={loading}
      />
      <div className="mb-4 print:hidden">
        <div className="flex flex-wrap gap-2">
          {info.canExport && (
            <>
              <Button
                type="button"
                variant="secondary"
                loading={exporting === 'xlsx'}
                disabled={!!exporting}
                onClick={() => void exportAs('xlsx')}
              >
                <FileSpreadsheet className="size-4" aria-hidden /> Download Excel
              </Button>
              <Button
                type="button"
                variant="secondary"
                loading={exporting === 'csv'}
                disabled={!!exporting}
                onClick={() => void exportAs('csv')}
              >
                <FileText className="size-4" aria-hidden /> Download CSV
              </Button>
            </>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={!result}
            title={result ? undefined : 'View the report first'}
            onClick={() => window.print()}
          >
            <Printer className="size-4" aria-hidden /> Print / Save as PDF
          </Button>
        </div>
        {info.canExport && <p className="mt-2 text-xs text-slate-500">{BACKGROUND_NOTE}</p>}
      </div>
      {request ? (
        <ReportResultTable
          result={result}
          fallbackColumns={info.columns}
          meta={meta}
          loading={loading}
          error={error}
          onRetry={() => setRetryN((n) => n + 1)}
          filterLines={filterLines}
          onPageChange={setPage}
          onLimitChange={(n) => {
            setLimit(n);
            setPage(1);
          }}
        />
      ) : (
        <p className="rounded-xl bg-white px-4 py-10 text-center text-sm text-slate-500 ring-1 ring-slate-200 print:hidden">
          Set the filters and select <span className="font-medium">View Report</span>.
        </p>
      )}
    </div>
  );
}

export function FarmerReportsPage() {
  return <ReportScreen app="farmer" />;
}

export function DistributorReportsPage() {
  return <ReportScreen app="distributor" />;
}

export function OfficerReportsPage() {
  return <ReportScreen app="officer" />;
}
