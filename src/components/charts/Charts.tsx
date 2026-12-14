import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { cn } from '@/lib/cn';

/*
 * Dashboard chart kit: one visual standard for every chart in the admin panel.
 *
 * Colour (dataviz method, validated palette):
 *  - Categorical parts (tiers, methods, districts…): CATEGORICAL in fixed slot order, never cycled; a 9th part folds
 *    into "Other". The order is the colour-blind-safety mechanism (adjacent CVD ΔE ≥ 8), so never re-order it.
 *  - States (active / pending / missed…): STATUS colours, always shown with their label (never colour alone).
 *  - One measure over time or a ranked list: a single hue (brand green by default).
 * Marks: thin columns (≤ 28px) with a 4px rounded data end and a square baseline; 2px surface gap between donut
 * slices; recessive hairline grid; text always in slate inks, never in the series colour.
 * Interaction: every mark has a hover/focus tooltip on a hit target larger than the mark; every chart has a
 * table view (button) and an sr-only list for screen readers.
 */

export const CATEGORICAL = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'] as const;

export const STATUS = {
  good: '#0aac23',
  info: '#257de0',
  warning: '#fbb315',
  serious: '#f18a59',
  critical: '#dc3c3d',
  neutral: '#b4b4b4',
} as const;
export type StatusTone = keyof typeof STATUS;

export const BRAND = '#01a75b';
export const ACCENT = '#f58635';

const INK = { primary: '#0f172a', secondary: '#64748b', grid: '#e7e7e7', axis: '#c2c2c2' };

const nf = new Intl.NumberFormat('en-IN');
const compactNf = new Intl.NumberFormat('en-IN', { notation: 'compact' });
export const fmtNum = (n: number) => nf.format(n);
const pct = (part: number, total: number) => (total > 0 ? `${((part / total) * 100).toFixed(part / total < 0.1 ? 1 : 0)}%` : '0%');

/** Rounded axis ticks: 0 plus 3–5 clean steps (1, 2, 5 × 10ⁿ). */
export function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
  return ticks;
}

function useWidth(min = 240, initial = 560) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(initial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(min, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [min]);
  return [ref, width] as const;
}

/** "Show table" / "Show chart" switch shown at the top-right of every chart. */
function TableToggle({ table, onToggle }: { table: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} className="text-xs font-medium text-brand-700 hover:underline" aria-pressed={table}>
      {table ? 'Show chart' : 'Show table'}
    </button>
  );
}

function Tooltip({ x, y, children, alignRight }: { x: number; y: number; children: ReactNode; alignRight?: boolean }) {
  return (
    <div
      className={cn(
        'pointer-events-none absolute z-20 rounded-lg bg-white px-3 py-2 text-xs whitespace-nowrap shadow-lg ring-1 ring-black/10',
        alignRight && '-translate-x-full',
      )}
      style={{ left: x, top: y }}
      role="status"
    >
      {children}
    </div>
  );
}

