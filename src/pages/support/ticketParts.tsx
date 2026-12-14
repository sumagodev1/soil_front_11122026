import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Download } from 'lucide-react';
import { toApiError } from '@/api/errors';
import type { RequestType, SupportTicket, TicketAuthorKind, TicketRoute, TicketStatus, TicketTypeRule } from '@/api/support.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import type { Column } from '@/components/common/DataTable';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { toast } from '@/components/feedback/toast';
import { formatDateTime, timeAgo } from '@/lib/format';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, DateRange, MultiToggle, parseList } from '@/pages/schedules/scheduleParts';

/** Shared bits of Support Tickets, Repeated Complaints and the farmer record's Support tab (Admin Panel §6.5, build step 15). */

export const TICKET_STATUSES: TicketStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: 'Open',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CLOSED: 'Closed',
};
const TICKET_STATUS_TONE: Record<TicketStatus, BadgeTone> = { OPEN: 'amber', IN_PROGRESS: 'blue', RESOLVED: 'green', CLOSED: 'gray' };

export const REQUEST_TYPES: RequestType[] = ['COMPLAINT', 'QUERY'];
export const REQUEST_TYPE_LABEL: Record<RequestType, string> = { COMPLAINT: 'Complaint', QUERY: 'Query' };

export const TICKET_ROUTES: TicketRoute[] = ['OFFICER', 'CROP_EXPERT', 'CENTRAL'];
export const ROUTE_LABEL: Record<TicketRoute, string> = { OFFICER: 'Officer', CROP_EXPERT: 'Crop expert', CENTRAL: 'Central support' };

export const AUTHOR_LABEL: Record<TicketAuthorKind, string> = { FARMER: 'Farmer', ADMIN: 'Team', OFFICER: 'Officer', SYSTEM: 'System' };

export const EVENT_LABEL: Record<string, string> = {
  CREATED: 'Raised',
  ASSIGNED: 'Assigned',
  UNASSIGNED: 'Unassigned',
  STATUS_CHANGED: 'Status changed',
  REOPENED: 'Reopened by the farmer',
  AUTO_CLOSED: 'Closed automatically',
};

/** Reply / internal note length (POST /support-tickets/:id/messages). */
export const MESSAGE_MIN = 2;
export const MESSAGE_MAX = 1000;
/** Resolve / close note length (shown to the farmer as a team message). */
export const NOTE_MIN = 10;
export const NOTE_MAX = 500;

/** Allowed status changes (support.api.ts): CLOSED is final. */
export const NEXT_STATUSES: Record<TicketStatus, Exclude<TicketStatus, 'OPEN'>[]> = {
  OPEN: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  IN_PROGRESS: ['RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: [],
};
/** Whether moving to this status needs a note (10–500). */
export const NEEDS_NOTE = (s: TicketStatus) => s === 'RESOLVED' || s === 'CLOSED';

/** Labels a status value of the history (from / to), falling back to the raw value. */
export const statusLabel = (s: string | null | undefined) => (s ? (TICKET_STATUS_LABEL[s as TicketStatus] ?? s) : '—');

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return <Badge tone={TICKET_STATUS_TONE[status] ?? 'gray'}>{TICKET_STATUS_LABEL[status] ?? status}</Badge>;
}

/** Repeated-complaint badge (Admin Panel only; never shown to the farmer). */
export function RepeatedBadge({ count }: { count: number | null }) {
  return (
    <Badge tone="red" title="3rd or later complaint of the same type by this farmer">
      Repeated{count ? ` ×${count}` : ''}
    </Badge>
  );
}

/** Checks a reply / internal note; returns the message to show, or null. */
export function messageError(body: string): string | null {
  const t = body.trim();
  if (t.length < MESSAGE_MIN) return `Message: at least ${MESSAGE_MIN} characters`;
  if (t.length > MESSAGE_MAX) return `Message: at most ${MESSAGE_MAX} characters`;
  return null;
}
/** Checks a resolve / close note. */
export function noteError(note: string): string | null {
  const t = note.trim();
  if (t.length < NOTE_MIN) return `Note: at least ${NOTE_MIN} characters`;
  if (t.length > NOTE_MAX) return `Note: at most ${NOTE_MAX} characters`;
  return null;
}

