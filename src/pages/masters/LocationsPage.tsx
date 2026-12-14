import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ArchiveRestore, ChevronRight, FileUp, FolderOpen, MapPin, Pencil, Plus, Trash2 } from 'lucide-react';
import { LocationImportModal } from './LocationImportModal';
import { LocationsFlatView } from './LocationsFlatView';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationsApi, type Location, type LocationDetail, type LocationLevel } from '@/api/locations.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { LiveDeletedToggle, useLiveOrDeleted } from '@/components/common/LiveDeletedToggle';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { Tabs } from '@/components/common/Tabs';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';

const FILTERS = ['parentId', 'status', 'show'] as const;

const LEVEL_TONE: Record<LocationLevel, BadgeTone> = {
  STATE: 'brand',
  DIVISION: 'blue',
  DISTRICT: 'amber',
  TALUKA: 'green',
  VILLAGE: 'gray',
};

type LocationsTab = 'flat' | 'tree';

/**
 * SCT location master (RBAC permissions locations:*), in two views:
 * - "All locations" (default): one row per Village with State | Division | District | Taluka |
 *   Village | Village LGD Code | Latitude | Longitude, the same columns as the Excel import.
 * - "Browse tree" (?view=tree): one level at a time, States down to Villages.
 */
export function LocationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: LocationsTab = searchParams.get('view') === 'tree' ? 'tree' : 'flat';
  const tabs = (
    <Tabs<LocationsTab>
      items={[
        { value: 'flat', label: 'All locations' },
        { value: 'tree', label: 'Browse tree' },
      ]}
      value={tab}
      // Paging and filters belong to the view being left.
      onChange={(v) => setSearchParams(v === 'tree' ? { view: 'tree' } : {})}
    />
  );
  return tab === 'tree' ? <LocationsTreeView tabs={tabs} /> : <LocationsFlatView tabs={tabs} />;
}

