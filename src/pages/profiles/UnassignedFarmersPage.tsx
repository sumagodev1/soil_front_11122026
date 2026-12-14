import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Eye, UserPlus, X } from 'lucide-react';
import { farmerManagementApi, type UnassignedFarmer, type UnassignedReason } from '@/api/farmerManagement.api';
import { ACCOUNT_STATUS_LABEL, PROFILE_STATUS_LABEL, type AccountStatus } from '@/api/profiles.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { BULK_ASSIGN_MAX, BulkAssignModal, type AssignTarget } from './BulkAssignModal';
import { LocationFilter } from './LocationFilter';

const FILTERS = ['missing', 'locationId', 'source'] as const;

type Missing = 'any' | 'officer' | 'distributor';
const MISSING: Missing[] = ['any', 'officer', 'distributor'];
const MISSING_LABEL: Record<Missing, string> = {
  any: 'Officer or distributor',
  officer: 'Officer missing',
  distributor: 'Distributor missing',
};

const REASON_LABEL: Record<UnassignedReason, { label: string; tone: BadgeTone; hint: string }> = {
  NO_OFFICER: { label: 'No officer', tone: 'amber', hint: 'No SCT officer is assigned.' },
  OFFICER_INACTIVE: { label: 'Officer inactive', tone: 'red', hint: 'The assigned officer is deleted or not active.' },
  OFFICER_OUT_OF_AREA: { label: 'Officer outside district', tone: 'amber', hint: 'The officer’s districts do not include the village.' },
  NO_DISTRIBUTOR: { label: 'No distributor', tone: 'amber', hint: 'No distributor is assigned.' },
  DISTRIBUTOR_INACTIVE: { label: 'Distributor inactive', tone: 'red', hint: 'The assigned distributor is deleted or not active.' },
  DISTRIBUTOR_OUT_OF_AREA: {
    label: 'Distributor outside area',
    tone: 'amber',
    hint: 'None of the distributor’s areas covers the village.',
  },
};

/**
 * Unassigned Farmers (Admin Panel §6.2): farmers without a working Officer and/or Distributor
 * (none, inactive, or not covering the village). Assign one farmer or a selection at once.
 * Needs farmers:list; assigning one farmer needs farmers:edit (its choices come from
 * GET /farmers/:id/assignment-options). Selecting several and Bulk assign also need officers:list and
 * distributors:list (the pickers list every officer / distributor); the location filter needs
 * locations:list; the record page farmers:view.
 */
