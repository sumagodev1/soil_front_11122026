import { useEffect, useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Search, X } from 'lucide-react';
import { ApiError, toApiError } from '@/api/errors';
import {
  reportsApi,
  type ReportCell,
  type ReportColumn,
  type ReportExportStatus,
  type ReportFilterDef,
  type ReportFilterKind,
  type ReportOptions,
  type ReportPartyRef,
  type ReportSummaryItem,
  type ReportTypeInfo,
} from '@/api/reports.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { cn } from '@/lib/cn';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { MultiToggle } from '@/pages/schedules/scheduleParts';

/** Shared bits of Reports & Downloads (Admin Panel §10.3, DA31, A17; build step 20). */

export type FilterValues = Record<string, string>;
export type FieldErrors = Record<string, string>;

export const NO_REPORTS_MESSAGE = 'No reports are available to you.';
export const NO_RECORDS_MESSAGE = 'No records for these filters.';
export const DATE_REQUIRED_MESSAGE = 'Choose a date range.';
export const END_BEFORE_START_MESSAGE = 'End date cannot be earlier than start date.';
export const maxRangeMessage = (months: number) => `Date range cannot be more than ${months} month${months === 1 ? '' : 's'}.`;
export const BACKGROUND_NOTE = 'Large files are prepared in the background — you will be notified when they are ready.';
export const DOWNLOAD_STARTED = 'Download started';
export const EXPORT_GONE_MESSAGE = 'This download is no longer available.';
export const FORMAT_LABEL: Record<string, string> = { csv: 'CSV', xlsx: 'Excel' };
/** Rows per page of a viewed report. */
export const REPORT_PAGE_SIZES = [20, 50, 100];

// ── IST dates ───────────────────────────────────────────────────────────────────────────────────────────────────

const IST = 'Asia/Kolkata';
/** Today in India, `YYYY-MM-DD`. */
export const istToday = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
/** The 1st of the current IST month, `YYYY-MM-DD`. */
export const istMonthStart = () => `${istToday().slice(0, 8)}01`;

/** `YYYY-MM-DD` plus `months` calendar months; the day is clamped to the month's last day (31 Jan + 1 → 28/29 Feb). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

const dayFmt = new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dateTimeFmt = new Intl.DateTimeFormat('en-IN', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
  timeZone: IST,
});

/** A calendar date `YYYY-MM-DD` as "05 Dec 2026" (no time-zone shift). */
export function formatReportDay(day: string | null | undefined): string {
  if (!day || !/^\d{4}-\d{2}-\d{2}/.test(day)) return day ? String(day) : '—';
  const [y, m, d] = day.slice(0, 10).split('-').map(Number) as [number, number, number];
  return dayFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

/** An ISO date-time in India time ("05 Dec 2026, 10:30 am"). */
export function formatIstDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const t = new Date(value);
  return Number.isNaN(t.getTime()) ? value : dateTimeFmt.format(t);
}

/** "05 Dec 2026 – 31 Dec 2026", "From 05 Dec 2026", "Up to …", or null (no period). */
export function formatPeriod(period: { from: string | null; to: string | null }): string | null {
  if (period.from && period.to) return `${formatReportDay(period.from)} – ${formatReportDay(period.to)}`;
  if (period.from) return `From ${formatReportDay(period.from)}`;
  if (period.to) return `Up to ${formatReportDay(period.to)}`;
  return null;
}

// ── Cell / summary formatting ───────────────────────────────────────────────────────────────────────────────────

const numberFmt = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const moneyFmt = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatNumber = (n: number) => numberFmt.format(n);
export const formatMoney = (n: number) => `₹${moneyFmt.format(n)}`;
export const formatPercent = (n: number) => `${n.toFixed(1)}%`;
/** Seconds as "2h 5m" (under a minute: "< 1m"). */
export function formatDuration(seconds: number): string {
  if (seconds > 0 && seconds < 60) return '< 1m';
  const total = Math.max(0, Math.floor(seconds / 60));
  return `${Math.floor(total / 60)}h ${total % 60}m`;
}

const asNumber = (v: ReportCell): number | null => {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Number(v))) return Number(v);
  return null;
};

