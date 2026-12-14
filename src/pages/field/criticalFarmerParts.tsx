import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toApiError } from '@/api/errors';
import type { CriticalFarmer, PriorityEventKind, PriorityFarmerOption, PriorityTicketRef } from '@/api/officerOps.api';
import { officersApi } from '@/api/profiles.api';
import { officerVisitsApi, type FarmerPriority } from '@/api/visits.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import type { Column } from '@/components/common/DataTable';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime, timeAgo } from '@/lib/format';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { REQUEST_TYPE_LABEL, TicketStatusBadge } from '@/pages/support/ticketParts';
import { FarmerCell, OfficerCell } from './farmVisitParts';
import { FOLLOW_UP_STATUS_LABEL, FollowUpStatusBadge, NO_OFFICER, PRIORITY_LABEL, PriorityBadge } from './visitParts';

/** FE-1 helpers of Critical Farmer Management (Admin Panel §9.8, A13). */

/** The priority chip; NORMAL (no chip in the apps) shows a grey "Normal" here so the admin sees the value. */
export function PriorityChip({ priority }: { priority: FarmerPriority }) {
  return priority === 'NORMAL' ? <Badge tone="gray">{PRIORITY_LABEL.NORMAL}</Badge> : <PriorityBadge priority={priority} />;
}

export const EVENT_LABEL: Record<PriorityEventKind, string> = {
  MARKED: 'Marked',
  PRIORITY_CHANGED: 'Priority changed',
  DETAILS_UPDATED: 'Details updated',
  FOLLOW_UP: 'Follow-up recorded',
  RESOLVED: 'Resolved',
  RETURNED_TO_PENDING: 'Returned to pending',
};

/** Checks a text against a length range (trimmed); `min` 0 = optional. Returns the message to show, or null. */
export function lengthError(label: string, text: string, min: number, max: number): string | null {
  const t = text.trim();
  if (min > 0 && t.length < min) return `${label}: at least ${min} characters`;
  if (t.length > max) return `${label}: at most ${max} characters`;
  return null;
}

/** "Complaint CMP-000012 · Crop disease · Leaves turning yellow" with its status; a link to the ticket with support_tickets:list + view. */
export function TicketRefView({ ticket }: { ticket: PriorityTicketRef }) {
  const { can } = useCan();
  const text = `${REQUEST_TYPE_LABEL[ticket.requestType] ?? ticket.requestType} ${ticket.ticketNo}`;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {can('support_tickets:list') && can('support_tickets:view') ? (
        <Link to={`/support/tickets?open=${encodeURIComponent(ticket.id)}`} className="font-medium text-brand-700 underline">
          {text}
        </Link>
      ) : (
        <span className="font-medium">{text}</span>
      )}
      <TicketStatusBadge status={ticket.status} />
      <span className="block w-full text-xs text-slate-500">
        {ticket.type.name} · {ticket.subject}
      </span>
    </span>
  );
}

/** A ticket option label for the Complaint / Query Reference select. */
export const ticketLabel = (t: PriorityTicketRef) =>
  `${REQUEST_TYPE_LABEL[t.requestType] ?? t.requestType} ${t.ticketNo} · ${t.type.name} · ${t.subject}`;

/**
 * Officer filter of the list: "No Officer assigned" (officerId=none) always; the officers from officers:list
 * (GET /officers/options), else from officer_visits:list (GET /officer-visits/officers).
 */