/** "Type" filter options from the type rules, grouped by request type (inactive types marked). */
export function typeOptions(rules: TicketTypeRule[] | null, requestType?: string) {
  return (rules ?? [])
    .filter((r) => !requestType || r.requestType === requestType)
    .map((r) => ({
      value: r.typeId,
      label: `${requestType ? '' : `${REQUEST_TYPE_LABEL[r.requestType]}: `}${r.name}${r.isActive ? '' : ' (inactive)'}`,
    }));
}

/** Assignee filter: Unassigned, Me, then the assignable team members (those need support_tickets:edit to load). */
export function AssigneeFilter({
  value,
  onChange,
  assignees,
}: {
  value: string;
  onChange: (v: string) => void;
  assignees: { id: string; name: string }[] | null;
}) {
  return (
    <Select
      searchable
      className="w-44"
      aria-label="Assignee"
      placeholder="Any assignee"
      options={[
        { value: 'none', label: 'Unassigned' },
        { value: 'me', label: 'Assigned to me' },
        ...(assignees ?? []).map((a) => ({ value: a.id, label: a.name })),
        ...(value && value !== 'none' && value !== 'me' && !assignees?.some((a) => a.id === value)
          ? [{ value, label: 'Chosen assignee' }]
          : []),
      ]}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/**
 * Filters of the ticket lists (kept in the URL by useListQuery): status (several; none = the server default,
 * every status but Closed), request type, type, route, assignee, repeated, created from / to, search and
 * location (locations:list). `complaintsOnly` (Repeated Complaints) drops the request type and repeated filters.
 */
export function TicketFilterBar({
  filters: f,
  search,
  setFilter,
  setSearch,
  hasFilters,
  onReset,
  typeRules,
  assignees,
  complaintsOnly = false,
  showLocation,
  locationKey,
}: {
  filters: Record<string, string>;
  search: string;
  setFilter: (patch: Record<string, string>) => void;
  setSearch: (search: string) => void;
  hasFilters: boolean;
  onReset: () => void;
  typeRules: TicketTypeRule[] | null;
  assignees: { id: string; name: string }[] | null;
  complaintsOnly?: boolean;
  showLocation: boolean;
  locationKey: number;
}) {
  const requestType = complaintsOnly ? 'COMPLAINT' : f.requestType;
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <MultiToggle
          label="Status"
          allLabel="All but closed"
          values={TICKET_STATUSES}
          labels={TICKET_STATUS_LABEL}
          selected={parseList<TicketStatus>(f.status, TICKET_STATUSES)}
          onChange={(next) => setFilter({ status: next.join(',') })}
        />
        {!complaintsOnly && (
          <Checkbox
            label="Repeated complaints only"
            checked={f.repeated === 'true'}
            onChange={(e) => setFilter({ repeated: e.target.checked ? 'true' : '' })}
          />
        )}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={search}
          onChange={setSearch}
          placeholder="Search ticket ID, subject, farmer, mobile or Farmer ID"
        />
        {!complaintsOnly && (
          <Select
            className="w-40"
            aria-label="Request type"
            placeholder="Complaints and queries"
            options={REQUEST_TYPES.map((r) => ({ value: r, label: REQUEST_TYPE_LABEL[r] }))}
            value={f.requestType}
            // A type of the other request type would match nothing: clear it.
            onChange={(e) => {
              const typeId = typeRules?.find((r) => r.typeId === f.typeId);
              setFilter({
                requestType: e.target.value,
                ...(e.target.value && typeId && typeId.requestType !== e.target.value ? { typeId: '' } : {}),
              });
            }}
          />
        )}
        <Select
          searchable
          className="w-52"
          aria-label="Type"
          placeholder={complaintsOnly ? 'All complaint types' : 'All types'}
          options={[
            ...typeOptions(typeRules, requestType),
            ...(f.typeId && !typeRules?.some((r) => r.typeId === f.typeId) ? [{ value: f.typeId!, label: 'Chosen type' }] : []),
          ]}
          value={f.typeId}
          onChange={(e) => setFilter({ typeId: e.target.value })}
        />
        <Select
          className="w-40"
          aria-label="Route"
          placeholder="All routes"
          options={TICKET_ROUTES.map((r) => ({ value: r, label: ROUTE_LABEL[r] }))}
          value={f.route}
          onChange={(e) => setFilter({ route: e.target.value })}
        />
        <AssigneeFilter value={f.assigneeId ?? ''} onChange={(assigneeId) => setFilter({ assigneeId })} assignees={assignees} />
        <DateRange label="Raised" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={hasFilters} onClick={onReset} />
      </div>
      {showLocation && (
        <div className="mb-4">
          <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
        </div>
      )}
    </>
  );
}

/** Export CSV button (disabled while the date range is inverted). */
export function ExportButton({ loading, rangeBad, onClick }: { loading: boolean; rangeBad: boolean; onClick: () => void }) {
  return (
    <Button
      variant="secondary"
      loading={loading}
      disabled={rangeBad}
      title={rangeBad ? `Raised: ${BAD_RANGE_MESSAGE.toLowerCase()}` : undefined}
      onClick={onClick}
    >
      <Download className="size-4" /> Export CSV
    </Button>
  );
}

/**
 * Columns of the ticket lists. `onOpen` absent (no support_tickets:view) = no Open buttons.
 * `repeated` adds the repeat count and the earlier ticket count (Repeated Complaints queue).
 */
export function useTicketColumns({ onOpen, repeated = false }: { onOpen?: (id: string) => void; repeated?: boolean }) {
  return useMemo<Column<SupportTicket>[]>(() => {
    const cols: Column<SupportTicket>[] = [
      {
        key: 'ticketNo',
        header: 'Ticket',
        sortKey: 'createdAt',
        cell: (t) => (
          <div className="min-w-44">
            <p className="font-mono text-sm font-medium text-slate-900">{t.ticketNo}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-slate-500">
              <span title={formatDateTime(t.createdAt)}>{REQUEST_TYPE_LABEL[t.requestType] ?? t.requestType}</span>
              {t.isRepeated && !repeated && <RepeatedBadge count={t.repeatCount} />}
            </p>
          </div>
        ),
      },
      {
        key: 'farmer',
        header: 'Farmer',
        cell: (t) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{t.farmer.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{t.farmer.code}</span> · <span className="tabular-nums">{t.farmer.mobile}</span>
            </p>
            <p className="line-clamp-1 text-xs text-slate-500" title={t.farmer.villagePath}>
              {t.farmer.villagePath}
            </p>
          </div>
        ),
      },
      {
        key: 'type',
        header: 'Type',
        cell: (t) => (
          <div className="min-w-32 text-sm">
            <p className="text-slate-800">{t.type.name}</p>
            {t.crop && <p className="text-xs text-slate-500">{t.crop.name}</p>}
          </div>
        ),
      },
      {
        key: 'subject',
        header: 'Subject',
        cell: (t) => (
          <p className="line-clamp-2 max-w-60 text-sm text-slate-700" title={t.subject}>
            {t.subject}
          </p>
        ),
      },
    ];
    if (repeated)
      cols.push(
        {
          key: 'repeatCount',
          header: 'Times raised',
          className: 'text-right tabular-nums',
          headerClassName: 'text-right',
          cell: (t) => t.repeatCount ?? '—',
        },
        {
          key: 'earlier',
          header: 'Earlier tickets',
          className: 'text-right tabular-nums',
          headerClassName: 'text-right',
          // The earlier complaints of this type counted when the ticket was raised (this one excluded).
          cell: (t) => (t.repeatCount ? Math.max(t.repeatCount - 1, 0) : '—'),
        },
      );
    cols.push(
      {
        key: 'route',
        header: 'Route',
        cell: (t) => (
          <div className="min-w-28 text-sm">
            <p>{ROUTE_LABEL[t.route] ?? t.route}</p>
            {t.officer && <p className="text-xs text-slate-500">{t.officer.name}</p>}
          </div>
        ),
      },
      {
        key: 'assignee',
        header: 'Assignee',
        cell: (t) => (t.assignee ? <span className="text-sm">{t.assignee.name}</span> : <span className="text-amber-700">Unassigned</span>),
      },
      { key: 'status', header: 'Status', cell: (t) => <TicketStatusBadge status={t.status} /> },
      {
        key: 'lastMessageAt',
        header: 'Last update',
        sortKey: 'lastMessageAt',
        cell: (t) => (
          <span className="whitespace-nowrap text-slate-600" title={formatDateTime(t.lastMessageAt)}>
            {timeAgo(t.lastMessageAt)}
          </span>
        ),
      },
    );
    if (onOpen)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (t) => (
          // A real button so keyboard and screen-reader users can open the ticket (the row click is mouse-only).
          <Button type="button" variant="ghost" className="px-2 py-1" aria-label={`Open ticket ${t.ticketNo}`} onClick={() => onOpen(t.id)}>
            Open
          </Button>
        ),
      });
    return cols;
  }, [onOpen, repeated]);
}

