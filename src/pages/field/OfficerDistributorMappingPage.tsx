import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { ArrowRight, X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import {
  officerMappingApi,
  type MappingAction,
  type MappingHistoryRow,
  type MappingOfficer,
  type MappingRow,
  type MappingSource,
} from '@/api/officerMapping.api';
import { ACCOUNT_STATUS_LABEL } from '@/api/profiles.api';
import { tiersApi } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { LocationFilter } from '@/pages/profiles/LocationFilter';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { DistributorPicker } from '@/pages/support/DistributorPicker';
import {
  DistributorLine,
  MAPPING_SAVE_MAX,
  MOVE_CONFIRMATION_REQUIRED,
  moveQuestions,
  officerOptionLabel,
  officerRefLabel,
  saveSummary,
} from './mappingParts';
import { MAPPING_ACTION_LABEL, MAPPING_SOURCE_LABEL } from './taskParts';

type Tab = 'mapping' | 'history';
const ACTION_TONE: Record<MappingAction, BadgeTone> = { ASSIGNED: 'green', MOVED: 'blue', REMOVED: 'gray' };
const MAPPED_OPTIONS = [
  { value: 'unmapped', label: 'Not assigned to any officer' },
  { value: 'mapped', label: 'Assigned to an officer' },
];

/**
 * Field Work → Officer–Distributor Mapping (Admin Panel §9.4, A07). Choose an Officer (`?officerId=` preselects,
 * e.g. from the officer's activity panel): the left list shows the Distributors assigned to them (tick to remove,
 * or Remove now), the right list searches active Distributors (search, role, location, mapped / unmapped; tick to
 * add — one assigned to another Officer shows "Current: …" and is moved after a confirmation). Save Changes sends
 * every pending change in one go. History lists every add / move / remove, also those made on the distributor
 * form or by an officer's deactivation. Changes need officer_distributor_map:edit.
 */
export function OfficerDistributorMappingPage() {
  const [params, setParams] = useSearchParams();
  const officerId = params.get('officerId') ?? '';
  const tab: Tab = params.get('tab') === 'history' ? 'history' : 'mapping';
  const setUrl = (patch: Record<string, string>) =>
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      return next;
    });

  const officers = useAsync(() => officerMappingApi.officers(), []);
  const officer = officers.data?.find((o) => o.id === officerId) ?? null;

  return (
    <>
      <PageHeader
        title="Officer–Distributor Mapping"
        description="Assign Distributors to Officers. A Distributor belongs to one Officer at a time; every change is kept in the history and the Officers are notified."
      />
      <Tabs<Tab>
        items={[
          { value: 'mapping', label: 'Mapping' },
          { value: 'history', label: 'History' },
        ]}
        value={tab}
        onChange={(t) => setUrl({ tab: t === 'history' ? 'history' : '' })}
      />
      {tab === 'mapping' ? (
        <>
          <div className="mb-4 flex flex-wrap items-end gap-3">
            <Select
              searchable
              className="w-full sm:w-96"
              label="Officer"
              placeholder={officers.loading ? 'Loading officers…' : 'Choose an officer'}
              options={[
                ...(officers.data ?? []).map((o) => ({ value: o.id, label: officerOptionLabel(o) })),
                ...(officerId && officers.data && !officer ? [{ value: officerId, label: 'Chosen officer (not active)' }] : []),
              ]}
              value={officerId}
              onChange={(e) => setUrl({ officerId: e.target.value })}
            />
            {officer && (
              <p className="pb-2 text-sm text-slate-600">
                {officer.designation?.name ?? 'No position'}
                {officer.districts.length ? ` · ${officer.districts.map((d) => d.name).join(', ')}` : ''}
                {officer.mobile ? ` · ${officer.mobile}` : ''}
              </p>
            )}
          </div>
          {officers.error && <Alert tone="error">Could not load the officers: {officers.error}</Alert>}
          {officerId && officers.data && !officer && (
            <div className="mb-4">
              <Alert tone="warning">This officer is not active. Distributors cannot be assigned to them.</Alert>
            </div>
          )}
          {!officerId ? (
            <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Choose an officer to see and change their distributors.
            </p>
          ) : (
            <MappingEditor key={officerId} officerId={officerId} officer={officer} onSaved={() => void officers.reload()} />
          )}
        </>
      ) : (
        <MappingHistory officers={officers.data} />
      )}
    </>
  );
}