function SimpleTable({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="max-h-64 overflow-y-auto rounded-lg ring-1 ring-slate-200">
      <table className="w-full text-sm tabular-nums">
        <thead className="sticky top-0 bg-slate-50 text-left text-xs tracking-wide text-slate-500 uppercase">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={cn('px-3 py-2 font-medium', i > 0 && 'text-right')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className={cn('px-3 py-1.5', j === 0 ? 'text-slate-700' : 'text-right')}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Donut / pie ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface Slice {
  key: string;
  label: string;
  value: number;
  /** A STATUS / CATEGORICAL colour; defaults to the next categorical slot. */
  color?: string;
  /** Shown instead of the number (e.g. money). */
  display?: string;
  /** Small grey text after the label in the legend, e.g. "12 payments". */
  sub?: string;
  /** The pre-filtered list for this part. */
  to?: string;
}

function arcPath(cx: number, cy: number, R: number, r: number, a0: number, a1: number) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const pt = (rad: number, a: number) => `${(cx + rad * Math.cos(a)).toFixed(3)},${(cy + rad * Math.sin(a)).toFixed(3)}`;
  if (r <= 0) return `M${cx},${cy}L${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}Z`;
  return `M${pt(R, a0)}A${R},${R} 0 ${large} 1 ${pt(R, a1)}L${pt(r, a1)}A${r},${r} 0 ${large} 0 ${pt(r, a0)}Z`;
}

/** Fold parts beyond the eighth into "Other" (a 9th hue is never generated). */
function foldSlices(slices: Slice[]): Slice[] {
  const colored = slices.map((s, i) => ({ ...s, color: s.color ?? CATEGORICAL[i % CATEGORICAL.length] }));
  if (colored.length <= CATEGORICAL.length) return colored;
  const head = colored.slice(0, CATEGORICAL.length - 1);
  const rest = colored.slice(CATEGORICAL.length - 1);
  return [
    ...head,
    { key: '__other', label: `Other (${rest.length})`, value: rest.reduce((s, x) => s + x.value, 0), color: STATUS.neutral },
  ];
}

/**
 * Part-to-whole: a donut (or a full pie with `variant="pie"`) with the total in the centre and a legend that carries
 * every part's value and share. Use for 2–8 parts of one whole; more parts fold into "Other".
 */
export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  title,
  variant = 'donut',
  size = 148,
  empty = 'Nothing to show yet.',
  legendPosition = 'right',
}: {
  slices: Slice[];
  /** Big centre text; defaults to the total. */
  centerValue?: string;
  centerLabel?: string;
  /** Used for the accessible name. */
  title: string;
  variant?: 'donut' | 'pie';
  size?: number;
  empty?: string;
  legendPosition?: 'right' | 'bottom';
}) {
  const parts = useMemo(() => foldSlices(slices), [slices]);
  const total = parts.reduce((s, p) => s + Math.max(0, p.value), 0);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const R = size / 2 - 2;
  const r = variant === 'pie' ? 0 : R * 0.62;
  const c = size / 2;
  const nonZero = parts.filter((p) => p.value > 0);

  let angle = -Math.PI / 2;
  const arcs = parts.map((p) => {
    const sweep = total > 0 ? (Math.max(0, p.value) / total) * Math.PI * 2 : 0;
    const a0 = angle;
    angle += sweep;
    return { a0, a1: angle };
  });
  const hovered = hover !== null ? parts[hover] : null;
  const centre = centerValue ?? fmtNum(total);
  /** The table's Total row: the centre text only when it is the same kind of number as the parts (e.g. money). */
  const totalDisplay = parts.every((p) => p.display !== undefined) ? centerValue : undefined;

  if (total === 0)
    return (
      <div className="flex items-center gap-4">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="shrink-0">
          <circle cx={c} cy={c} r={(R + r) / 2} fill="none" stroke="#eef2f6" strokeWidth={variant === 'pie' ? R : R - r} />
        </svg>
        <p className="text-sm text-slate-500">{empty}</p>
      </div>
    );

  return (
    <div>
      <div className="mb-1 flex justify-end">
        <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <SimpleTable
          head={[title, 'Value', 'Share']}
          rows={[
            ...parts.map((p) => [p.label, p.display ?? fmtNum(p.value), pct(p.value, total)]),
            [<strong key="t">Total</strong>, <strong key="v">{totalDisplay ?? fmtNum(total)}</strong>, '100%'],
          ]}
        />
      ) : (
        <div className={cn('flex gap-5', legendPosition === 'right' ? 'flex-wrap items-center' : 'flex-col items-center')}>
          <div className="relative shrink-0" onPointerLeave={() => setHover(null)}>
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              role="img"
              aria-label={`${title}: ${centre} ${centerLabel ?? 'total'}`}
            >
              {nonZero.length === 1 ? (
                <circle
                  cx={c}
                  cy={c}
                  r={variant === 'pie' ? R / 2 : (R + r) / 2}
                  fill="none"
                  stroke={nonZero[0]!.color}
                  strokeWidth={variant === 'pie' ? R : R - r}
                  data-testid="donut-slice"
                  onPointerEnter={() => setHover(parts.indexOf(nonZero[0]!))}
                />
              ) : (
                parts.map((p, i) =>
                  p.value > 0 ? (
                    <path
                      key={p.key}
                      d={arcPath(c, c, hover === i ? R + 1.5 : R, r, arcs[i]!.a0, arcs[i]!.a1)}
                      fill={p.color}
                      stroke="#ffffff"
                      strokeWidth={2}
                      strokeLinejoin="round"
                      opacity={hover === null || hover === i ? 1 : 0.45}
                      tabIndex={0}
                      role="graphics-symbol"
                      aria-label={`${p.label}: ${p.display ?? fmtNum(p.value)} (${pct(p.value, total)})`}
                      onPointerEnter={() => setHover(i)}
                      onFocus={() => setHover(i)}
                      onBlur={() => setHover(null)}
                      className="cursor-default transition-opacity outline-none"
                      data-testid="donut-slice"
                    />
                  ) : null,
                )
              )}
              {variant === 'donut' && (
                <>
                  <text
                    x={c}
                    y={c - (centerLabel ? 6 : 0)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={INK.primary}
                    fontSize={size > 130 ? 22 : 18}
                    fontWeight={600}
                  >
                    {hovered ? pct(hovered.value, total) : centre}
                  </text>
                  {centerLabel && (
                    <text x={c} y={c + 14} textAnchor="middle" dominantBaseline="central" fill={INK.secondary} fontSize={11}>
                      {hovered ? hovered.label : centerLabel}
                    </text>
                  )}
                </>
              )}
            </svg>
            {hovered && variant === 'pie' && (
              <Tooltip x={size + 6} y={8}>
                <div className="font-medium text-slate-500">{hovered.label}</div>
                <div className="font-semibold text-slate-900 tabular-nums">
                  {hovered.display ?? fmtNum(hovered.value)} · {pct(hovered.value, total)}
                </div>
              </Tooltip>
            )}
          </div>
          <ul className={cn('min-w-0 flex-1 space-y-1.5 text-sm', legendPosition === 'bottom' && 'w-full')} aria-label="Legend">
            {parts.map((p, i) => (
              <li
                key={p.key}
                className={cn('flex items-center gap-2 rounded-md px-1.5 py-0.5', hover === i && 'bg-slate-50')}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                data-testid="donut-legend"
              >
                <span className="size-2.5 shrink-0 rounded-sm" style={{ background: p.color }} aria-hidden />
                {p.to ? (
                  <Link to={p.to} className="min-w-0 flex-1 truncate font-medium text-brand-700 hover:underline">
                    {p.label}
                  </Link>
                ) : (
                  <span className="min-w-0 flex-1 truncate text-slate-600">{p.label}</span>
                )}
                {p.sub && <span className="shrink-0 text-xs text-slate-500">{p.sub}</span>}
                <span className="font-semibold text-slate-900 tabular-nums">{p.display ?? fmtNum(p.value)}</span>
                <span className="w-11 text-right text-xs text-slate-500 tabular-nums">{pct(p.value, total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Columns (one measure over time or across a few items) ─────────────────────────────────────────────────────

export interface ColumnPoint {
  key: string;
  /** Short axis label. */
  label: string;
  /** Tooltip heading (defaults to label). */
  fullLabel?: string;
  value: number;
  /** Shown instead of the number (e.g. money). */
  display?: string;
  /** Extra tooltip line, e.g. "12 sales". */
  note?: string;
}

/**
 * Vertical columns with a y-axis of clean ticks, a hairline grid and a tooltip per column. One series, one hue.
 */
export function ColumnChart({
  points,
  title,
  valueLabel,
  color = BRAND,
  height = 200,
  tickFormat,
  testId,
}: {
  points: ColumnPoint[];
  title: string;
  /** Name of the measure, e.g. "Registrations". */
  valueLabel: string;
  color?: string;
  height?: number;
  tickFormat?: (v: number) => string;
  /** data-testid on every column (tests). */
  testId?: string;
}) {
  const [wrap, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(0, ...points.map((p) => p.value));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const fmtTick = tickFormat ?? ((v: number) => (top >= 10000 ? compactNf.format(v) : nf.format(v)));
  const PAD = { top: 10, right: 8, bottom: 26, left: Math.max(34, fmtTick(top).length * 7 + 12) };
  const plotW = width - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, points.length);
  const barW = Math.max(2, Math.min(28, band * 0.62));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotW / 56))));
  const total = points.reduce((s, p) => s + p.value, 0);
  const hovered = hover !== null ? points[hover] : null;
  const hoverX = hover !== null ? PAD.left + band * (hover + 0.5) : 0;
  const tipLeft = hoverX > width / 2;

  return (
    <div>
      <div className="mb-1 flex justify-end">
        <TableToggle table={table} onToggle={() => setTable((t) => !t)} />
      </div>
      {table ? (
        <SimpleTable head={['Period', valueLabel]} rows={points.map((p) => [p.fullLabel ?? p.label, p.display ?? fmtNum(p.value)])} />
      ) : (
        <div ref={wrap} className="relative" onPointerLeave={() => setHover(null)}>
          <svg width={width} height={height} role="img" aria-label={`${title}: ${fmtNum(total)} in total`}>
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={t === 0 ? INK.axis : INK.grid}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK.secondary} className="tabular-nums">
                  {fmtTick(t)}
                </text>
              </g>
            ))}
            {points.map((p, i) => {
              const cx = PAD.left + band * (i + 0.5);
              const h = (p.value / top) * plotH;
              const hh = p.value > 0 ? Math.max(2, h) : 0;
              const active = hover === i;
              return (
                <g key={p.key}>
                  {hh > 0 && (
                    <path
                      d={topRounded(cx - barW / 2, y(0) - hh, barW, hh, Math.min(4, barW / 2, hh))}
                      fill={color}
                      opacity={hover === null || active ? 1 : 0.5}
                      data-testid={testId}
                    />
                  )}
                  {hh === 0 && testId && <path d="" data-testid={testId} />}
                  {i % labelEvery === 0 && (
                    <text x={cx} y={height - 8} textAnchor="middle" fontSize={11} fill={INK.secondary}>
                      {p.label}
                    </text>
                  )}
                  <rect
                    x={PAD.left + band * i}
                    y={PAD.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    role="graphics-symbol"
                    aria-label={`${p.fullLabel ?? p.label}: ${p.display ?? fmtNum(p.value)}${p.note ? `, ${p.note}` : ''}`}
                    onPointerEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    className="outline-none"
                  />
                </g>
              );
            })}
          </svg>
          {hovered && (
            <Tooltip x={tipLeft ? hoverX - barW / 2 - 10 : hoverX + barW / 2 + 10} y={4} alignRight={tipLeft}>
              <div className="mb-0.5 font-medium text-slate-500">{hovered.fullLabel ?? hovered.label}</div>
              <div className="flex items-center gap-2">
                <span className="h-0.5 w-3 rounded" style={{ background: color }} aria-hidden />
                <span className="font-semibold text-slate-900 tabular-nums">{hovered.display ?? fmtNum(hovered.value)}</span>
                <span className="text-slate-500">{valueLabel.toLowerCase()}</span>
              </div>
              {hovered.note && <div className="mt-0.5 text-slate-500">{hovered.note}</div>}
            </Tooltip>
          )}
        </div>
      )}
    </div>
  );
}

/** A rectangle with only its top corners rounded (data end rounded, baseline end square). */
function topRounded(x: number, y: number, w: number, h: number, r: number) {
  if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// ── Horizontal ranked bars ──────────────────────────────────────────────────────────────────────────────────────

export interface RankRow {
  /** Shown rank (ties share a rank); defaults to the position. */
  rank?: number;
  key: string;
  label: ReactNode;
  value: number;
  display?: string;
  sub?: string;
  to?: string;
  color?: string;
}

/**
 * A ranked list as horizontal bars (largest = full width), value labelled at the end. Use for "top N" lists and for
 * comparing a handful of categories. One hue unless a row sets its own colour.
 */
export function RankedBars({
  rows,
  color = BRAND,
  empty = 'Nothing to show yet.',
  testId,
}: {
  rows: RankRow[];
  color?: string;
  empty?: string;
  testId?: string;
}) {
  const [hover, setHover] = useState<string | null>(null);
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ol className="space-y-2.5" onPointerLeave={() => setHover(null)}>
      {rows.map((r, i) => (
        <li key={r.key} onPointerEnter={() => setHover(r.key)} data-testid={testId}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="flex min-w-0 items-baseline gap-2 truncate">
              <span className="w-4 shrink-0 text-right text-xs text-slate-400 tabular-nums">{r.rank ?? i + 1}</span>
              {r.to ? (
                <Link to={r.to} className="truncate font-medium text-brand-700 hover:underline">
                  {r.label}
                </Link>
              ) : (
                <span className="truncate text-slate-700">{r.label}</span>
              )}
              {r.sub && <span className="shrink-0 text-xs text-slate-500">{r.sub}</span>}
            </span>
            <span className="shrink-0 font-semibold text-slate-900 tabular-nums">{r.display ?? fmtNum(r.value)}</span>
          </div>
          <div className="mt-1 ml-6 h-2 rounded-full bg-slate-100" aria-hidden>
            <div
              className="h-2 rounded-full transition-opacity"
              style={{
                width: `${(Math.max(0, r.value) / max) * 100}%`,
                background: r.color ?? color,
                opacity: hover === null || hover === r.key ? 1 : 0.5,
              }}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

// ── One 100% bar (a status split, compact) ──────────────────────────────────────────────────────────────────────

/** A single 100% stacked bar with a legend, for a status split inside a small card (2–5 states). */
export function SplitBar({ parts, title }: { parts: Slice[]; title: string }) {
  const colored = foldSlices(parts);
  const total = colored.reduce((s, p) => s + Math.max(0, p.value), 0);
  return (
    <div>
      <div
        className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100"
        role="img"
        aria-label={`${title}: ${colored.map((p) => `${p.label} ${p.value}`).join(', ')}`}
      >
        {total > 0 &&
          colored
            .filter((p) => p.value > 0)
            .map((p) => (
              <div
                key={p.key}
                style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
                title={`${p.label}: ${p.display ?? fmtNum(p.value)} (${pct(p.value, total)})`}
                data-testid="split-segment"
              />
            ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Legend">
        {colored.map((p) => (
          <li key={p.key} className="flex items-center gap-1.5">
            <span className="size-2 rounded-sm" style={{ background: p.color }} aria-hidden />
            {p.to ? (
              <Link to={p.to} className="text-brand-700 hover:underline">
                {p.label}
              </Link>
            ) : (
              <span className="text-slate-600">{p.label}</span>
            )}
            <span className="font-semibold text-slate-900 tabular-nums">{p.display ?? fmtNum(p.value)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
