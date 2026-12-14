import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { dailyWorkReportsApi, type DailyWorkLine, type DailyWorkReport } from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextField } from '@/components/common/TextField';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { ExportMenu, runExport } from '@/pages/commerce/orderParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { OfficerTaskReportModal } from './OfficerTaskReportModal';
import { dailyRangeError } from './officerTaskParts';
import { DAILY_GROUPS, istToday, OfficerTaskStatusBadge, ReviewStatusBadge, TaskSourceBadge } from './taskParts';

const FILTERS = ['officerId', 'designationId', 'from', 'to'] as const;

const COMPLETED = new Set(['COMPLETED', 'COMPLETED_LATE']);

/** One Officer's report for one date: the five counts and the task lines. */
function ReportCard({ report: r, onOpen }: { report: DailyWorkReport; onOpen: (line: DailyWorkLine) => (() => void) | null }) {
  return (
    <section aria-label={`${r.officer.name}, ${formatDay(r.date)}`} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-3">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {formatDay(r.date)} · {r.officer.name} <span className="font-mono text-xs font-normal text-slate-500">{r.officer.code}</span>
            {r.officer.status === 'DEACTIVATED' && (
              <span className="ml-1 align-middle">
                <Badge tone="gray">Deactivated</Badge>
              </span>
            )}
          </p>
          {r.officer.designation && <p className="text-xs text-slate-500">{r.officer.designation.name}</p>}
        </div>
        <ul className="flex flex-wrap gap-1.5" aria-label="Counts">
          {DAILY_GROUPS.map((g) => (
            <li key={g.key}>
              <Badge tone={g.tone}>
                {g.label} {r.counts[g.key]}
              </Badge>
            </li>
          ))}
        </ul>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="px-4 py-2 font-medium">Task</th>
              <th className="px-3 py-2 font-medium">Source</th>
              <th className="px-3 py-2 font-medium">Priority</th>
              <th className="px-3 py-2 font-medium">Category</th>
              <th className="px-3 py-2 font-medium">Start / End</th>
              <th className="px-3 py-2 font-medium">Status</th>
              <th className="px-3 py-2 font-medium">Completed at</th>
              <th className="px-3 py-2 font-medium">Remarks</th>
              <th className="px-3 py-2 font-medium">Review</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {r.tasks.map((l) => {
              const open = onOpen(l);
              return (
                <tr key={l.taskId}>
                  <td className="px-4 py-2 font-medium text-slate-900">{l.title}</td>
                  <td className="px-3 py-2">
                    <TaskSourceBadge source={l.source} />
                  </td>
                  <td className="px-3 py-2">{l.priority.name}</td>
                  <td className="px-3 py-2">{l.category.name}</td>
                  <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-600">
                    {formatDateTime(l.startAt)}
                    <br />
                    {formatDateTime(l.endAt)}
                  </td>
                  <td className="px-3 py-2">
                    <OfficerTaskStatusBadge status={l.status} />
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-600">{l.completedAt ? formatDateTime(l.completedAt) : '—'}</td>
                  <td className="max-w-56 px-3 py-2 text-slate-700">
                    {l.completionRemarks ? (
                      <span className="line-clamp-2" title={l.completionRemarks}>
                        {l.completionRemarks}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <ReviewStatusBadge status={l.reviewStatus} />
                  </td>
                  <td className="px-3 py-2 text-right">
                    {open && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="px-2 py-1 whitespace-nowrap"
                        aria-label={`Open task ${l.title}`}
                        onClick={open}
                      >
                        Open Task
                      </Button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/**
 * Daily Work Reports (Admin Panel A10): each Officer's automatic day-wise report (read-only). Officer (All Officers by
 * default; deactivated officers marked), position, date from / to (default today; to ≤ today; ≤ 31 days) applied with
 * View; the summary counts and one card per (date, officer). "Open Task" opens the report of a completed line
 * (officer_task_reports:view) or the task (officer_tasks:list + view). Export CSV / Excel (officer_daily_reports:export).
 */
export function DailyWorkReportsPage() {
  const { can } = useCan();
  const navigate = useNavigate();
  const today = istToday();
  const list = useListQuery<DailyWorkReport>({
    fetcher: (q, signal) => {
      // The report has a fixed order (newest date first, then officer name): no sort parameters.
      const query: Record<string, string | number> = { ...q, from: (q.from as string) || today, to: (q.to as string) || today };
      delete query.sortBy;
      delete query.sortOrder;
      return dailyRangeError(query.from as string, query.to as string, today)
        ? Promise.resolve({ data: [] })
        : dailyWorkReportsApi.list(query, signal);
    },
    defaultSort: { sortBy: 'date', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const applied = { officerId: f.officerId ?? '', designationId: f.designationId ?? '', from: f.from || today, to: f.to || today };
  const appliedError = dailyRangeError(applied.from, applied.to, today);
  const officers = useAsync(() => dailyWorkReportsApi.officers(), []);

  /** The filter form; applied (to the URL) with View. */
  const [draft, setDraft] = useState(applied);
  const [draftError, setDraftError] = useState<string | null>(null);
  const appliedKey = JSON.stringify(applied);
  useEffect(() => {
    setDraft(JSON.parse(appliedKey) as typeof applied);
    setDraftError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedKey]);

  const summaryQuery = (): Record<string, string> => {
    const q: Record<string, string> = { from: applied.from, to: applied.to };
    if (applied.officerId) q.officerId = applied.officerId;
    if (applied.designationId) q.designationId = applied.designationId;
    return q;
  };
  const summary = useAsync(() => dailyWorkReportsApi.summary(summaryQuery()), [appliedKey], !appliedError);

  const [reportId, setReportId] = useState<string | null>(null);
  const canReport = can('officer_task_reports:view');
  const canTask = can('officer_tasks:list') && can('officer_tasks:view');
  const openLine = (l: DailyWorkLine) => {
    if (COMPLETED.has(l.status) && canReport) return () => setReportId(l.taskId);
    if (canTask) return () => navigate(`/field/officer-tasks?open=${encodeURIComponent(l.taskId)}`);
    return null;
  };

  function view(e: FormEvent) {
    e.preventDefault();
    const err = dailyRangeError(draft.from, draft.to, today);
    setDraftError(err);
    if (err) return;
    setParams({
      filters: {
        officerId: draft.officerId,
        designationId: draft.designationId,
        // Today is the default: kept out of the address.
        from: draft.from === today && draft.to === today ? '' : draft.from,
        to: draft.from === today && draft.to === today ? '' : draft.to,
      },
    });
    if (JSON.stringify(draft) === appliedKey) {
      reload();
      void summary.reload();
    }
  }

  const positions = (() => {
    const seen = new Map<string, string>();
    for (const o of officers.data ?? []) if (o.designation) seen.set(o.designation.id, o.designation.name);
    return [...seen].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label));
  })();
  const officerOptions = [
    ...(officers.data ?? []).map((o) => ({
      value: o.id,
      label: `${o.name} (${o.code})${o.status === 'DEACTIVATED' ? ' · deactivated' : o.status !== 'ACTIVE' ? ` · ${o.status.toLowerCase()}` : ''}`,
    })),
    ...(draft.officerId && !officers.data?.some((o) => o.id === draft.officerId)
      ? [{ value: draft.officerId, label: 'Chosen officer' }]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Daily Work Reports"
        description="Each Officer's automatic day-wise work report, built from their tasks. Read-only."
        actions={
          can('officer_daily_reports:export') && (
            <ExportMenu
              rangeBad={!!appliedError}
              rangeLabel="Dates"
              onExport={(format) => runExport(() => dailyWorkReportsApi.export(summaryQuery(), format))}
            />
          )
        }
      />

      <form className="mb-4 flex flex-wrap items-end gap-3" onSubmit={view} noValidate aria-label="Report filters">
        <Select
          searchable
          className="w-60"
          label="Officer"
          placeholder="All Officers"
          options={officerOptions}
          value={draft.officerId}
          onChange={(e) => setDraft((d) => ({ ...d, officerId: e.target.value }))}
        />
        <Select
          searchable
          className="w-44"
          label="Position"
          placeholder="All positions"
          options={[
            ...positions,
            ...(draft.designationId && !positions.some((p) => p.value === draft.designationId)
              ? [{ value: draft.designationId, label: 'Chosen position' }]
              : []),
          ]}
          value={draft.designationId}
          onChange={(e) => setDraft((d) => ({ ...d, designationId: e.target.value }))}
        />
        <TextField
          className="w-40"
          label="From"
          type="date"
          max={draft.to || today}
          value={draft.from}
          onChange={(e) => setDraft((d) => ({ ...d, from: e.target.value }))}
        />
        <TextField
          className="w-40"
          label="To"
          type="date"
          min={draft.from || undefined}
          max={today}
          value={draft.to}
          onChange={(e) => setDraft((d) => ({ ...d, to: e.target.value }))}
        />
        <Button type="submit">View</Button>
        {draftError && (
          <p role="alert" className="w-full text-sm text-red-600">
            {draftError}
          </p>
        )}
      </form>

      {appliedError ? (
        <Alert tone="error">{appliedError}</Alert>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Summary">
            {DAILY_GROUPS.map((g) => (
              <span
                key={g.key}
                className="flex items-center gap-2 rounded-xl bg-white px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200 ring-inset"
              >
                {g.label}
                <span className="text-base font-semibold tabular-nums">{summary.data?.[g.key] ?? (summary.error ? '–' : '…')}</span>
              </span>
            ))}
          </div>

          {list.error ? (
            <Alert tone="error">
              {list.error}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          ) : list.loading && rows.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
              <Spinner /> Loading reports…
            </p>
          ) : rows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
              No tasks for this selection.
            </div>
          ) : (
            <div className={list.loading ? 'space-y-4 opacity-60' : 'space-y-4'}>
              {rows.map((r) => (
                <ReportCard key={`${r.date}|${r.officer.id}`} report={r} onOpen={openLine} />
              ))}
            </div>
          )}
          {list.meta && rows.length > 0 && (
            <div className="mt-4">
              <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
            </div>
          )}
        </>
      )}

      <OfficerTaskReportModal taskId={reportId} onClose={() => setReportId(null)} />
    </>
  );
}