/** The pending changes and both lists of one Officer. */
function MappingEditor({ officerId, officer, onSaved }: { officerId: string; officer: MappingOfficer | null; onSaved(): void }) {
  const { can } = useCan();
  const canEdit = can('officer_distributor_map:edit');
  const [assign, setAssign] = useState<Map<string, MappingRow>>(new Map());
  const [remove, setRemove] = useState<Map<string, MappingRow>>(new Map());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  /** The questions of a MOVE_CONFIRMATION_REQUIRED answer, while the confirmation is open. */
  const [moves, setMoves] = useState<string[] | null>(null);
  const [removeNow, setRemoveNow] = useState<MappingRow | null>(null);
  /** Bumped after a change so both lists reload. */
  const [version, setVersion] = useState(0);

  const toggle = (set: typeof setAssign, row: MappingRow, on: boolean) =>
    set((m) => {
      const next = new Map(m);
      if (on) next.set(row.distributor.id, row);
      else next.delete(row.distributor.id);
      return next;
    });
  const pending = assign.size + remove.size;
  const moving = [...assign.values()].filter((r) => r.officer && r.officer.id !== officerId);
  const tooMany = assign.size > MAPPING_SAVE_MAX || remove.size > MAPPING_SAVE_MAX;

  function done(message: string) {
    toast.success(message);
    setAssign(new Map());
    setRemove(new Map());
    setError(null);
    setVersion((v) => v + 1);
    onSaved();
  }
  const body = (confirmMoves: boolean) => ({
    officerId,
    assign: [...assign.keys()],
    remove: [...remove.keys()],
    ...(confirmMoves ? { confirmMoves: true } : {}),
  });

  async function save() {
    setSaving(true);
    setError(null);
    try {
      done(saveSummary(await officerMappingApi.save(body(false))));
    } catch (err) {
      const e = toApiError(err);
      if (e.status === 409 && e.code === MOVE_CONFIRMATION_REQUIRED) setMoves(moveQuestions(e));
      else setError(failure(err));
    } finally {
      setSaving(false);
    }
  }
  function discard() {
    setAssign(new Map());
    setRemove(new Map());
    setError(null);
  }
  function reloadAll() {
    discard();
    setVersion((v) => v + 1);
    onSaved();
  }

  const fieldMessages = error ? Object.values(error.fields) : [];

  return (
    <div className="space-y-4">
      {canEdit && (
        <section aria-label="Pending changes" className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-slate-700">
              {pending === 0 ? (
                'No changes yet. Tick distributors to add or remove, then save.'
              ) : (
                <>
                  <strong>{assign.size}</strong> to add{moving.length ? ` (${moving.length} moved from another officer)` : ''} ·{' '}
                  <strong>{remove.size}</strong> to remove
                </>
              )}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={discard} disabled={!pending || saving}>
                Discard
              </Button>
              <Button type="button" loading={saving} disabled={!pending || tooMany || !officer} onClick={() => void save()}>
                Save changes
              </Button>
            </div>
          </div>
          {pending > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Changes to save">
              {[...assign.values()].map((r) => (
                <PendingChip
                  key={`a-${r.distributor.id}`}
                  tone="green"
                  onUndo={() => toggle(setAssign, r, false)}
                  name={r.distributor.businessName}
                >
                  Add {r.distributor.businessName}
                  {r.officer && r.officer.id !== officerId ? ` (from ${r.officer.name})` : ''}
                </PendingChip>
              ))}
              {[...remove.values()].map((r) => (
                <PendingChip
                  key={`r-${r.distributor.id}`}
                  tone="red"
                  onUndo={() => toggle(setRemove, r, false)}
                  name={r.distributor.businessName}
                >
                  Remove {r.distributor.businessName}
                </PendingChip>
              ))}
            </ul>
          )}
          {tooMany && (
            <p className="mt-2 text-xs text-red-600">
              Save at most {MAPPING_SAVE_MAX} additions and {MAPPING_SAVE_MAX} removals at a time.
            </p>
          )}
          {error && (
            <div className="mt-3 space-y-1">
              <FailureAlert error={error} onReload={reloadAll} />
              {fieldMessages.length > 0 && (
                <ul className="list-inside list-disc text-xs text-red-700">
                  {fieldMessages.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        <AssignedPanel
          officerId={officerId}
          version={version}
          canEdit={canEdit}
          canPick={canEdit && !!officer}
          removing={remove}
          onToggle={(row, on) => toggle(setRemove, row, on)}
          onRemoveNow={setRemoveNow}
        />
        <SearchPanel
          officerId={officerId}
          officerName={officer?.name ?? null}
          version={version}
          canEdit={canEdit && !!officer}
          adding={assign}
          onToggle={(row, on) => toggle(setAssign, row, on)}
        />
      </div>

      <ConfirmDialog
        open={!!moves}
        onClose={() => setMoves(null)}
        title="Move distributors to this officer?"
        confirmLabel="Move and save"
        tone="primary"
        message={
          <div className="space-y-2">
            <p>Some distributors are already assigned to another officer:</p>
            <ul className="list-inside list-disc space-y-1 text-slate-800">
              {(moves ?? []).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
            <p>Both officers are notified.</p>
          </div>
        }
        onConfirm={async () => done(saveSummary(await officerMappingApi.save(body(true))))}
      />
      <ConfirmDialog
        open={!!removeNow}
        onClose={() => setRemoveNow(null)}
        title="Remove distributor?"
        confirmLabel="Remove"
        message={
          removeNow && (
            <p>
              Remove {removeNow.distributor.businessName} ({removeNow.distributor.code}) from {officer?.name ?? 'this officer'}? The officer
              is notified.
            </p>
          )
        }
        onConfirm={async () => {
          const row = removeNow!;
          await officerMappingApi.remove(row.distributor.id);
          setRemove((m) => {
            const next = new Map(m);
            next.delete(row.distributor.id);
            return next;
          });
          toast.success(`${row.distributor.businessName} removed from the officer.`);
          setVersion((v) => v + 1);
          onSaved();
        }}
      />
    </div>
  );
}

function PendingChip({ tone, name, onUndo, children }: { tone: 'green' | 'red'; name: string; onUndo(): void; children: ReactNode }) {
  return (
    <li
      className={
        tone === 'green'
          ? 'inline-flex items-center gap-1 rounded-full bg-emerald-50 py-0.5 pr-1 pl-2.5 text-sm text-emerald-800 ring-1 ring-emerald-200'
          : 'inline-flex items-center gap-1 rounded-full bg-red-50 py-0.5 pr-1 pl-2.5 text-sm text-red-800 ring-1 ring-red-200'
      }
    >
      {children}
      <button type="button" aria-label={`Undo change for ${name}`} onClick={onUndo} className="rounded-full p-0.5 hover:bg-white">
        <X className="size-3.5" />
      </button>
    </li>
  );
}

/** Reloads a list whenever `version` changes (not on mount). */
function useReloadOn(version: number, reload: () => void) {
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    reload();
  }, [version, reload]);
}

/** Default order of the assigned list: the most recently mapped distributor first. */
const MAPPED_NEWEST_FIRST = { sortBy: 'mappedAt', sortOrder: 'desc' } as const;

/** Left: the distributors currently assigned to the officer (every account status), newest mapping first. */
function AssignedPanel({
  officerId,
  version,
  canEdit,
  canPick,
  removing,
  onToggle,
  onRemoveNow,
}: {
  officerId: string;
  version: number;
  /** Remove now (officer_distributor_map:edit). */
  canEdit: boolean;
  /** Tick to remove in Save Changes (edit, and the officer is active). */
  canPick: boolean;
  removing: Map<string, MappingRow>;
  onToggle(row: MappingRow, on: boolean): void;
  onRemoveNow(row: MappingRow): void;
}) {
  const list = useListQuery<MappingRow>({
    fetcher: (q, signal) => officerMappingApi.list({ ...q, officerId, accountStatus: 'ALL' }, signal),
    defaultSort: MAPPED_NEWEST_FIRST,
    defaultLimit: 20,
    syncUrl: false,
  });
  // After a change: page 1 in the default newest-first order, so a newly mapped distributor is the top row.
  const toNewest = useRef(() => {});
  toNewest.current = () => {
    list.setParams({ page: 1, ...MAPPED_NEWEST_FIRST });
    list.reload();
  };
  const showNewest = useCallback(() => toNewest.current(), []);
  useReloadOn(version, showNewest);

  const columns = useMemo<Column<MappingRow>[]>(
    () => [
      ...(canPick
        ? [
            {
              key: 'pick',
              header: <span className="sr-only">Remove</span>,
              cell: (r: MappingRow) => (
                <Checkbox
                  aria-label={`Remove ${r.distributor.businessName}`}
                  checked={removing.has(r.distributor.id)}
                  onChange={(e) => onToggle(r, e.target.checked)}
                />
              ),
            },
          ]
        : []),
      { key: 'distributor', header: 'Distributor', sortKey: 'businessName', cell: (r) => <DistributorLine d={r.distributor} /> },
      {
        key: 'status',
        header: 'Account',
        cell: (r) =>
          r.distributor.accountStatus === 'ACTIVE' ? (
            <span className="text-sm text-slate-600">Active</span>
          ) : (
            <Badge tone="gray">{ACCOUNT_STATUS_LABEL[r.distributor.accountStatus]}</Badge>
          ),
      },
      {
        key: 'mappedAt',
        header: 'Since',
        sortKey: 'mappedAt',
        cell: (r) => (
          <span className="text-xs whitespace-nowrap text-slate-500">
            {r.mappedAt ? formatDateTime(r.mappedAt) : '—'}
            {r.mappedBy ? <span className="block">by {r.mappedBy.name}</span> : null}
          </span>
        ),
      },
      ...(canEdit
        ? [
            {
              key: 'removeNow',
              header: <span className="sr-only">Actions</span>,
              className: 'text-right',
              cell: (r: MappingRow) => (
                <Button
                  type="button"
                  variant="ghost"
                  className="px-2 py-1 text-red-700"
                  aria-label={`Remove ${r.distributor.businessName} now`}
                  onClick={() => onRemoveNow(r)}
                >
                  Remove now
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canEdit, canPick, removing, onToggle, onRemoveNow],
  );

  return (
    <section aria-label="Assigned to this officer" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900">Assigned to this officer{list.meta ? ` (${list.meta.total})` : ''}</h2>
        <SearchInput
          className="w-full sm:w-60"
          value={list.params.search}
          onChange={(search) => list.setParams({ search })}
          placeholder="Search assigned distributors"
        />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.distributor.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: list.params.sortBy, sortOrder: list.params.sortOrder }}
        onSortChange={(s) => list.setParams(s)}
        rowClassName={(r) => (removing.has(r.distributor.id) ? 'bg-red-50/60' : undefined)}
        emptyTitle={list.params.search ? 'No distributors found' : 'No distributors assigned'}
        emptyText={list.params.search ? 'Try a different search.' : 'Add distributors from the list on the right.'}
        footer={
          list.meta && (
            <Pagination
              meta={list.meta}
              onPageChange={(page) => list.setParams({ page })}
              onLimitChange={(limit) => list.setParams({ limit })}
            />
          )
        }
      />
    </section>
  );
}

/** Right: active distributors to add (search, role, location, mapped / unmapped). */
function SearchPanel({
  officerId,
  officerName,
  version,
  canEdit,
  adding,
  onToggle,
}: {
  officerId: string;
  officerName: string | null;
  version: number;
  canEdit: boolean;
  adding: Map<string, MappingRow>;
  onToggle(row: MappingRow, on: boolean): void;
}) {
  const { can } = useCan();
  const list = useListQuery<MappingRow>({
    fetcher: (q, signal) => officerMappingApi.list(q, signal),
    defaultSort: { sortBy: 'businessName', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: ['tierId', 'locationId', 'mapped'],
    syncUrl: false,
  });
  useReloadOn(version, list.reload);
  const f = list.params.filters;
  const setFilter = (patch: Record<string, string>) => list.setParams({ filters: patch });
  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  const [locationKey, setLocationKey] = useState(0);

  const columns = useMemo<Column<MappingRow>[]>(
    () => [
      ...(canEdit
        ? [
            {
              key: 'pick',
              header: <span className="sr-only">Add</span>,
              cell: (r: MappingRow) => (
                <Checkbox
                  aria-label={`Add ${r.distributor.businessName}`}
                  disabled={r.officer?.id === officerId}
                  checked={r.officer?.id === officerId || adding.has(r.distributor.id)}
                  onChange={(e) => onToggle(r, e.target.checked)}
                />
              ),
            },
          ]
        : []),
      { key: 'distributor', header: 'Distributor', sortKey: 'businessName', cell: (r) => <DistributorLine d={r.distributor} /> },
      {
        key: 'officer',
        header: 'Officer',
        cell: (r) =>
          !r.officer ? (
            <span className="text-sm text-slate-400">Not assigned</span>
          ) : r.officer.id === officerId ? (
            <Badge tone="green">Assigned to {officerName ?? 'this officer'}</Badge>
          ) : (
            <span className="text-sm text-amber-800">Current: {officerRefLabel(r.officer)}</span>
          ),
      },
    ],
    [canEdit, officerId, officerName, adding, onToggle],
  );

  return (
    <section aria-label="Find distributors" className="space-y-3">
      <h2 className="text-sm font-semibold text-slate-900">Add distributors</h2>
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          className="w-full sm:w-60"
          value={list.params.search}
          onChange={(search) => list.setParams({ search })}
          placeholder="Search name, code or mobile"
        />
        {can('tiers:list') && (
          <Select
            searchable
            className="w-40"
            aria-label="Role"
            placeholder="All roles"
            options={[
              ...(tiers.data ?? []).filter((t) => t.isActive || t.id === f.tierId).map((t) => ({ value: t.id, label: t.name })),
              ...(f.tierId && !tiers.data?.some((t) => t.id === f.tierId) ? [{ value: f.tierId, label: 'Chosen role' }] : []),
            ]}
            value={f.tierId}
            onChange={(e) => setFilter({ tierId: e.target.value })}
          />
        )}
        <Select
          className="w-56"
          aria-label="Mapping"
          placeholder="Assigned or not"
          options={MAPPED_OPTIONS}
          value={f.mapped}
          onChange={(e) => setFilter({ mapped: e.target.value })}
        />
        <ResetFiltersButton
          active={list.hasFilters([])}
          onClick={() => {
            list.clearFilters([]);
            setLocationKey((k) => k + 1);
          }}
        />
      </div>
      {can('locations:list') && (
        <LocationFilter key={locationKey} active={!!f.locationId} onChange={(locationId) => setFilter({ locationId })} />
      )}
      <p className="text-xs text-slate-500">Active distributor accounts only.</p>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.distributor.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: list.params.sortBy, sortOrder: list.params.sortOrder }}
        onSortChange={(s) => list.setParams(s)}
        rowClassName={(r) => (adding.has(r.distributor.id) ? 'bg-emerald-50/60' : undefined)}
        emptyTitle="No distributors found"
        emptyText={list.hasFilters([]) ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination
              meta={list.meta}
              onPageChange={(page) => list.setParams({ page })}
              onLimitChange={(limit) => list.setParams({ limit })}
            />
          )
        }
      />
    </section>
  );
}

const HISTORY_FILTERS = ['distributorId', 'officerId', 'action', 'source', 'from', 'to'] as const;
const ACTIONS: MappingAction[] = ['ASSIGNED', 'MOVED', 'REMOVED'];
const SOURCES: MappingSource[] = ['MAPPING_SCREEN', 'DISTRIBUTOR_FORM', 'OFFICER_DEACTIVATION'];

/** History tab: every add / move / remove, newest first. */
function MappingHistory({ officers }: { officers: MappingOfficer[] | null }) {
  const { can } = useCan();
  const list = useListQuery<MappingHistoryRow>({
    // The history is always newest first (no sort parameters).
    fetcher: ({ sortBy: _sortBy, sortOrder: _sortOrder, ...q }, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : officerMappingApi.history(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: HISTORY_FILTERS,
    syncUrl: false,
  });
  const f = list.params.filters;
  const setFilter = (patch: Record<string, string>) => list.setParams({ filters: patch });
  const rangeBad = badRange(f.from, f.to);

  const columns = useMemo<Column<MappingHistoryRow>[]>(
    () => [
      { key: 'at', header: 'Date', cell: (h) => <span className="text-sm whitespace-nowrap">{formatDateTime(h.at)}</span> },
      {
        key: 'distributor',
        header: 'Distributor',
        cell: (h) => (
          <span className="block min-w-40">
            <span className="block font-medium text-slate-900">{h.distributor.businessName}</span>
            <span className="block font-mono text-xs text-slate-500">{h.distributor.code}</span>
          </span>
        ),
      },
      { key: 'action', header: 'Action', cell: (h) => <Badge tone={ACTION_TONE[h.action]}>{MAPPING_ACTION_LABEL[h.action]}</Badge> },
      {
        key: 'officers',
        header: 'From → To',
        cell: (h) => (
          <span className="inline-flex flex-wrap items-center gap-1 text-sm">
            {officerRefLabel(h.fromOfficer)} <ArrowRight className="size-3.5 text-slate-400" aria-label="to" />{' '}
            {officerRefLabel(h.toOfficer)}
          </span>
        ),
      },
      { key: 'source', header: 'Source', cell: (h) => <span className="text-sm">{MAPPING_SOURCE_LABEL[h.source]}</span> },
      { key: 'by', header: 'By', cell: (h) => <span className="text-sm">{h.by?.name ?? '—'}</span> },
      {
        key: 'reason',
        header: 'Reason',
        cell: (h) => (
          <span className="line-clamp-2 max-w-60 text-sm text-slate-600" title={h.reason ?? undefined}>
            {h.reason ?? '—'}
          </span>
        ),
      },
    ],
    [],
  );

  return (
    <section aria-label="Mapping history">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {can('distributors:list') && (
          <DistributorPicker
            className="w-64"
            value={f.distributorId ?? ''}
            knownLabel={list.rows.find((h) => h.distributor.id === f.distributorId)?.distributor}
            onChange={(distributorId) => setFilter({ distributorId })}
          />
        )}
        <Select
          searchable
          className="w-64"
          aria-label="Officer (old or new)"
          placeholder="All officers"
          options={[
            ...(officers ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
            ...(f.officerId && !officers?.some((o) => o.id === f.officerId) ? [{ value: f.officerId, label: 'Chosen officer' }] : []),
          ]}
          value={f.officerId}
          onChange={(e) => setFilter({ officerId: e.target.value })}
        />
        <Select
          className="w-36"
          aria-label="Action"
          placeholder="All actions"
          options={ACTIONS.map((a) => ({ value: a, label: MAPPING_ACTION_LABEL[a] }))}
          value={f.action}
          onChange={(e) => setFilter({ action: e.target.value })}
        />
        <Select
          className="w-48"
          aria-label="Source"
          placeholder="All sources"
          options={SOURCES.map((s) => ({ value: s, label: MAPPING_SOURCE_LABEL[s] }))}
          value={f.source}
          onChange={(e) => setFilter({ source: e.target.value })}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <DateRange label="Changed" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(h) => h.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        emptyTitle={rangeBad ? 'Check the dates' : 'No mapping changes found'}
        emptyText={rangeBad ? `Changed: ${BAD_RANGE_MESSAGE.toLowerCase()}.` : list.hasFilters([]) ? 'Try a different filter.' : undefined}
        footer={
          list.meta && (
            <Pagination
              meta={list.meta}
              onPageChange={(page) => list.setParams({ page })}
              onLimitChange={(limit) => list.setParams({ limit })}
            />
          )
        }
      />
    </section>
  );
}
