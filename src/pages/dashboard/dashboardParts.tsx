import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { RotateCcw } from 'lucide-react';
import type { DashboardPeriod, TrendPoint } from '@/api/dashboard.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { useCan } from '@/features/access/useCan';
import { cn } from '@/lib/cn';

/**
 * Shared pieces of the SCT dashboard views (build step 20, Admin Panel §5 / DA01 / A01): cards, figures, status
 * chips, hand-made charts (no chart library), the period filter bar, number / money / date formatting and the
 * permission-aware link builder every clickable figure uses.
 */

// ── Formatting ──────────────────────────────────────────────────────────────────────────────────────────────────

const nf = new Intl.NumberFormat('en-IN');
/** "1,23,456"; "—" for null. */
export const fmt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : nf.format(n));
/** "₹9,400.00" (2 decimals). */
export const money = (n: number) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
/** "87.5%" (1 decimal); "—" for null. */
export const percent = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n.toFixed(1)}%`);
/** "2h 05m" / "12m" from seconds. */
export const duration = (sec: number) => {
  const m = Math.round(sec / 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m` : `${m}m`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-07" → "07 Dec 2026" (a calendar day: never shifted by the browser's time zone). */
export const formatDay = (d: string) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1] ?? ''} ${d.slice(0, 4)}`;
/** "01 Dec 2026 – 11 Dec 2026". */
export const formatPeriod = (from: string, to: string) => `${formatDay(from)} – ${formatDay(to)}`;
/** "2026-12" → "Dec 26"; "2026-12-07" → "07 Dec". */
export const shortBucket = (label: string) =>
  label.length === 7
    ? `${MONTHS[Number(label.slice(5, 7)) - 1] ?? ''} ${label.slice(2, 4)}`
    : `${label.slice(8, 10)} ${MONTHS[Number(label.slice(5, 7)) - 1] ?? ''}`;

// ── IST dates and periods ───────────────────────────────────────────────────────────────────────────────────────

/** Today's IST calendar date (YYYY-MM-DD). */
export const istToday = (now: number = Date.now()) => new Date(now + 330 * 60_000).toISOString().slice(0, 10);
const shiftDay = (day: string, days: number) => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
/** Days from `from` to `to`, both included. */
const daysInclusive = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export type PeriodPreset = 'today' | 'week' | 'month' | 'last30';
export const PERIOD_PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'week', label: 'This week' },
  { key: 'month', label: 'This month' },
  { key: 'last30', label: 'Last 30 days' },
];
/** The IST dates of a preset: Today; This week = Monday → today; This month = the 1st → today; Last 30 days. */
export function presetRange(preset: PeriodPreset, now: number = Date.now()): { from: string; to: string } {
  const today = istToday(now);
  switch (preset) {
    case 'today':
      return { from: today, to: today };
    case 'week': {
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay(); // 0 = Sunday
      return { from: shiftDay(today, -((weekday + 6) % 7)), to: today };
    }
    case 'month':
      return { from: `${today.slice(0, 8)}01`, to: today };
    case 'last30':
      return { from: shiftDay(today, -29), to: today };
  }
}

export const RANGE_ORDER_MESSAGE = 'End date cannot be earlier than start date.';
export const RANGE_LENGTH_MESSAGE = 'Choose a period of at most 12 months.';
/** The client-side check of a period (the server applies the same rules): order, then at most 366 days. */
export function periodError(from: string, to: string): string | null {
  if (from && to && to < from) return RANGE_ORDER_MESSAGE;
  if (from && to && daysInclusive(from, to) > 366) return RANGE_LENGTH_MESSAGE;
  return null;
}

// ── Links ───────────────────────────────────────────────────────────────────────────────────────────────────────

type LinkParams = Record<string, string | number | boolean | null | undefined>;

/** `path?k=v&…` without empty values; commas stay readable ("status=OPEN,IN_PROGRESS"). */
export function dashboardLink(path: string, params: LinkParams = {}): string {
  const query = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v)).replace(/%2C/gi, ',')}`);
  return query.length ? `${path}?${query.join('&')}` : path;
}

