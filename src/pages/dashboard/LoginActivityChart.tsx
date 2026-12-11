import { useEffect, useMemo, useRef, useState } from 'react';
import type { LoginActivityDay } from '@/api/audit.api';

/*
 * Stacked columns: one per day, successful (categorical slot 1, blue) below failed (slot 2, orange).
 * Palette validated with the dataviz validator: adjacent CVD ΔE 26.6, normal-vision ΔE 35.2.
 * Orange is 2.88:1 on white, so the table view is always available (the "relief" rule).
 * Marks: columns capped at 24px, 4px rounded top on the top segment only, square at the baseline,
 * a 2px surface gap between the two segments. Every column (both segments plus the air around
 * them) is one hover/focus target with a tooltip listing every series for that day.
 */
const SERIES = [
  { key: 'successful', label: 'Successful', color: '#257de0' },
  { key: 'failed', label: 'Failed', color: '#f47230' },
] as const;

const HEIGHT = 220;
const PAD = { top: 12, right: 8, bottom: 26, left: 40 };
const GAP = 2;

/** Rounded axis ticks: 0 plus 3–5 clean steps (1, 2, 5 × 10ⁿ). */
function niceTicks(max: number): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const top = Math.max(step, Math.ceil(max / step) * step);
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v));
  return ticks;
}

const nf = new Intl.NumberFormat();
const compact = new Intl.NumberFormat(undefined, { notation: 'compact' });
const tick = (v: number, top: number) => (top >= 10000 ? compact.format(v) : nf.format(v));

/** "2026-12-07" is a calendar day already in the user's time zone: format it without shifting. */
const dayLabel = (d: string, opts: Intl.DateTimeFormatOptions) => new Date(`${d}T00:00:00`).toLocaleDateString(undefined, opts);

export function LoginActivityChart({ days }: { days: LoginActivityDay[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, Math.floor(e!.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const totals = useMemo(
    () => days.reduce((t, d) => ({ successful: t.successful + d.successful, failed: t.failed + d.failed }), { successful: 0, failed: 0 }),
    [days],
  );
  const max = Math.max(0, ...days.map((d) => d.successful + d.failed));
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1]!;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / Math.max(1, days.length);
  const barW = Math.max(2, Math.min(24, band * 0.7));
  const y = (v: number) => PAD.top + plotH - (v / top) * plotH;
  const labelEvery = Math.max(1, Math.ceil(days.length / Math.max(2, Math.floor(plotW / 64))));

  const hovered = hover !== null ? days[hover] : null;
  // The tooltip sits beside the hovered column (never on top of it): right of it in the left
  // half of the plot, left of it in the right half.
  const hoverX = hover !== null ? PAD.left + band * (hover + 0.5) : 0;
  const tipOnLeft = hoverX > width / 2;
  const tipOffset = barW / 2 + 10;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
        {/* Legend: always shown for two series; it also carries the period totals. */}
        <ul className="flex flex-wrap gap-x-5 gap-y-1" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-2 text-slate-600">
              <span className="size-2.5 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
              <span className="font-semibold text-slate-900">{nf.format(totals[s.key])}</span>
            </li>
          ))}
        </ul>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="text-xs font-medium text-brand-700 hover:underline"
          aria-pressed={table}
        >
          {table ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {table ? (
        <div className="max-h-64 overflow-y-auto rounded-lg ring-1 ring-slate-200">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Day</th>
                <th className="px-3 py-2 text-right font-medium">Successful</th>
                <th className="px-3 py-2 text-right font-medium">Failed</th>
                <th className="px-3 py-2 text-right font-medium">Unique users</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...days].reverse().map((d) => (
                <tr key={d.date}>
                  <td className="px-3 py-1.5 text-slate-700">{dayLabel(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</td>
                  <td className="px-3 py-1.5 text-right">{nf.format(d.successful)}</td>
                  <td className="px-3 py-1.5 text-right">{nf.format(d.failed)}</td>
                  <td className="px-3 py-1.5 text-right">{nf.format(d.uniqueUsers)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div ref={wrap} className="relative" onPointerLeave={() => setHover(null)}>
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={`Sign-ins per day: ${nf.format(totals.successful)} successful and ${nf.format(totals.failed)} failed in ${days.length} days`}
          >
            {/* Recessive hairline grid; the zero line is the baseline. */}
            {ticks.map((t) => (
              <g key={t}>
                <line
                  x1={PAD.left}
                  x2={width - PAD.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke={t === 0 ? '#c2c2c2' : '#e7e7e7'}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill="#666666" className="tabular-nums">
                  {tick(t, top)}
                </text>
              </g>
            ))}

            {days.map((d, i) => {
              const cx = PAD.left + band * (i + 0.5);
              const x = cx - barW / 2;
              const okH = (d.successful / top) * plotH;
              const failH = (d.failed / top) * plotH;
              const baseY = y(0);
              // The gap only exists when both segments are drawn.
              const gap = okH > 0 && failH > 0 ? GAP : 0;
              const failTop = baseY - okH - gap - failH;
              const r = Math.min(4, barW / 2);
              const active = hover === i;
              return (
                <g key={d.date}>
                  {okH > 0 && (
                    <path
                      d={segmentPath(x, baseY - okH, barW, okH, failH > 0 ? 0 : Math.min(r, okH))}
                      fill={SERIES[0].color}
                      opacity={hover === null || active ? 1 : 0.55}
                    />
                  )}
                  {failH > 0 && (
                    <path
                      d={segmentPath(x, failTop, barW, Math.max(0, failH), Math.min(r, failH))}
                      fill={SERIES[1].color}
                      opacity={hover === null || active ? 1 : 0.55}
                    />
                  )}
                  {i % labelEvery === 0 && (
                    <text x={cx} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill="#666666">
                      {dayLabel(d.date, { month: 'short', day: 'numeric' })}
                    </text>
                  )}
                  {/* Hit target: the whole band, full height (bigger than the mark). */}
                  <rect
                    x={PAD.left + band * i}
                    y={PAD.top}
                    width={band}
                    height={plotH}
                    fill="transparent"
                    tabIndex={0}
                    role="graphics-symbol"
                    aria-label={`${dayLabel(d.date, { weekday: 'long', month: 'long', day: 'numeric' })}: ${d.successful} successful, ${d.failed} failed, ${d.uniqueUsers} unique users`}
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
            <div
              className={`pointer-events-none absolute top-2 z-10 whitespace-nowrap rounded-lg ${tipOnLeft ? '-translate-x-full' : ''} bg-white px-3 py-2 text-xs shadow-lg ring-1 ring-black/10`}
              style={{ left: tipOnLeft ? hoverX - tipOffset : hoverX + tipOffset }}
              role="status"
            >
              <div className="mb-1 font-medium text-slate-500">
                {dayLabel(hovered.date, { weekday: 'short', month: 'short', day: 'numeric' })}
              </div>
              {SERIES.map((s) => (
                <div key={s.key} className="flex items-center gap-2">
                  <span className="h-0.5 w-3 rounded" style={{ background: s.color }} aria-hidden />
                  <span className="font-semibold tabular-nums text-slate-900">{nf.format(hovered[s.key])}</span>
                  <span className="text-slate-500">{s.label.toLowerCase()}</span>
                </div>
              ))}
              <div className="mt-1 border-t border-slate-100 pt-1 text-slate-500">
                <span className="font-semibold tabular-nums text-slate-900">{nf.format(hovered.uniqueUsers)}</span> unique users
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A rectangle with only its top corners rounded by `r` (data end rounded, baseline end square). */
function segmentPath(x: number, y: number, w: number, h: number, r: number) {
  if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
