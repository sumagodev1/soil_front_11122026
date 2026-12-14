import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import type { EnquiryRef, FarmerRef } from '@/api/visits.api';
import { Badge } from '@/components/common/Badge';
import { Select } from '@/components/common/Select';
import { toast } from '@/components/feedback/toast';
import { cn } from '@/lib/cn';
import { addDays } from '@/pages/profiles/farmer/farmerParts';
import { istToday } from './taskParts';

/**
 * Shared bits of the Officer Visits, Farmer Enquiries and Weekly Distributor Reports screens (Admin Panel A11, A12, A14;
 * build step 18b, FE-2). The frozen helpers of both engineers are in visitParts.tsx.
 */

/**
 * Like useOpenParam (support/ticketParts) for any query parameter (`?assigned=<id>`): the record named by the link opens
 * on load or when the link is followed again; closing removes the parameter. Without the view permission a toast says so
 * and the parameter is removed (replace).
 */
export function useParamOpen(name: string, canView: boolean, deniedMessage: string) {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get(name);
  const [openId, setOpenId] = useState<string | null>(canView ? fromUrl : null);
  /** The refused link already announced (StrictMode runs effects twice). */
  const refused = useRef<string | null>(null);
  const dropParam = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(name);
          return next;
        },
        { replace: true },
      ),
    [setParams, name],
  );
  useEffect(() => {
    if (!fromUrl) {
      refused.current = null;
      return;
    }
    if (canView) {
      setOpenId(fromUrl);
      return;
    }
    if (refused.current !== fromUrl) {
      refused.current = fromUrl;
      toast.error(deniedMessage);
    }
    dropParam();
  }, [fromUrl, canView, deniedMessage, dropParam]);
  const close = useCallback(() => {
    setOpenId(null);
    if (fromUrl) dropParam();
  }, [fromUrl, dropParam]);
  return { openId: canView ? openId : null, setOpenId, close };
}

/** Monday of the current IST week ("YYYY-MM-DD"). */
export function istWeekStart(today: string = istToday()): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(today, -((weekday + 6) % 7));
}

/** One figure of a count strip; with `onClick` it is a toggle button (pressed = its filter is on). */
export interface CountItem {
  key: string;
  label: string;
  value: number | undefined;
  pressed?: boolean;
  onClick?: () => void;
  title?: string;
}

/** A row of count chips (figures load once; "…" while loading, "–" on error). */
export function CountStrip({ label, items, failed }: { label: string; items: CountItem[]; failed: boolean }) {
  const chipClass = (on: boolean) =>
    cn(
      'flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-inset',
      on ? 'bg-accent-100 font-semibold text-accent-700 ring-accent-200' : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50',
    );
  const figure = (n: number | undefined) => <span className="text-base font-semibold tabular-nums">{n ?? (failed ? '–' : '…')}</span>;
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label={label}>
      {items.map((c) =>
        c.onClick ? (
          <button
            key={c.key}
            type="button"
            aria-pressed={!!c.pressed}
            title={c.title}
            onClick={c.onClick}
            className={chipClass(!!c.pressed)}
          >
            {c.label}
            {figure(c.value)}
          </button>
        ) : (
          <span key={c.key} className={chipClass(false)} title={c.title}>
            {c.label}
            {figure(c.value)}
          </span>
        ),
      )}
    </div>
  );
}

/** Officer filter over a loaded list (keeps a chosen officer visible while the list loads). */
export function OfficerSelect({
  officers,
  value,
  onChange,
  className = 'w-52',
  label = 'Officer',
  placeholder = 'All officers',
}: {
  officers: { id: string; code: string; name: string; status?: string }[] | null | undefined;
  value: string | undefined;
  onChange: (value: string) => void;
  className?: string;
  label?: string;
  placeholder?: string;
}) {
  return (
    <Select
      searchable
      className={className}
      aria-label={label}
      placeholder={placeholder}
      options={[
        ...(officers ?? []).map((o) => ({
          value: o.id,
          label: `${o.name} (${o.code})${o.status && o.status !== 'ACTIVE' ? ` · ${o.status.toLowerCase()}` : ''}`,
        })),
        ...(value && !officers?.some((o) => o.id === value) ? [{ value, label: 'Chosen officer' }] : []),
      ]}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Farmer (name, code, village) or Farmer Enquiry (person, "Enquiry", area) of a visit / assigned visit. */
export function VisitTargetCell({ farmer, enquiry }: { farmer: FarmerRef | null; enquiry: EnquiryRef | null }) {
  if (farmer)
    return (
      <div className="min-w-40">
        <p className="font-medium text-slate-900">{farmer.name}</p>
        <p className="text-xs text-slate-500">
          <span className="font-mono">{farmer.code}</span>
        </p>
        <p className="line-clamp-1 text-xs text-slate-500" title={farmer.villagePath}>
          {farmer.villagePath}
        </p>
      </div>
    );
  if (enquiry)
    return (
      <div className="min-w-40">
        <p className="font-medium text-slate-900">
          {enquiry.personName}{' '}
          <span className="align-middle">
            <Badge tone="blue">Enquiry</Badge>
          </span>
        </p>
        <p className="line-clamp-1 text-xs text-slate-500" title={enquiry.areaPath}>
          {[enquiry.village, enquiry.areaPath].filter(Boolean).join(', ')}
        </p>
      </div>
    );
  return <span className="text-slate-400">—</span>;
}

/**
 * Checks a trimmed text against its length rule; returns the message or null. `min` 0 = optional.
 * "Closing remarks: at least 10 characters" / "… at most 300 characters".
 */
export function lengthError(label: string, value: string, min: number, max: number): string | null {
  const n = value.trim().length;
  if (min > 0 && n === 0) return `${label} is required.`;
  if (n < min) return `${label}: at least ${min} characters.`;
  if (n > max) return `${label}: at most ${max} characters.`;
  return null;
}

/** "12 / 500" counter hint, plus an optional note. */
export const counter = (value: string, max: number, note?: string) => `${value.trim().length} / ${max}${note ? `. ${note}` : ''}`;