export const NO_TICKET_ACCESS = 'You do not have access to this ticket';
export const NO_QUERY_ACCESS = 'You do not have access to this query';

/**
 * The record shown in a detail dialog, from `?open=<id>` (the notification bell's link) or a row. The link
 * opens it on load or when it is followed again; closing the dialog removes the parameter. Without the view
 * permission (`canView`) nothing opens: a toast says so and `?open=` is removed (replace), so it is not
 * carried into later filter or page changes.
 */
export function useOpenParam(canView: boolean, deniedMessage: string) {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('open');
  const [openId, setOpenId] = useState<string | null>(canView ? fromUrl : null);
  /** The refused link already announced (StrictMode runs effects twice). */
  const refused = useRef<string | null>(null);
  const dropParam = useCallback(
    () =>
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('open');
          return next;
        },
        { replace: true },
      ),
    [setParams],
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

/** The ticket shown in the detail dialog (`?open=<ticketId>`; needs support_tickets:view). */
export const useOpenTicket = (canView: boolean) => useOpenParam(canView, NO_TICKET_ACCESS);

export type DetailError = { message: string; status: number };

/**
 * Loads one record for a detail dialog. Whenever `id` changes (another record, the same one opened again,
 * or the dialog closed) the previous copy is dropped, so a dialog never shows an earlier or another
 * record while it loads. A failure keeps its HTTP status (403 = no access) for the dialog to act on.
 */
export function useDetail<T>(id: string | null, load: (id: string) => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<DetailError | null>(null);
  const [loading, setLoading] = useState(!!id);
  const seq = useRef(0);
  const idRef = useRef(id);
  idRef.current = id;
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    const n = ++seq.current;
    const current = idRef.current;
    if (!current) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const value = await loadRef.current(current);
      if (n === seq.current) setData(value);
    } catch (err) {
      if (n === seq.current) {
        const e = toApiError(err);
        setError({ message: e.message, status: e.status });
      }
    } finally {
      if (n === seq.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setData(null);
    setError(null);
    void reload();
  }, [id, reload]);

  return { data, setData, error, loading, reload };
}

/** Copies the list's search, filters and sort into an export query (no paging). */
export function exportQuery(params: { search: string; sortBy: string; sortOrder: string; filters: Record<string, string> }) {
  const q: Record<string, string> = { sortBy: params.sortBy, sortOrder: params.sortOrder };
  if (params.search) q.search = params.search;
  for (const [k, v] of Object.entries(params.filters)) if (v) q[k] = v;
  return q;
}