/** Badge colour of a status value, guessed from the enum value (the label comes from the column). */
export function statusTone(value: string): BadgeTone {
  const v = value.toUpperCase();
  if (/(CANCEL|FAIL|MISSED|OVERDUE|REJECT|SUSPEND|DEACTIV|MISMATCH|EXPIRED|NOT_COMPLETED|CRITICAL|BLOCK)/.test(v)) return 'red';
  if (/(LATE|PENDING|CLARIFICATION|WAIT|DUE|HIGH|NEW|OPEN|QUEUED|UNDER_REVIEW|ASSIGNED)/.test(v)) return 'amber';
  if (/(PROGRESS|PROCESSING|SCHEDULED|REPLIED|CONTACTED|UPCOMING|SUBMITTED|FOLLOWED)/.test(v)) return 'blue';
  if (/(COMPLETED|DONE|ACTIVE|READY|APPROVED|RESOLVED|VERIFIED|REVIEWED|MATCH|PAID|VISITED|SUCCESS)/.test(v)) return 'green';
  return 'gray';
}

/** A report cell for the screen, by the column's kind. Null / empty → "—". */
export function formatCell(column: ReportColumn, value: ReportCell): ReactNode {
  if (value === null || value === undefined || value === '') return <span className="text-slate-400">—</span>;
  const n = asNumber(value);
  switch (column.kind) {
    case 'number':
      return n === null ? String(value) : formatNumber(n);
    case 'money':
      return n === null ? String(value) : formatMoney(n);
    case 'percent':
      return n === null ? String(value) : formatPercent(n);
    case 'duration':
      return n === null ? String(value) : formatDuration(n);
    case 'date':
      return formatReportDay(String(value));
    case 'datetime':
      return formatIstDateTime(String(value));
    case 'boolean':
      return value === true || value === 'true' ? 'Yes' : 'No';
    case 'status': {
      const raw = String(value);
      return <Badge tone={statusTone(raw)}>{column.labels?.[raw] ?? raw}</Badge>;
    }
    default:
      return String(value);
  }
}

/** Right-aligned columns (figures). */
export const isNumericColumn = (c: ReportColumn) =>
  c.kind === 'number' || c.kind === 'money' || c.kind === 'percent' || c.kind === 'duration';

export function formatSummaryValue(item: ReportSummaryItem): string {
  if (item.kind === 'money') return formatMoney(item.value);
  if (item.kind === 'percent') return formatPercent(item.value);
  return formatNumber(item.value);
}

export const EXPORT_STATUS_TONE: Record<ReportExportStatus, BadgeTone> = {
  QUEUED: 'gray',
  PROCESSING: 'blue',
  READY: 'green',
  FAILED: 'red',
  EXPIRED: 'gray',
};

// ── Filters ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Filter kinds whose choices come from `reportsApi.options()`. */
export const OPTION_KINDS: ReportFilterKind[] = ['tier', 'designation', 'crop', 'product', 'master'];
export const needsOptions = (types: ReportTypeInfo[]) => types.some((t) => t.filters.some((f) => OPTION_KINDS.includes(f.kind)));

/**
 * The filter card's starting values: a required date range = the current IST month (1st → today); an optional one
 * empty; a select with a default preselected; everything else empty (= all).
 */
export function initialValues(info: ReportTypeInfo): FilterValues {
  const out: FilterValues = {};
  if (info.date) {
    out.from = info.date.required ? istMonthStart() : '';
    out.to = info.date.required ? istToday() : '';
  }
  for (const f of info.filters) {
    out[f.key] = f.kind === 'select' ? (f.defaultValue ?? (f.required ? (f.options?.[0]?.value ?? '') : '')) : '';
  }
  return out;
}

/** Client-side checks before View / Download (the server checks again). */
export function validateValues(info: ReportTypeInfo, v: FilterValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!info.date) return errors;
  const from = v.from || '';
  const to = v.to || '';
  if (info.date.required && (!from || !to)) errors.from = DATE_REQUIRED_MESSAGE;
  else if (from && to && from > to) errors.to = END_BEFORE_START_MESSAGE;
  else if (from && to && info.maxRangeMonths && to > addMonths(from, info.maxRangeMonths)) errors.to = maxRangeMessage(info.maxRangeMonths);
  return errors;
}

/** The query / export filters: dates (when the report has a range) and the non-empty filter values. */
export function queryOf(info: ReportTypeInfo, v: FilterValues): FilterValues {
  const out: FilterValues = {};
  if (info.date) {
    if (v.from) out.from = v.from;
    if (v.to) out.to = v.to;
  }
  for (const f of info.filters) if (v[f.key]) out[f.key] = v[f.key]!;
  return out;
}