export function PriorityOfficerFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { can } = useCan();
  const fromProfiles = can('officers:list');
  const fromVisits = !fromProfiles && can('officer_visits:list');
  const officers = useAsync<{ id: string; code: string; name: string }[]>(
    () => (fromProfiles ? officersApi.options() : officerVisitsApi.officers()),
    [fromProfiles],
    fromProfiles || fromVisits,
  );
  return (
    <Select
      searchable
      className="w-48"
      aria-label="Officer"
      placeholder="All officers"
      options={[
        { value: 'none', label: NO_OFFICER },
        ...(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
        ...(value && value !== 'none' && !officers.data?.some((o) => o.id === value) ? [{ value, label: 'Chosen officer' }] : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Columns of the critical farmer list; `onOpen` absent (no critical_farmers:view) = no Open buttons. */
export function criticalFarmerColumns({ onOpen }: { onOpen?: (farmerId: string) => void }): Column<CriticalFarmer>[] {
  const cols: Column<CriticalFarmer>[] = [
    { key: 'farmer', header: 'Farmer', cell: (c) => <FarmerCell farmer={c.farmer} /> },
    { key: 'priority', header: 'Priority', sortKey: 'priority', cell: (c) => <PriorityChip priority={c.priority} /> },
    {
      key: 'reason',
      header: 'Reason',
      cell: (c) =>
        c.reason ? (
          <p className="line-clamp-2 max-w-64 text-sm text-slate-700" title={c.reason}>
            {c.reason}
          </p>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'officer',
      header: 'Officer',
      cell: (c) => (c.officer ? <OfficerCell officer={c.officer} /> : <span className="text-sm text-amber-700">{NO_OFFICER}</span>),
    },
    {
      key: 'followUp',
      header: 'Follow-up',
      cell: (c) => (
        <div className="min-w-28">
          <FollowUpStatusBadge status={c.followUpStatus} />
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {c.followUpCount} {c.followUpCount === 1 ? 'follow-up' : 'follow-ups'}
          </p>
        </div>
      ),
    },
    {
      key: 'ticket',
      header: 'Complaint / query',
      cell: (c) =>
        c.ticket ? (
          <span className="font-mono text-xs" title={`${c.ticket.type.name} · ${c.ticket.subject}`}>
            {c.ticket.ticketNo}
          </span>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'lastActivityAt',
      header: 'Last activity',
      sortKey: 'lastActivityAt',
      cell: (c) => (
        <span className="text-sm whitespace-nowrap text-slate-600" title={formatDateTime(c.lastActivityAt)}>
          {timeAgo(c.lastActivityAt)}
        </span>
      ),
    },
    {
      key: 'markedAt',
      header: 'Marked',
      sortKey: 'markedAt',
      cell: (c) => (
        <span className="text-sm whitespace-nowrap">
          {formatDateTime(c.markedAt)}
          {c.markedBy && <span className="block text-xs text-slate-500">{c.markedBy.name}</span>}
        </span>
      ),
    },
  ];
  if (onOpen)
    cols.push({
      key: 'open',
      header: <span className="sr-only">Actions</span>,
      className: 'text-right',
      cell: (c) => (
        // A real button so keyboard and screen-reader users can open the record (the row click is mouse-only).
        <Button
          type="button"
          variant="secondary"
          className="px-2.5 py-1"
          aria-label={`Open ${c.farmer.name}`}
          onClick={() => onOpen(c.farmerId)}
        >
          Open
        </Button>
      ),
    });
  return cols;
}

/** Labels of the follow-up status quick filters (counts strip). */
export const FOLLOW_UP_CHIPS = [
  { key: 'followUpStatus', value: 'PENDING', label: FOLLOW_UP_STATUS_LABEL.PENDING, count: 'pending' },
  { key: 'followUpStatus', value: 'FOLLOW_UP_DONE', label: FOLLOW_UP_STATUS_LABEL.FOLLOW_UP_DONE, count: 'followUpDone' },
  { key: 'followUpStatus', value: 'RESOLVED', label: FOLLOW_UP_STATUS_LABEL.RESOLVED, count: 'resolved' },
] as const;

/** Minimum search length of the farmer lookup (the server answers [] below it). */
export const FARMER_SEARCH_MIN = 2;

/**
 * Farmer lookup of Mark Priority (GET /critical-farmers/farmer-options?search, ≥ 2 characters, ≤ 20 results): live
 * farmers in the caller's scope with their Officer and current priority. Farmers already High / Critical cannot be
 * chosen (change their priority instead).
 */
export function PriorityFarmerLookup({
  search: load,
  value,
  onChange,
  error,
}: {
  search: (text: string) => Promise<PriorityFarmerOption[]>;
  value: PriorityFarmerOption | null;
  onChange: (farmer: PriorityFarmerOption | null) => void;
  error?: string;
}) {
  const inputId = useId();
  const [text, setText] = useState('');
  const [results, setResults] = useState<PriorityFarmerOption[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadRef = useRef(load);
  loadRef.current = load;
  const term = text.trim();

  useEffect(() => {
    if (value || term.length < FARMER_SEARCH_MIN) {
      setResults(null);
      setLoading(false);
      return;
    }
    let live = true;
    setLoading(true);
    setLoadError(null);
    const timer = setTimeout(async () => {
      try {
        const r = await loadRef.current(term);
        if (live) setResults(r);
      } catch (err) {
        if (live) setLoadError(toApiError(err).message);
      } finally {
        if (live) setLoading(false);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [term, value]);

  if (value)
    return (
      <div>
        <p className={cn('mb-1 block text-sm font-medium text-slate-700', REQUIRED_MARK)}>Farmer</p>
        <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-slate-200 p-3">
          <div className="text-sm">
            <p className="font-medium text-slate-900">{value.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{value.code}</span> · {value.mobile} · {value.villagePath}
            </p>
            <p className="text-xs text-slate-500">
              Officer: {value.officer ? `${value.officer.name} (${value.officer.code})` : NO_OFFICER}
            </p>
          </div>
          <Button type="button" variant="ghost" className="px-2 py-1" onClick={() => onChange(null)}>
            Change farmer
          </Button>
        </div>
      </div>
    );

  return (
    <div>
      <label htmlFor={inputId} className={cn('mb-1 block text-sm font-medium text-slate-700', REQUIRED_MARK)}>
        Farmer
      </label>
      <input
        id={inputId}
        type="search"
        value={text}
        aria-invalid={!!error || undefined}
        placeholder="Search farmer name, Farmer ID or mobile"
        onChange={(e) => setText(e.target.value)}
        className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {term.length > 0 && term.length < FARMER_SEARCH_MIN && (
        <p className="mt-1 text-xs text-slate-500">Type at least {FARMER_SEARCH_MIN} characters.</p>
      )}
      {loading && (
        <p className="mt-2 flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Searching…
        </p>
      )}
      {loadError && <p className="mt-1 text-sm text-red-600">{loadError}</p>}
      {results && !loading && (
        <ul
          className="mt-2 max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200"
          aria-label="Matching farmers"
        >
          {results.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No farmers found.</li>}
          {results.map((f) => {
            const marked = f.priority !== 'NORMAL';
            return (
              <li key={f.id}>
                <button
                  type="button"
                  disabled={marked}
                  onClick={() => onChange(f)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>
                    <span className="font-medium text-slate-900">{f.name}</span>{' '}
                    <span className="font-mono text-xs text-slate-500">{f.code}</span>
                    <span className="block text-xs text-slate-500">
                      {f.mobile} · {f.villagePath}
                    </span>
                  </span>
                  {marked && (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <PriorityBadge priority={f.priority} /> already marked
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
