import { Link } from 'react-router';
import type { RankingBy, RankingRow } from '@/api/monitoring.api';
import { officersApi } from '@/api/profiles.api';
import type { Column } from '@/components/common/DataTable';
import { Select } from '@/components/common/Select';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime } from '@/lib/format';
import { ImageThumb } from '@/pages/profiles/BusinessProfileParts';

/** Shared bits of Farmer Ranking (Admin Panel §6.9, build step 19) and the farmer record's Usage tab. */

/**
 * Seconds as a short duration: `'hm'` → "2h 05m" / "25m" / "< 1m" (total time), `'ms'` → "12m 30s" / "45s" (average per
 * visit, screen time). 0 → "0m" / "0s".
 */
export function formatDuration(sec: number | null | undefined, unit: 'hm' | 'ms' = 'hm'): string {
  const s = Math.max(0, Math.round(sec ?? 0));
  if (unit === 'ms') {
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m ? `${m}m ${String(r).padStart(2, '0')}s` : `${r}s`;
  }
  if (s > 0 && s < 60) return '< 1m';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}m`;
}

/** "GP" from "Ganesh Pawar". */
export const nameInitials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('') || '?';

/**
 * The farmer's photo (click for full size), or their initials. The photo is served only with farmers:view (the farmer
 * file-access rule), so `canViewPhoto` false always shows the initials.
 */
export function FarmerAvatar({ name, photoKey, canViewPhoto = true }: { name: string; photoKey: string | null; canViewPhoto?: boolean }) {
  if (photoKey && canViewPhoto) return <ImageThumb fileKey={photoKey} alt={`Photo of ${name}`} className="size-10 rounded-full" />;
  return (
    <span
      aria-hidden
      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-semibold text-brand-700"
    >
      {nameInitials(name)}
    </span>
  );
}

/** How visits and time are counted (Settings → Ranking). */
export const RANKING_RULES_NOTE =
  'A visit is counted when the farmer uses the app for at least the minimum session; the time of each session is counted up to the session cap (Settings → Ranking, as in force when the session reached the server). Only active farmers with at least one counted visit in the period are ranked; equal values share a rank. Rankings are never shown to farmers.';

/** Officer filter (the farmer's current Officer); needs officers:list. */
export function RankingOfficerFilter({ value, onChange, enabled }: { value: string; onChange: (v: string) => void; enabled: boolean }) {
  const officers = useAsync(() => officersApi.options(), [], enabled);
  if (!enabled) return null;
  return (
    <Select
      searchable
      className="w-48"
      aria-label="Officer"
      placeholder="All officers"
      options={[
        ...(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
        ...(value && !officers.data?.some((o) => o.id === value) ? [{ value, label: 'Chosen officer' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Columns of the ranking; the metric being ranked by is emphasised. */
export function rankingColumns({ by, canViewFarmer }: { by: RankingBy; canViewFarmer: boolean }): Column<RankingRow>[] {
  const metric = (on: boolean) => cn('text-right tabular-nums whitespace-nowrap', on && 'font-semibold text-slate-900');
  return [
    {
      key: 'rank',
      header: 'Rank',
      className: 'tabular-nums font-semibold text-slate-900',
      cell: (r) => <span aria-label={`Rank ${r.rank}`}>{r.rank}</span>,
    },
    {
      key: 'photo',
      header: <span className="sr-only">Photo</span>,
      cell: (r) => <FarmerAvatar name={r.farmer.name} photoKey={r.farmer.photoKey} canViewPhoto={canViewFarmer} />,
    },
    {
      key: 'farmer',
      header: 'Farmer',
      cell: (r) => (
        <div className="min-w-40">
          {canViewFarmer ? (
            <Link to={`/profiles/farmers/${r.farmer.id}`} className="font-medium text-brand-700 underline">
              {r.farmer.name}
            </Link>
          ) : (
            <p className="font-medium text-slate-900">{r.farmer.name}</p>
          )}
          <p className="font-mono text-xs text-slate-500">{r.farmer.code}</p>
        </div>
      ),
    },
    { key: 'mobile', header: 'Mobile', cell: (r) => <span className="tabular-nums whitespace-nowrap">{r.farmer.mobile}</span> },
    {
      key: 'village',
      header: 'Village',
      cell: (r) => (
        <p className="line-clamp-2 max-w-56 text-sm text-slate-700" title={r.farmer.villagePath}>
          {r.farmer.villagePath}
        </p>
      ),
    },
    {
      key: 'officer',
      header: 'Officer',
      cell: (r) => (
        <div className="min-w-32 text-sm">
          {r.officer ? <p>{r.officer.name}</p> : <p className="text-slate-400">No officer</p>}
          {r.distributor && (
            <p className="text-xs text-slate-500" title={`Distributor ${r.distributor.code}`}>
              {r.distributor.businessName}
            </p>
          )}
        </div>
      ),
    },
    {
      key: 'visits',
      header: 'Visits',
      headerClassName: 'text-right',
      className: metric(by === 'visits'),
      cell: (r) => r.visits,
    },
    {
      key: 'totalTime',
      header: 'Total time',
      headerClassName: 'text-right',
      className: metric(by === 'time'),
      cell: (r) => formatDuration(r.totalTimeSec, 'hm'),
    },
    {
      key: 'avgTime',
      header: 'Average per visit',
      headerClassName: 'text-right',
      className: metric(false),
      cell: (r) => formatDuration(r.avgTimeSec, 'ms'),
    },
    {
      key: 'lastActiveAt',
      header: 'Last active',
      cell: (r) => (
        <span className="whitespace-nowrap text-slate-600" title={r.lastActiveAt ? formatDateTime(r.lastActiveAt) : undefined}>
          {r.lastActiveAt ? formatDate(r.lastActiveAt) : '—'}
        </span>
      ),
    },
  ];
}