/** Name of a value chosen in an options-backed filter. */
function optionName(def: ReportFilterDef, value: string, options: ReportOptions | null): string | null {
  const list =
    def.kind === 'tier'
      ? options?.tiers
      : def.kind === 'designation'
        ? options?.designations
        : def.kind === 'crop'
          ? options?.crops
          : def.kind === 'product'
            ? options?.products
            : def.kind === 'master' && def.master
              ? options?.masters?.[def.master]
              : undefined;
  return list?.find((o) => o.id === value)?.name ?? null;
}

/** Human "Label: value" lines of the applied filters (print header). `parties` = names chosen in the pickers. */
export function describeFilters(info: ReportTypeInfo, v: FilterValues, options: ReportOptions | null, parties: Record<string, string>) {
  const out: string[] = [];
  for (const f of info.filters) {
    const value = v[f.key];
    if (!value) continue;
    let text: string;
    if (f.kind === 'select') text = f.options?.find((o) => o.value === value)?.label ?? value;
    else if (f.kind === 'multi')
      text = value
        .split(',')
        .map((x) => f.options?.find((o) => o.value === x)?.label ?? x)
        .join(', ');
    else if (f.kind === 'location') text = 'Chosen location';
    else if (f.kind === 'officer' || f.kind === 'distributor') text = parties[f.key] ?? `Chosen ${f.kind}`;
    else text = optionName(f, value, options) ?? 'Chosen value';
    out.push(`${f.label}: ${text}`);
  }
  return out;
}

/**
 * Field messages of a 422 keyed by filter key: `query.<key>` (view), `body.filters.<key>` (export) and `body.<key>`.
 * Returns the mapped fields plus the messages that matched no field of this report.
 */
export function serverFieldErrors(err: ApiError, info: ReportTypeInfo): { fields: FieldErrors; other: string[] } {
  const known = new Set(['from', 'to', ...info.filters.map((f) => f.key)]);
  const fields: FieldErrors = {};
  const other: string[] = [];
  for (const [path, message] of Object.entries(err.fieldErrors)) {
    const key = path.replace(/^(query|body\.filters|body)\./, '');
    if (known.has(key)) fields[key] ??= message;
    else other.push(message);
  }
  return { fields, other };
}

const OPTION_PLACEHOLDER: Partial<Record<ReportFilterKind, string>> = {
  tier: 'All roles',
  designation: 'All positions',
  crop: 'All crops',
  product: 'All products',
};

/** One filter of the card, rendered by its kind. */
export function FilterField({
  def,
  value,
  onChange,
  options,
  error,
  partyLabel,
  canLocations,
  locationKey,
}: {
  def: ReportFilterDef;
  value: string;
  /** `label` = the chosen officer / distributor's name (pickers only). */
  onChange: (value: string, label?: string) => void;
  options: ReportOptions | null;
  error?: string;
  partyLabel?: string;
  /** The user holds locations:list (the location filter is hidden otherwise). */
  canLocations: boolean;
  /** Bumped to remount (reset) the location selects. */
  locationKey: number;
}): ReactNode {
  const errorText = error ? (
    <p className="mt-1 text-xs text-red-600" role="alert">
      {error}
    </p>
  ) : null;
  const wrap = (field: ReactNode, wide = false) => (
    <div className={cn('min-w-0', wide && 'sm:col-span-2 lg:col-span-3')} data-filter={def.key}>
      <span className="mb-1 block text-sm font-medium text-slate-700" id={`report-filter-${def.key}`}>
        {def.label}
      </span>
      {field}
      {errorText}
    </div>
  );

  switch (def.kind) {
    case 'location':
      if (!canLocations) return null;
      // Remounted (cleared) by Reset through `locationKey`.
      return wrap(<LocationFilter key={locationKey} active={false} onChange={(id) => onChange(id)} />, true);
    case 'officer':
    case 'distributor':
      return wrap(<PartyPicker kind={def.kind} label={def.label} value={value} valueLabel={partyLabel} onChange={onChange} />);
    case 'select': {
      const opts = def.options ?? [];
      return wrap(
        <Select
          aria-labelledby={`report-filter-${def.key}`}
          placeholder={def.required ? undefined : 'All'}
          options={opts}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />,
      );
    }
    case 'multi': {
      const opts = def.options ?? [];
      const values = opts.map((o) => o.value);
      const labels = Object.fromEntries(opts.map((o) => [o.value, o.label])) as Record<string, string>;
      const set = new Set(value ? value.split(',') : []);
      return wrap(
        <MultiToggle
          label={def.label}
          values={values}
          labels={labels}
          selected={values.filter((x) => set.has(x))}
          onChange={(next) => onChange(next.join(','))}
        />,
        true,
      );
    }
    default: {
      const list =
        def.kind === 'tier'
          ? options?.tiers
          : def.kind === 'designation'
            ? options?.designations
            : def.kind === 'crop'
              ? options?.crops
              : def.kind === 'product'
                ? options?.products
                : def.master
                  ? options?.masters?.[def.master]
                  : undefined;
      const items = (list ?? []).map((o) => {
        const name = 'code' in o && o.code ? `${o.name} (${o.code})` : o.name;
        return { value: o.id, label: o.isActive ? name : `${name} (inactive)` };
      });
      // Keep a chosen value selectable while the options load.
      if (value && !items.some((o) => o.value === value)) items.push({ value, label: 'Chosen value' });
      return wrap(
        <Select
          searchable
          aria-labelledby={`report-filter-${def.key}`}
          aria-label={def.label}
          placeholder={OPTION_PLACEHOLDER[def.kind] ?? 'All'}
          options={items}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />,
      );
    }
  }
}