/** Browse one level at a time: States, then the Divisions/Districts of a State, and so on down to Villages. */
function LocationsTreeView({ tabs }: { tabs: ReactNode }) {
  const { can } = useCan();
  const [view, setView] = useLiveOrDeleted(can('locations:delete'));
  const deletedView = view === 'deleted';

  const list = useListQuery<Location>({
    fetcher: (q, signal) => {
      const { parentId, show, ...rest } = q;
      return locationsApi.list({ ...rest, parentId: parentId || 'root', ...(show === 'deleted' ? { deleted: 'true' } : {}) }, signal);
    },
    defaultSort: { sortBy: 'name', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const parentId = params.filters.parentId || null;

  // The location being browsed: its path for the breadcrumb, and which levels may be added under it.
  const current = useAsync<LocationDetail | null>(() => (parentId ? locationsApi.get(parentId) : Promise.resolve(null)), [parentId]);
  const addLevels: LocationLevel[] = parentId ? (current.data?.childLevels ?? []) : ['STATE'];
  const here = current.data;

  const [editing, setEditing] = useState<Location | { level: LocationLevel[] } | null>(null);
  const [deleting, setDeleting] = useState<Location | null>(null);
  const [restoring, setRestoring] = useState<Location | null>(null);
  const [importing, setImporting] = useState(false);

  const open = (id: string | null) => setParams({ search: '', filters: { parentId: id ?? '', status: '' } });

  const columns = useMemo<Column<Location>[]>(() => {
    const cols: Column<Location>[] = [
      {
        key: 'name',
        header: 'Name',
        sortKey: 'name',
        cell: (l) => (
          <div className="flex min-w-48 items-center gap-2">
            {l.level !== 'VILLAGE' && !deletedView ? (
              <button type="button" onClick={() => open(l.id)} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                {l.name}
              </button>
            ) : (
              <span className="font-medium">{l.name}</span>
            )}
            <Badge tone={LEVEL_TONE[l.level]}>{LEVEL_LABEL[l.level]}</Badge>
          </div>
        ),
      },
      {
        key: 'code',
        header: 'LGD code',
        sortKey: 'code',
        cell: (l) =>
          l.code ? <code className="font-mono text-xs text-slate-600">{l.code}</code> : <span className="text-slate-400">—</span>,
      },
      {
        key: 'children',
        header: 'Sub-locations',
        className: 'text-center',
        headerClassName: 'text-center',
        cell: (l) => (l.level === 'VILLAGE' ? <span className="text-slate-400">—</span> : l.childCount),
      },
    ];
    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (l) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(l.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (l) => (
          <StatusToggle
            active={l.isActive}
            entityLabel={`${LEVEL_LABEL[l.level]} ${l.name}`}
            readOnly={!can('locations:edit')}
            onToggle={async (next) => {
              const updated = await locationsApi.setStatus(l.id, next);
              updateRow((x) => x.id === l.id, updated);
              if (updated.alsoDeactivated) toast.info(`${updated.alsoDeactivated} location(s) below it were deactivated too`);
            }}
          />
        ),
      });
    }
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (l) => (
        <RowActions
          label={`Actions for ${l.name}`}
          actions={
            deletedView
              ? [{ label: 'Restore', icon: ArchiveRestore, hidden: !can('locations:delete'), onClick: () => setRestoring(l) }]
              : [
                  { label: 'Open', icon: FolderOpen, hidden: l.level === 'VILLAGE', onClick: () => open(l.id) },
                  { label: 'Edit', icon: Pencil, hidden: !can('locations:edit'), onClick: () => setEditing(l) },
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    hidden: !can('locations:delete'),
                    disabled: l.childCount > 0,
                    hint: l.childCount > 0 ? `Has ${l.childCount} sub-location(s). Deactivate it instead.` : undefined,
                    onClick: () => setDeleting(l),
                  },
                ]
          }
        />
      ),
    });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, deletedView, updateRow]);

  const levelName = parentId ? (here ? `${LEVEL_LABEL[here.level]} ${here.name}` : '') : '';
  const emptyTitle = deletedView
    ? 'No deleted locations here'
    : parentId
      ? `Nothing added under ${here?.name ?? 'this location'} yet`
      : 'No States yet';

  return (
    <>
      <PageHeader
        title="Locations"
        description="State → Division → District → Taluka → Village. Division is optional. A used location is deactivated, never deleted."
        actions={
          !deletedView &&
          can('locations:create') && (
            <div className="flex flex-wrap gap-2">
              {can('locations:edit') && (
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  <FileUp className="size-4" /> Import from Excel
                </Button>
              )}
              {addLevels.length > 0 && (
                <Button onClick={() => setEditing({ level: addLevels })}>
                  <Plus className="size-4" /> Add {addLevels.map((l) => LEVEL_LABEL[l]).join(' / ')}
                </Button>
              )}
            </div>
          )
        }
      />
      {tabs}

      {/* Breadcrumb: where we are in the hierarchy. */}
      <nav aria-label="Location path" className="mb-4 flex flex-wrap items-center gap-1 text-sm">
        <button
          type="button"
          onClick={() => open(null)}
          className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
        >
          <MapPin className="size-4" aria-hidden /> All States
        </button>
        {here &&
          [...here.path, { id: here.id, name: here.name, level: here.level }].map((p, i, all) => (
            <span key={p.id} className="inline-flex items-center gap-1">
              <ChevronRight className="size-4 text-slate-400" aria-hidden />
              {i === all.length - 1 ? (
                <span className="font-semibold text-slate-900" aria-current="page">
                  {p.name} <span className="font-normal text-slate-500">({LEVEL_LABEL[p.level]})</span>
                </span>
              ) : (
                <button type="button" onClick={() => open(p.id)} className="text-brand-700 hover:underline">
                  {p.name}
                </button>
              )}
            </span>
          ))}
      </nav>
      {current.error && (
        <div className="mb-4">
          <Alert tone="error">
            {current.error}{' '}
            <Link to="/masters/locations?view=tree" className="font-medium underline">
              Back to all States
            </Link>
          </Alert>
        </div>
      )}
      {here && !here.isActive && !deletedView && (
        <div className="mb-4">
          <Alert tone="warning">{levelName} is inactive. Activate it before adding locations under it.</Alert>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name or LGD code"
        />
        {!deletedView && (
          <Select
            className="w-40"
            placeholder="All statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
            value={params.filters.status}
            onChange={(e) => setParams({ filters: { status: e.target.value } })}
          />
        )}
        <ResetFiltersButton active={list.hasFilters(['show', 'parentId'])} onClick={() => list.clearFilters(['show', 'parentId'])} />
        {can('locations:delete') && (
          <div className="ml-auto">
            <LiveDeletedToggle value={view} onChange={setView} liveLabel="Locations" />
          </div>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(l) => l.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle={emptyTitle}
        emptyText={params.search || params.filters.status ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <LocationImportModal
        open={importing}
        onClose={() => setImporting(false)}
        onImported={() => {
          reload();
          current.reload();
        }}
      />
      <LocationFormModal
        target={editing}
        parent={here ?? null}
        onClose={() => setEditing(null)}
        onSaved={() => {
          reload();
          current.reload();
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete location"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete {LEVEL_LABEL[deleting.level]} <strong>{deleting.name}</strong>? You can restore it from the Deleted list. If it is in
              use, deactivate it instead.
            </>
          )
        }
        onConfirm={async () => {
          await locationsApi.remove(deleting!.id);
          toast.success(`${deleting!.name} deleted`);
          reload();
          current.reload();
        }}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title="Restore location"
        confirmLabel="Restore"
        tone="primary"
        message={
          restoring && (
            <>
              Restore {LEVEL_LABEL[restoring.level]} <strong>{restoring.name}</strong>? It comes back inactive.
            </>
          )
        }
        onConfirm={async () => {
          await locationsApi.restore(restoring!.id);
          toast.success(`${restoring!.name} restored (inactive)`);
          reload();
        }}
      />
    </>
  );
}

function LocationFormModal({
  target,
  parent,
  onClose,
  onSaved,
}: {
  /** A location to edit, or { level: [...] } to add one under `parent`. */
  target: Location | { level: LocationLevel[] } | null;
  parent: LocationDetail | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = target && 'id' in target ? target : null;
  const levels = target && !('id' in target) ? target.level : [];
  const [level, setLevel] = useState<LocationLevel>('STATE');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [errors, setErrors] = useState<{ name?: string; code?: string; lat?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    setLevel(editing?.level ?? levels[levels.length - 1] ?? 'STATE');
    setName(editing?.name ?? '');
    setCode(editing?.code ?? '');
    setLat(editing?.latitude?.toString() ?? '');
    setLng(editing?.longitude?.toString() ?? '');
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (name.trim().length < 2 || name.trim().length > 100) fe.name = 'Name must be 2–100 characters';
    if (code && !/^\d{1,20}$/.test(code.trim())) fe.code = 'Digits only, up to 20';
    const isVillage = (editing?.level ?? level) === 'VILLAGE';
    const la = lat.trim() === '' ? null : Number(lat);
    const ln = lng.trim() === '' ? null : Number(lng);
    if (isVillage) {
      if ((la === null) !== (ln === null)) fe.lat = 'Give both latitude and longitude, or neither';
      else if (la !== null && (Number.isNaN(la) || la < -90 || la > 90)) fe.lat = 'Latitude from -90 to 90';
      else if (ln !== null && (Number.isNaN(ln) || ln < -180 || ln > 180)) fe.lat = 'Longitude from -180 to 180';
    }
    const coords = isVillage ? { latitude: la, longitude: ln } : {};
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      if (editing) await locationsApi.update(editing.id, { name: name.trim(), code: code.trim() || null, ...coords });
      else await locationsApi.create({ parentId: parent?.id ?? null, level, name: name.trim(), code: code.trim() || null, ...coords });
      toast.success(editing ? 'Location updated' : `${LEVEL_LABEL[level]} ${name.trim()} added`);
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  const title = editing ? `Edit ${LEVEL_LABEL[editing.level]} ${editing.name}` : `Add ${levels.map((l) => LEVEL_LABEL[l]).join(' / ')}`;
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={saving}
      size="sm"
      title={title}
      description={!editing && parent ? `Under ${LEVEL_LABEL[parent.level]} ${parent.name}` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="location-form" loading={saving}>
            {editing ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="location-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!editing && levels.length > 1 && (
          <Select
            label="Level"
            required
            options={levels.map((l) => ({ value: l, label: LEVEL_LABEL[l] }))}
            value={level}
            onChange={(e) => setLevel(e.target.value as LocationLevel)}
          />
        )}
        <TextField
          label="Name"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          maxLength={100}
          autoFocus
        />
        <TextField
          label="LGD code (optional)"
          value={code}
          inputMode="numeric"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          error={errors.code}
          hint="Government Local Government Directory code. Must be unique for this level."
          maxLength={20}
        />
        {(editing?.level ?? level) === 'VILLAGE' && (
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Latitude (optional)"
              inputMode="decimal"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              error={errors.lat}
              placeholder="18.5204"
            />
            <TextField
              label="Longitude (optional)"
              inputMode="decimal"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              placeholder="73.8567"
              hint="Used when weather for the farm pin is unavailable."
            />
          </div>
        )}
      </form>
    </Modal>
  );
}