/** The permission each link target's route needs (src/app/router.tsx). A path not listed here is never linked. */
export const ROUTE_PERMISSIONS: Record<string, string> = {
  '/profiles/farmers': 'farmers:list',
  '/profiles/unassigned-farmers': 'farmers:list',
  '/profiles/officers': 'officers:list',
  '/profiles/distributors': 'distributors:list',
  '/profiles/distributor-verification': 'distributors:list',
  '/profiles/distributor-map': 'distributors:list',
  '/profiles/schedule-monitoring': 'schedule_monitoring:list',
  '/profiles/schedule-alerts': 'schedule_alerts:list',
  '/profiles/farmer-visit-requests': 'farm_visits:list',
  '/content/farmer-education': 'edu_farmer:list',
  '/content/distributor-learning': 'edu_distributor:list',
  '/support/tickets': 'support_tickets:list',
  '/support/repeated-complaints': 'support_tickets:list',
  '/support/distributor-queries': 'distributor_queries:list',
  '/monitoring/crop-results': 'crop_results:list',
  '/monitoring/dealer-enquiries': 'dealer_enquiries:list',
  '/monitoring/farmer-ranking': 'farmer_ranking:list',
  '/monitoring/area-alerts': 'area_alerts:list',
  '/catalogue/products': 'products:list',
  '/commerce/orders': 'orders:list',
  '/commerce/invoices': 'invoices:list',
  '/commerce/payments': 'payments:list',
  '/field/distributor-tasks': 'distributor_tasks:list',
  '/field/farm-visits': 'farm_visits:list',
  '/engagement/meetings': 'meetings:list',
  '/field/officer-tasks': 'officer_tasks:list',
  '/field/officer-task-reports': 'officer_task_reports:list',
  '/field/officer-visits': 'officer_visits:list',
  '/field/farmer-enquiries': 'officer_visits:list',
  '/field/critical-farmers': 'critical_farmers:list',
  '/field/officer-distributor-mapping': 'officer_distributor_map:list',
  '/field/weekly-reports': 'weekly_reports:list',
  '/field/recognition': 'recognitions:list',
};

/** The permission of a link target (farmer detail pages need farmers:view); undefined = unknown route. */
export function routePermission(path: string): string | undefined {
  return ROUTE_PERMISSIONS[path] ?? (/^\/profiles\/farmers\/[^/]+$/.test(path) ? 'farmers:view' : undefined);
}

/** `link(path, params)` = the URL when the user may open the target route, else undefined (the figure is plain text). */
export function useDashboardLink() {
  const { can } = useCan();
  return useCallback(
    (path: string, params?: LinkParams): string | undefined => {
      const perm = routePermission(path);
      return perm && can(perm) ? dashboardLink(path, params) : undefined;
    },
    [can],
  );
}
export type DashboardLinkFn = ReturnType<typeof useDashboardLink>;

/** Any of the permission lists is fully held (a view tab is shown when at least one of its widgets is). */
export function holdsAnyWidget(can: (key: string) => boolean, table: Record<string, readonly string[]>): boolean {
  return Object.values(table).some((keys) => keys.every(can));
}

// ── Cards and figures ───────────────────────────────────────────────────────────────────────────────────────────