export function UnassignedFarmersPage() {
  const { can } = useCan();
  const navigate = useNavigate();
  const canEdit = can('farmers:edit');
  const canView = can('farmers:view');
  /** Bulk assign lists every officer and distributor, so it also needs both list permissions. */
  const canBulk = canEdit && can('officers:list') && can('distributors:list');
  const canFilterLocation = can('locations:list');
  const list = useListQuery<UnassignedFarmer>({
    fetcher: (q, signal) => farmerManagementApi.unassigned({ missing: 'any', ...q }, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const missing = (MISSING as string[]).includes(params.filters.missing!) ? (params.filters.missing as Missing) : 'any';

  /** Selected farmers by id; kept across pages and filters until assigned or cleared. */
  const [selected, setSelected] = useState<Map<string, UnassignedFarmer>>(() => new Map());
  const [assigning, setAssigning] = useState<AssignTarget[] | null>(null);
  const [locationKey, setLocationKey] = useState(0);

  const toggle = (rowsToToggle: UnassignedFarmer[], on: boolean) =>
    setSelected((prev) => {
      const next = new Map(prev);
      for (const f of rowsToToggle) {
        if (on) next.set(f.id, f);
        else next.delete(f.id);
      }
      return next;
    });
  const pageSelected = rows.filter((f) => selected.has(f.id)).length;

  const columns = useMemo<Column<UnassignedFarmer>[]>(() => {
    const cols: Column<UnassignedFarmer>[] = [];
    if (canBulk) {
      cols.push({
        key: 'select',
        header: (
          <Checkbox
            aria-label="Select all on this page"
            checked={rows.length > 0 && pageSelected === rows.length}
            indeterminate={pageSelected > 0 && pageSelected < rows.length}
            disabled={!rows.length}
            onChange={(e) => toggle(rows, e.target.checked)}
          />
        ),
        className: 'w-10',
        cell: (f) => (
          <Checkbox aria-label={`Select ${f.name}`} checked={selected.has(f.id)} onChange={(e) => toggle([f], e.target.checked)} />
        ),
      });
    }
    cols.push(
      {
        key: 'name',
        header: 'Farmer',
        sortKey: 'firstName',
        cell: (f) => (
          <div className="min-w-40">
            <p className="flex items-center gap-1.5 font-medium text-slate-900">
              {f.name} {f.isNew && <Badge tone="green">New</Badge>}
            </p>
            <p className="font-mono text-xs text-slate-500">{f.code}</p>
          </div>
        ),
      },
      { key: 'mobile', header: 'Mobile', cell: (f) => <span className="whitespace-nowrap tabular-nums">{f.mobile}</span> },
      {
        key: 'village',
        header: 'Village',
        cell: (f) => {
          const [village, ...rest] = f.villagePath.split(', ');
          return (
            <div className="min-w-36">
              <p className="text-sm text-slate-800">{village}</p>
              <p className="line-clamp-1 text-xs text-slate-500" title={f.villagePath}>
                {rest.join(', ')}
              </p>
            </div>
          );
        },
      },
      {
        key: 'officer',
        header: 'Officer',
        cell: (f) =>
          f.officer ? (
            <div>
              <p className="text-sm">{f.officer.name}</p>
              {f.officer.status !== 'ACTIVE' && <p className="text-xs text-red-600">{PROFILE_STATUS_LABEL[f.officer.status]}</p>}
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'distributor',
        header: 'Distributor',
        cell: (f) =>
          f.distributor ? (
            <div>
              <p className="text-sm">{f.distributor.businessName}</p>
              {f.distributor.accountStatus !== 'ACTIVE' && (
                <p className="text-xs text-red-600">
                  {ACCOUNT_STATUS_LABEL[f.distributor.accountStatus as AccountStatus] ?? f.distributor.accountStatus}
                </p>
              )}
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'reasons',
        header: 'Why',
        cell: (f) => (
          <div className="flex max-w-56 flex-wrap gap-1">
            {f.reasons.map((r) => (
              <Badge key={r} tone={REASON_LABEL[r]?.tone ?? 'gray'} title={REASON_LABEL[r]?.hint}>
                {REASON_LABEL[r]?.label ?? r}
              </Badge>
            ))}
          </div>
        ),
      },
      {
        key: 'source',
        header: 'Added',
        cell: (f) => <Badge tone={f.source === 'APP' ? 'blue' : 'gray'}>{f.source === 'APP' ? 'Self-registered' : 'Manual'}</Badge>,
      },
      {
        key: 'createdAt',
        header: 'Registered',
        sortKey: 'createdAt',
        cell: (f) => <span className="whitespace-nowrap text-slate-600">{formatDate(f.createdAt)}</span>,
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (f) => (
          <RowActions
            label={`Actions for ${f.name}`}
            actions={[
              { label: 'Assign', icon: UserPlus, hidden: !canEdit, onClick: () => setAssigning([f]) },
              { label: 'Open record', icon: Eye, hidden: !canView, onClick: () => navigate(`/profiles/farmers/${f.id}`) },
            ]}
          />
        ),
      },
    );
    return cols;
    // toggle only uses setSelected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canEdit, canBulk, canView, navigate, rows, selected, pageSelected]);

  const clearAll = () => {
    list.clearFilters([]);
    setLocationKey((k) => k + 1);
  };

  return (
    <>
      <PageHeader
        title="Unassigned Farmers"
        description="Farmers without a working SCT officer or distributor: none chosen, no longer active, or not covering the farmer’s village."
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Missing">
          {MISSING.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={missing === v}
              onClick={() => setParams({ filters: { missing: v === 'any' ? '' : v } })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                missing === v ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
              )}
            >
              {MISSING_LABEL[v]}
            </button>
          ))}
        </div>
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, mobile or Farmer ID"
        />
        <Select
          className="w-44"
          aria-label="Source"
          placeholder="Manual and app"
          options={[
            { value: 'MANUAL', label: 'Added manually' },
            { value: 'APP', label: 'Self-registered' },
          ]}
          value={params.filters.source}
          onChange={(e) => setParams({ filters: { source: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters([])} onClick={clearAll} />
      </div>
      {canFilterLocation && (
        <div className="mb-4">
          <LocationFilter
            key={locationKey}
            active={!!params.filters.locationId}
            onChange={(locationId) => setParams({ filters: { locationId } })}
          />
        </div>
      )}

      {canBulk && (
        <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="text-slate-600" aria-live="polite">
            {selected.size ? `${selected.size} selected` : 'Select farmers to assign them together.'}
          </span>
          {selected.size > 0 && (
            <Button variant="ghost" onClick={() => setSelected(new Map())}>
              <X className="size-4" /> Clear selection
            </Button>
          )}
          <Button
            className="ml-auto"
            disabled={!selected.size || selected.size > BULK_ASSIGN_MAX}
            title={selected.size > BULK_ASSIGN_MAX ? `At most ${BULK_ASSIGN_MAX} farmers at a time` : undefined}
            onClick={() => setAssigning([...selected.values()])}
          >
            <UserPlus className="size-4" /> Bulk assign
          </Button>
        </div>
      )}

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(f) => f.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (f) => navigate(`/profiles/farmers/${f.id}`) : undefined}
        emptyTitle={list.hasFilters([]) ? 'No farmers found' : 'Every farmer has a working officer and distributor'}
        emptyText={list.hasFilters([]) ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <BulkAssignModal
        farmers={assigning}
        onClose={() => setAssigning(null)}
        onDone={(ids) => {
          setSelected((prev) => {
            const next = new Map(prev);
            for (const id of ids) next.delete(id);
            return next;
          });
          reload();
        }}
      />
    </>
  );
}