// ── Officer / Distributor picker ────────────────────────────────────────────────────────────────────────────────

const partyLabelOf = (p: ReportPartyRef) => `${p.name} (${p.code})`;

/**
 * Searchable Officer / Distributor filter (combobox) over `reportsApi.lookup` (≤ 20 by name; any status), debounced
 * 300 ms. Keyboard: typing searches, ArrowDown / ArrowUp move, Enter picks, Escape closes. The × clears the choice.
 */
export function PartyPicker({
  kind,
  label,
  value,
  valueLabel,
  onChange,
}: {
  kind: 'officer' | 'distributor';
  label: string;
  value: string;
  valueLabel?: string;
  onChange: (id: string, label?: string) => void;
}) {
  const listId = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<ReportPartyRef[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const search = text.trim();
  const selectedLabel = value ? (valueLabel ?? `Chosen ${kind}`) : '';

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const r = await reportsApi.lookup({ kind, ...(search ? { search } : {}) }, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResults(r);
        setActive(-1);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(toApiError(err).message);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, search, kind]);

  function close() {
    setOpen(false);
    setText('');
    setActive(-1);
  }
  function choose(p: ReportPartyRef) {
    onChange(p.id, partyLabelOf(p));
    close();
  }
  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && active >= 0 && results[active]) {
        e.preventDefault();
        choose(results[active]);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  }
  const optionId = (i: number) => `${listId}-option-${i}`;
  const all = kind === 'officer' ? 'All officers' : 'All distributors';

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        type="text"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        maxLength={100}
        value={open ? text : selectedLabel}
        placeholder={selectedLabel || all}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-9 text-sm outline-none placeholder:text-slate-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
      {value && !open && (
        <button
          type="button"
          onClick={() => onChange('')}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
          aria-label={`Clear ${label.toLowerCase()}`}
        >
          <X className="size-4" />
        </button>
      )}
      {open && (
        <div
          className="absolute left-0 z-30 mt-1 w-full min-w-64 rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200"
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul id={listId} role="listbox" aria-label={label} className="max-h-72 overflow-y-auto">
            {results.map((p, i) => (
              <li
                key={p.id}
                id={optionId(i)}
                role="option"
                aria-selected={p.id === value}
                onClick={() => choose(p)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'cursor-pointer px-3 py-1.5 text-sm text-slate-800',
                  i === active && 'bg-brand-50',
                  p.id === value && 'font-semibold',
                )}
              >
                {partyLabelOf(p)}
                {p.detail && <span className="text-xs text-slate-500"> · {p.detail}</span>}
              </li>
            ))}
          </ul>
          {loading ? (
            <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500" role="status">
              <Spinner /> Searching…
            </p>
          ) : error ? (
            <p className="px-3 py-1.5 text-xs text-red-600" role="alert">
              {error}
            </p>
          ) : !results.length ? (
            <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
              {kind === 'officer' ? 'No officers found.' : 'No distributors found.'}
            </p>
          ) : (
            results.length >= 20 && (
              <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
                Showing the first 20. Type a name, code or mobile to narrow the list.
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}

// ── Print ───────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * "Print / Save as PDF" of the on-screen report: hides the sidebar, the top bar and everything marked
 * `print:hidden` (type list, filters, buttons, downloads, paging), and lets the page flow over several sheets.
 */
export function ReportPrintStyles() {
  return (
    <style media="print">{`
      aside, header { display: none !important; }
      .h-screen { height: auto !important; overflow: visible !important; display: block !important; }
      main { overflow: visible !important; padding: 0 !important; }
      table { font-size: 11px; }
      tr { break-inside: avoid; }
      @page { margin: 12mm; }
    `}</style>
  );
}