/** A widget: title, optional note and "›" link to the related list. */
export function WidgetCard({
  title,
  note,
  to,
  className,
  children,
}: {
  title: string;
  note?: string;
  to?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className={cn('rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200', className)}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          {note && <p className="text-xs text-slate-500">{note}</p>}
        </div>
        {to && (
          <Link
            to={to}
            aria-label={`Open ${title}`}
            title={`Open ${title}`}
            className="rounded-md px-2 text-lg leading-none font-semibold text-brand-700 hover:bg-brand-50"
          >
            ›
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export type FigureTone = 'default' | 'green' | 'red' | 'amber' | 'blue' | 'orange' | 'gray';
const FIGURE_TONE: Record<FigureTone, string> = {
  default: 'text-slate-900',
  green: 'text-emerald-700',
  red: 'text-red-700',
  amber: 'text-amber-700',
  blue: 'text-sky-700',
  orange: 'text-orange-700',
  gray: 'text-slate-500',
};

/** One number with its label; a link (to the pre-filtered list) only when `to` is set. */
export function StatFigure({
  value,
  label,
  tone = 'default',
  to,
  hint,
  size = 'md',
}: {
  value: ReactNode;
  label: string;
  tone?: FigureTone;
  to?: string;
  hint?: string;
  size?: 'md' | 'lg';
}) {
  const body = (
    <>
      <span className={cn('block font-semibold', size === 'lg' ? 'text-3xl' : 'text-2xl', FIGURE_TONE[tone])}>
        {typeof value === 'number' ? fmt(value) : value}
      </span>
      <span className="mt-0.5 block text-xs text-slate-500">{label}</span>
    </>
  );
  const cls = 'block min-w-0 rounded-xl px-3 py-2';
  return to ? (
    <Link to={to} title={hint} className={cn(cls, 'transition hover:bg-brand-50 focus-visible:bg-brand-50')}>
      {body}
    </Link>
  ) : (
    <div className={cls} title={hint}>
      {body}
    </div>
  );
}

/** A row of figures in a responsive grid. */
export function FigureGrid({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 }) {
  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-1',
        cols === 3 && 'sm:grid-cols-3',
        cols === 4 && 'sm:grid-cols-4',
        cols === 2 && 'sm:grid-cols-2',
      )}
    >
      {children}
    </div>
  );
}

/** A KPI tile (the Farmers view's top row). */
export function KpiTile({ label, value, to, tone = 'green' }: { label: string; value: ReactNode; to?: string; tone?: 'green' | 'orange' }) {
  const body = (
    <>
      <span
        className={cn(
          'absolute inset-x-0 top-0 h-1 bg-linear-to-r',
          tone === 'green' ? 'from-brand-400 to-brand-500' : 'from-accent-400 to-accent-500',
        )}
        aria-hidden
      />
      <span className="block text-sm font-medium text-slate-600">{label}</span>
      <span className="mt-1 block text-3xl font-semibold text-slate-900">{typeof value === 'number' ? fmt(value) : value}</span>
    </>
  );
  const cls = 'relative block overflow-hidden rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200';
  return to ? (
    <Link to={to} className={cn(cls, 'transition hover:-translate-y-0.5 hover:shadow-md hover:ring-brand-300')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export type ChipStatus = 'pending' | 'inProgress' | 'completed' | 'completedLate' | 'overdue' | 'cancelled';
const CHIP_TONE: Record<ChipStatus, string> = {
  pending: 'bg-orange-50 text-orange-800 ring-orange-200',
  inProgress: 'bg-sky-50 text-sky-800 ring-sky-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  completedLate: 'bg-amber-50 text-amber-800 ring-amber-200',
  overdue: 'bg-red-50 text-red-800 ring-red-200',
  cancelled: 'bg-slate-100 text-slate-700 ring-slate-200',
};

/** Status count chips: Pending orange, In Progress blue, Completed green, Completed Late amber, Overdue red. */
export function StatusChips({ items }: { items: { status: ChipStatus; label: string; value: number; to?: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((i) => {
        const body = (
          <>
            <span className="text-lg font-semibold">{fmt(i.value)}</span>
            <span className="text-xs">{i.label}</span>
          </>
        );
        const cls = cn('flex items-baseline gap-1.5 rounded-xl px-3 py-1.5 ring-1 ring-inset', CHIP_TONE[i.status]);
        return (
          <li key={i.status} data-status={i.status}>
            {i.to ? (
              <Link to={i.to} className={cn(cls, 'transition hover:brightness-95')}>
                {body}
              </Link>
            ) : (
              <span className={cls}>{body}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export interface BarRow {
  key: string;
  label: ReactNode;
  value: number;
  /** Shown instead of the number (e.g. money). */
  display?: string;
  sub?: string;
  to?: string;
}

/** Horizontal bars (largest = full width); each label is a link when `to` is set. */
export function BarList({ rows, empty = 'Nothing to show yet.' }: { rows: BarRow[]; empty?: string }) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              {r.to ? (
                <Link to={r.to} className="font-medium text-brand-700 hover:underline">
                  {r.label}
                </Link>
              ) : (
                <span className="text-slate-700">{r.label}</span>
              )}
              {r.sub && <span className="ml-1.5 text-xs text-slate-500">{r.sub}</span>}
            </span>
            <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{r.display ?? fmt(r.value)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-slate-100" aria-hidden>
            <div className="h-1.5 rounded-full bg-brand-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Charts (hand-made) ──────────────────────────────────────────────────────────────────────────────────────────

/** Registrations per day / month: one column per bucket (empty buckets included), first / middle / last labels. */
export function MiniBarChart({ points, bucket }: { points: TrendPoint[]; bucket: 'day' | 'month' }) {
  const max = Math.max(0, ...points.map((p) => p.count));
  const total = points.reduce((s, p) => s + p.count, 0);
  const labelAt = new Set([0, Math.floor((points.length - 1) / 2), points.length - 1]);
  return (
    <figure>
      <div
        className="flex h-32 items-end gap-0.5 border-b border-slate-200"
        role="img"
        aria-label={`Registrations per ${bucket}: ${fmt(total)} in total`}
      >
        {points.map((p) => (
          <div
            key={p.label}
            className="flex-1 rounded-t bg-brand-500"
            style={{ height: max ? `${Math.max(p.count ? 4 : 0, (p.count / max) * 100)}%` : 0 }}
            title={`${bucket === 'month' ? shortBucket(p.label) : formatDay(p.label)}: ${fmt(p.count)}`}
            data-testid="trend-bar"
          />
        ))}
      </div>
      <div className="mt-1 flex text-[11px] text-slate-500">
        {points.map((p, i) => (
          <span key={p.label} className="flex-1 text-center whitespace-nowrap">
            {labelAt.has(i) ? shortBucket(p.label) : ''}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">
        <ul>
          {points.map((p) => (
            <li key={p.label}>
              {p.label}: {p.count}
            </li>
          ))}
        </ul>
      </figcaption>
    </figure>
  );
}

/** A donut of parts (e.g. Activity Compliance: completed / upcoming / missed) with a centre text. */
export function Donut({
  parts,
  center,
  centerLabel,
}: {
  parts: { label: string; value: number; color: string }[];
  center: string;
  centerLabel: string;
}) {
  const total = parts.reduce((s, p) => s + p.value, 0);
  const r = 40;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 100 100" className="size-28 shrink-0" role="img" aria-label={`${centerLabel} ${center}`}>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#e2e8f0" strokeWidth="14" />
        {total > 0 &&
          parts.map((p) => {
            const len = (p.value / total) * c;
            const el = (
              <circle
                key={p.label}
                cx="50"
                cy="50"
                r={r}
                fill="none"
                stroke={p.color}
                strokeWidth="14"
                strokeDasharray={`${len} ${c - len}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 50 50)"
              />
            );
            offset += len;
            return el;
          })}
        <text x="50" y="50" textAnchor="middle" dominantBaseline="central" className="fill-slate-900 text-[15px] font-semibold">
          {center}
        </text>
      </svg>
      <ul className="space-y-1 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="inline-block size-2.5 rounded-full" style={{ background: p.color }} aria-hidden />
            <span className="text-slate-600">{p.label}</span>
            <span className="font-semibold text-slate-900 tabular-nums">{fmt(p.value)}</span>
          </li>
        ))}
        <li className="text-xs text-slate-500">{centerLabel}</li>
      </ul>
    </div>
  );
}

/** "Sales Trend (Farmer Sales)": 6 monthly value columns with the sale count above each. */
export function SalesTrendChart({ trend }: { trend: { month: string; count: number; value: number }[] }) {
  const max = Math.max(0, ...trend.map((t) => t.value));
  return (
    <figure>
      <div className="flex h-36 items-end gap-2 border-b border-slate-200" role="img" aria-label="Farmer sales per month">
        {trend.map((t) => (
          <div
            key={t.month}
            className="flex h-full flex-1 flex-col items-center justify-end"
            title={`${shortBucket(t.month)}: ${money(t.value)}`}
          >
            <span className="mb-0.5 text-[11px] text-slate-600 tabular-nums">{fmt(t.count)}</span>
            <div
              className="w-full max-w-10 rounded-t bg-accent-500"
              style={{ height: max ? `${Math.max(t.value ? 4 : 0, (t.value / max) * 80)}%` : 0 }}
              data-testid="sales-bar"
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-[11px] text-slate-500">
        {trend.map((t) => (
          <span key={t.month} className="flex-1 text-center">
            {shortBucket(t.month)}
          </span>
        ))}
      </div>
      <figcaption className="sr-only">
        <ul>
          {trend.map((t) => (
            <li key={t.month}>
              {t.month}: {t.count} sales, {money(t.value)}
            </li>
          ))}
        </ul>
      </figcaption>
      <p className="mt-1 text-xs text-slate-500">Bars = sales value; number above = sales count.</p>
    </figure>
  );
}

// ── Loading, errors, period ─────────────────────────────────────────────────────────────────────────────────────

/** Grey placeholders while a view loads. */
export function SkeletonTiles({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="h-36 animate-pulse rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200" data-testid="skeleton">
          <div className="h-4 w-1/3 rounded bg-slate-100" />
          <div className="mt-4 h-8 w-1/4 rounded bg-slate-100" />
          <div className="mt-3 h-3 w-2/3 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

/** The view's load error with Retry. */
export function DashboardError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Alert tone="error">
      <span className="flex flex-wrap items-center gap-3">
        {message}
        <Button variant="secondary" className="px-3 py-1" onClick={onRetry}>
          <RotateCcw className="size-3.5" aria-hidden /> Retry
        </Button>
      </span>
    </Alert>
  );
}

/** Filter state of a view: a draft edited in the bar, applied on Apply (after the period check), cleared by Reset. */
export function useDashboardFilters<E extends Record<string, string>>(extra: E) {
  type F = { from: string; to: string } & E;
  const [initial] = useState<F>(() => ({ from: '', to: '', ...extra }) as F);
  const [draft, setDraft] = useState<F>(initial);
  const [applied, setApplied] = useState<F>(initial);
  const [error, setError] = useState<string | null>(null);
  /** Bumped by Apply / Reset (reloads even when nothing changed) and remounts the location filter on Reset. */
  const [seq, setSeq] = useState(0);
  const [resetKey, setResetKey] = useState(0);

  const set = useCallback(<K extends keyof F>(key: K, value: F[K]) => setDraft((d) => ({ ...d, [key]: value })), []);
  const apply = useCallback(() => {
    const err = periodError(draft.from, draft.to);
    setError(err);
    if (err) return false;
    setApplied(draft);
    setSeq((s) => s + 1);
    return true;
  }, [draft]);
  const reset = useCallback(() => {
    setDraft(initial);
    setApplied(initial);
    setError(null);
    setSeq((s) => s + 1);
    setResetKey((k) => k + 1);
  }, [initial]);
  const fillPeriod = useCallback((p: DashboardPeriod) => setDraft((d) => (d.from || d.to ? d : { ...d, from: p.from, to: p.to })), []);
  /** API query: only the values that are set (no dates = the server's default period). */
  const query = Object.fromEntries(Object.entries(applied).filter(([, v]) => v !== '')) as Partial<F>;
  return { draft, set, applied, query, apply, reset, error, seq, resetKey, fillPeriod };
}

/** When the server chose the period (no dates applied), show its dates in the empty date inputs. */
export function useFillPeriod(f: ReturnType<typeof useDashboardFilters>, period: DashboardPeriod | undefined) {
  const { fillPeriod } = f;
  const noDates = !f.applied.from && !f.applied.to;
  useEffect(() => {
    if (period && noDates) fillPeriod(period);
  }, [period, noDates, fillPeriod]);
}

/**
 * The view's filter bar: From / To dates with presets, extra filters (`children`), Apply / Reset; the period check
 * message under the dates; the computed period ("dd Mmm yyyy – dd Mmm yyyy") under the bar.
 */
export function DashboardFilterBar({
  from,
  to,
  onDate,
  onApply,
  onReset,
  error,
  period,
  children,
}: {
  from: string;
  to: string;
  onDate: (key: 'from' | 'to', value: string) => void;
  onApply: () => void;
  onReset: () => void;
  error: string | null;
  period?: DashboardPeriod;
  children?: ReactNode;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onApply();
  };
  const input = 'rounded-lg border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100';
  return (
    <div className="mb-5">
      <form
        onSubmit={submit}
        noValidate
        className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200"
        aria-label="Dashboard filters"
      >
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm text-slate-600">
            <span className="mb-1 block">From</span>
            <input
              type="date"
              value={from}
              onChange={(e) => onDate('from', e.target.value)}
              className={cn(input, 'border-slate-300 focus:border-brand-500')}
            />
          </label>
          <label className="text-sm text-slate-600">
            <span className="mb-1 block">To</span>
            <input
              type="date"
              value={to}
              aria-invalid={!!error || undefined}
              aria-describedby={error ? 'dashboard-period-error' : undefined}
              onChange={(e) => onDate('to', e.target.value)}
              className={cn(input, error ? 'border-red-400' : 'border-slate-300 focus:border-brand-500')}
            />
          </label>
          <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Period presets">
            {PERIOD_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                className="rounded-lg px-2.5 py-1 text-sm text-slate-600 hover:bg-white"
                onClick={() => {
                  const r = presetRange(p.key);
                  onDate('from', r.from);
                  onDate('to', r.to);
                }}
              >
                {p.label}
              </button>
            ))}
          </div>
          {children}
          <div className="ml-auto flex gap-2">
            <Button type="button" variant="secondary" onClick={onReset}>
              Reset
            </Button>
            <Button type="submit">Apply</Button>
          </div>
        </div>
        {error && (
          <p id="dashboard-period-error" role="alert" className="mt-2 text-xs text-red-600">
            {error}
          </p>
        )}
      </form>
      {period && (
        <p className="mt-2 text-sm text-slate-500">
          Period: <span className="font-medium text-slate-700">{formatPeriod(period.from, period.to)}</span>
        </p>
      )}
    </div>
  );
}
