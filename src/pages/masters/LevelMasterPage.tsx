import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Pencil, Plus, Power, PowerOff, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationsApi, type Location, type LocationLevel, type LocationOption } from '@/api/locations.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';

/** The levels that get their own master screen, and the levels that can sit above them. */
export type MasterLevel = Exclude<LocationLevel, 'STATE'>;
type ParentLevel = Exclude<LocationLevel, 'VILLAGE'>;

const PARENTS: Record<MasterLevel, ParentLevel[]> = {
  DIVISION: ['STATE'],
  DISTRICT: ['STATE', 'DIVISION'],
  TALUKA: ['STATE', 'DIVISION', 'DISTRICT'],
  VILLAGE: ['STATE', 'DIVISION', 'DISTRICT', 'TALUKA'],
};

const PLURAL: Record<LocationLevel, string> = {
  STATE: 'States',
  DIVISION: 'Divisions',
  DISTRICT: 'Districts',
  TALUKA: 'Talukas',
  VILLAGE: 'Villages',
};

const DESCRIPTION: Record<MasterLevel, string> = {
  DIVISION: 'Divisions group the Districts of a State. They are optional: a District may sit directly under its State.',
  DISTRICT: 'Districts of each State, directly under the State or under one of its Divisions.',
  TALUKA: 'Talukas of each District.',
  VILLAGE: 'Villages of each Taluka, with their LGD code and coordinates (used when weather for the farm pin is unavailable).',
};

/** URL filter key of each parent level. */
const FILTER_KEY: Record<ParentLevel, string> = { STATE: 'stateId', DIVISION: 'divisionId', DISTRICT: 'districtId', TALUKA: 'talukaId' };
const FILTERS = ['stateId', 'divisionId', 'districtId', 'talukaId', 'status'] as const;

/** Chosen parent per level ('' / missing = none). */
type Chain = Partial<Record<ParentLevel, string>>;

/** Division is the only optional parent: a District may sit directly under its State. */
const isRequired = (l: ParentLevel) => l !== 'DIVISION';
const deepest = (chain: Chain, parents: ParentLevel[]) => [...parents].reverse().reduce<string>((found, l) => found || chain[l] || '', '');
/** Clear every level below `level` after choosing it. */
const pick = (chain: Chain, parents: ParentLevel[], level: ParentLevel, id: string): Chain => {
  const i = parents.indexOf(level);
  const next: Chain = { ...chain, [level]: id };
  for (const l of parents.slice(i + 1)) next[l] = '';
  return next;
};
const pathName = (l: Location, level: LocationLevel) => l.path?.find((p) => p.level === level)?.name;
const NONE = <span className="text-slate-400">—</span>;

/** Districts of a Division, or — with no Division — those directly under the State (plus, with `all`, those of its Divisions). */
async function districtOptions(stateId: string, divisionId: string, all: boolean): Promise<LocationOption[]> {
  if (divisionId) return locationsApi.options(divisionId, 'DISTRICT');
  const direct = await locationsApi.options(stateId, 'DISTRICT');
  if (!all) return direct;
  const divisions = await locationsApi.options(stateId, 'DIVISION');
  const nested = await Promise.all(divisions.map((d) => locationsApi.options(d.id, 'DISTRICT')));
  return [...direct, ...nested.flat()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Active options for each parent select, reloaded as the chain above changes. */
function useChainOptions(chain: Chain, parents: ParentLevel[], enabled: boolean, allDistricts: boolean) {
  const has = (l: ParentLevel) => enabled && parents.includes(l);
  const state = chain.STATE ?? '';
  const division = chain.DIVISION ?? '';
  const district = chain.DISTRICT ?? '';
  const none = () => Promise.resolve<LocationOption[]>([]);
  const states = useAsync(() => locationsApi.options('root', 'STATE'), [], has('STATE'));
  const divisions = useAsync(() => (state ? locationsApi.options(state, 'DIVISION') : none()), [state], has('DIVISION'));
  const districts = useAsync(
    () => (state ? districtOptions(state, division, allDistricts) : none()),
    [state, division, allDistricts],
    has('DISTRICT'),
  );
  const talukas = useAsync(() => (district ? locationsApi.options(district, 'TALUKA') : none()), [district], has('TALUKA'));
  const error = states.error ?? divisions.error ?? districts.error ?? talukas.error;
  return {
    options: {
      STATE: states.data ?? [],
      DIVISION: state ? (divisions.data ?? []) : [],
      DISTRICT: state ? (districts.data ?? []) : [],
      TALUKA: district ? (talukas.data ?? []) : [],
    } as Record<ParentLevel, LocationOption[]>,
    error,
  };
}

/** A select is usable once the level above it (ignoring the optional Division) is chosen. */
function upperChosen(chain: Chain, parents: ParentLevel[], level: ParentLevel) {
  const above = parents.slice(0, parents.indexOf(level)).filter(isRequired);
  return above.every((l) => !!chain[l]);
}

/**
 * Master screen for one location level (Division / District / Taluka / Village): a flat, paged
 * list filtered by cascading parent selects, with add / edit / activate / delete. Same data and
 * permissions (locations:*) as the Locations tree.
 */
export function LevelMasterPage({ level }: { level: MasterLevel }) {
  const { can } = useCan();
  const parents = PARENTS[level];
  const isVillage = level === 'VILLAGE';

  const list = useListQuery<Location>({
    fetcher: (q, signal) => {
      const { stateId, divisionId, districtId, talukaId, ...rest } = q;
      const ancestorId = String(talukaId || districtId || divisionId || stateId || '');
      return locationsApi.list({ ...rest, level, ...(ancestorId ? { ancestorId } : {}) }, signal);
    },
    defaultSort: { sortBy: 'name', sortOrder: 'asc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;

  const filterChain: Chain = Object.fromEntries(parents.map((l) => [l, params.filters[FILTER_KEY[l]] ?? '']));
  const filterOpts = useChainOptions(filterChain, parents, true, true);
  const setFilter = (l: ParentLevel, id: string) => {
    const next = pick(filterChain, parents, l, id);
    setParams({ filters: Object.fromEntries(parents.map((p) => [FILTER_KEY[p], next[p] ?? ''])) });
  };

  const [editing, setEditing] = useState<Location | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Location | null>(null);
  const [deactivating, setDeactivating] = useState<Location | null>(null);

  const setStatus = async (l: Location, isActive: boolean) => {
    const updated = await locationsApi.setStatus(l.id, isActive);
    updateRow((x) => x.id === l.id, { ...l, ...updated, path: updated.path ?? l.path });
    toast.success(`${l.name} ${isActive ? 'activated' : 'deactivated'}`);
    if (updated.alsoDeactivated) toast.info(`${updated.alsoDeactivated} location(s) below it were deactivated too`);
  };

  const columns = useMemo<Column<Location>[]>(() => {
    const cols: Column<Location>[] = [
      { key: 'name', header: 'Name', sortKey: 'name', cell: (l) => <span className="font-medium text-slate-900">{l.name}</span> },
      ...parents.map<Column<Location>>((p) => ({
        key: `path-${p}`,
        header: LEVEL_LABEL[p],
        cell: (l) => pathName(l, p) ?? NONE,
      })),
      {
        key: 'code',
        header: 'LGD Code',
        sortKey: 'code',
        cell: (l) => (l.code ? <code className="font-mono text-xs text-slate-600">{l.code}</code> : NONE),
      },
    ];
    if (isVillage) {
      cols.push(
        { key: 'latitude', header: 'Latitude', cell: (l) => l.latitude ?? NONE },
        { key: 'longitude', header: 'Longitude', cell: (l) => l.longitude ?? NONE },
      );
    }
    cols.push(
      {
        key: 'status',
        header: 'Status',
        cell: (l) => <Badge tone={l.isActive ? 'green' : 'gray'}>{l.isActive ? 'Active' : 'Inactive'}</Badge>,
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (l) => (
          <RowActions
            label={`Actions for ${l.name}`}
            actions={[
              { label: 'Edit', icon: Pencil, hidden: !can('locations:edit'), onClick: () => setEditing(l) },
              {
                label: l.isActive ? 'Deactivate' : 'Activate',
                icon: l.isActive ? PowerOff : Power,
                hidden: !can('locations:edit'),
                onClick: () => (l.isActive ? setDeactivating(l) : void setStatus(l, true).catch((e) => toast.error(toApiError(e).message))),
              },
              {
                label: 'Delete',
                icon: Trash2,
                danger: true,
                hidden: !can('locations:delete'),
                disabled: l.childCount > 0,
                hint: l.childCount > 0 ? `Has ${l.childCount} sub-location(s). Deactivate it instead.` : undefined,
                onClick: () => setDeleting(l),
              },
            ]}
          />
        ),
      },
    );
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, level, updateRow]);

  const filtered = !!params.search || !!params.filters.status || parents.some((l) => !!filterChain[l]);
  const label = LEVEL_LABEL[level];

  return (
    <>
      <PageHeader
        title={PLURAL[level]}
        description={DESCRIPTION[level]}
        actions={
          can('locations:create') && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> Add {label}
            </Button>
          )
        }
      />

      {filterOpts.error && (
        <div className="mb-4">
          <Alert tone="error">{filterOpts.error}</Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {parents.map((p) => (
          <Select
            key={p}
            className="w-44"
            aria-label={`Filter by ${LEVEL_LABEL[p]}`}
            placeholder={`All ${PLURAL[p]}`}
            disabled={!upperChosen(filterChain, parents, p)}
            options={filterOpts.options[p].map((o) => ({ value: o.id, label: o.name }))}
            value={filterChain[p] ?? ''}
            onChange={(e) => setFilter(p, e.target.value)}
          />
        ))}
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name or LGD code"
        />
        <Select
          className="w-36"
          aria-label="Filter by status"
          placeholder="All statuses"
          options={[
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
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
        emptyTitle={`No ${PLURAL[level]} found`}
        emptyText={filtered ? 'Try a different search or filter.' : `Add the first ${label.toLowerCase()} with "Add ${label}".`}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <LevelFormModal
        level={level}
        target={editing}
        prefillId={deepest(filterChain, parents)}
        onClose={() => setEditing(null)}
        onSaved={reload}
      />
      <ConfirmDialog
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        title={`Deactivate ${label.toLowerCase()}`}
        confirmLabel="Deactivate"
        message={
          deactivating && (
            <>
              Deactivate {label} <strong>{deactivating.name}</strong>?{!isVillage && ' Every location below it is deactivated too.'} It
              stops appearing in pickers; existing records keep it.
            </>
          )
        }
        onConfirm={() => setStatus(deactivating!, false)}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete location"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete {label} <strong>{deleting.name}</strong>? You can restore it from the Deleted list on the Locations page. If it is in
              use, deactivate it instead.
            </>
          )
        }
        onConfirm={async () => {
          await locationsApi.remove(deleting!.id);
          toast.success(`${deleting!.name} deleted`);
          reload();
        }}
      />
    </>
  );
}

type FormErrors = Partial<Record<ParentLevel | 'name' | 'code' | 'latitude' | 'longitude', string>>;

function LevelFormModal({
  level,
  target,
  prefillId,
  onClose,
  onSaved,
}: {
  level: MasterLevel;
  /** A row to edit, 'new' to add one, null when closed. */
  target: Location | 'new' | null;
  /** Deepest parent chosen in the page filters: the new location's parents start from it. */
  prefillId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = target && target !== 'new' ? target : null;
  const adding = target === 'new';
  const parents = PARENTS[level];
  const isVillage = level === 'VILLAGE';
  const label = LEVEL_LABEL[level];

  const [chain, setChain] = useState<Chain>({});
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { options, error: optionsError } = useChainOptions(chain, parents, adding, false);

  useEffect(() => {
    if (!target) return;
    const fromPath = (path: { id: string; level: LocationLevel }[]): Chain =>
      Object.fromEntries(parents.map((l) => [l, path.find((p) => p.level === l)?.id ?? '']));
    setChain(editing ? fromPath(editing.path ?? []) : {});
    setName(editing?.name ?? '');
    setCode(editing?.code ?? '');
    setLat(editing?.latitude?.toString() ?? '');
    setLng(editing?.longitude?.toString() ?? '');
    setErrors({});
    setError(null);
    if (editing || !prefillId) return;
    // Start the parent selects from the page filters (and the Division above a chosen District).
    let live = true;
    locationsApi
      .get(prefillId)
      .then((d) => live && setChain(fromPath([...d.path, { id: d.id, level: d.level }])))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: FormErrors = {};
    if (adding) for (const l of parents) if (isRequired(l) && !chain[l]) fe[l] = `Choose a ${LEVEL_LABEL[l]}`;
    if (name.trim().length < 2 || name.trim().length > 100) fe.name = 'Name must be 2–100 characters';
    if (code.trim() && !/^\d{1,20}$/.test(code.trim())) fe.code = 'Digits only, up to 20';
    const la = lat.trim() === '' ? null : Number(lat);
    const ln = lng.trim() === '' ? null : Number(lng);
    if (isVillage) {
      if ((la === null) !== (ln === null)) fe.latitude = 'Give both latitude and longitude, or neither';
      else {
        if (la !== null && (Number.isNaN(la) || la < -90 || la > 90)) fe.latitude = 'Latitude from -90 to 90';
        if (ln !== null && (Number.isNaN(ln) || ln < -180 || ln > 180)) fe.longitude = 'Longitude from -180 to 180';
      }
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;

    const coords = isVillage ? { latitude: la, longitude: ln } : {};
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await locationsApi.update(editing.id, { name: name.trim(), code: code.trim() || null, ...coords });
        toast.success(`${label} ${name.trim()} updated`);
      } else {
        await locationsApi.create({ parentId: deepest(chain, parents), level, name: name.trim(), code: code.trim() || null, ...coords });
        toast.success(`${label} ${name.trim()} added`);
      }
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const fields = apiErr.fieldErrors;
      const server: FormErrors = {};
      for (const k of ['name', 'code', 'latitude', 'longitude'] as const) {
        const m = fields[`body.${k}`] ?? fields[k];
        if (m) server[k] = m;
      }
      if (apiErr.status === 409 && !Object.keys(server).length) {
        if (/LGD code/i.test(apiErr.message)) server.code = apiErr.message;
        else server.name = apiErr.message;
      }
      setErrors(server);
      if (!Object.keys(server).length) setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  const placeholder = (l: ParentLevel) => {
    if (editing) return '—';
    if (l === 'DIVISION') return level === 'DISTRICT' ? 'None – directly under the State' : 'None – Districts directly under the State';
    return `Select ${LEVEL_LABEL[l]}`;
  };
  const optionsFor = (l: ParentLevel) => {
    if (!editing) return options[l].map((o) => ({ value: o.id, label: o.name }));
    const p = editing.path?.find((x) => x.level === l);
    return p ? [{ value: p.id, label: p.name }] : [];
  };

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={saving}
      size="md"
      title={editing ? `Edit ${label} ${editing.name}` : `Add ${label}`}
      description={editing ? 'The level and parent of a location cannot be changed.' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="level-location-form" loading={saving}>
            {editing ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="level-location-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {optionsError && adding && <Alert tone="error">{optionsError}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          {parents.map((l) => (
            <Select
              key={l}
              label={isRequired(l) ? LEVEL_LABEL[l] : `${LEVEL_LABEL[l]} (optional)`}
              required={isRequired(l)}
              placeholder={placeholder(l)}
              disabled={!!editing || !upperChosen(chain, parents, l)}
              options={optionsFor(l)}
              value={chain[l] ?? ''}
              error={errors[l]}
              onChange={(e) => {
                setChain(pick(chain, parents, l, e.target.value));
                setErrors((x) => ({ ...x, [l]: undefined }));
              }}
            />
          ))}
        </div>
        <TextField label="Name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={100} autoFocus />
        <TextField
          label="LGD Code (optional)"
          value={code}
          inputMode="numeric"
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          error={errors.code}
          hint="Government Local Government Directory code, digits only. Unique for this level."
          maxLength={20}
        />
        {isVillage && (
          <div className="grid grid-cols-2 gap-3">
            <TextField
              label="Latitude (optional)"
              inputMode="decimal"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
              error={errors.latitude}
              placeholder="18.5204"
            />
            <TextField
              label="Longitude (optional)"
              inputMode="decimal"
              value={lng}
              onChange={(e) => setLng(e.target.value)}
              error={errors.longitude}
              placeholder="73.8567"
              hint="Used when weather for the farm pin is unavailable."
            />
          </div>
        )}
      </form>
    </Modal>
  );
}

export const DivisionsPage = () => <LevelMasterPage level="DIVISION" />;
export const DistrictsPage = () => <LevelMasterPage level="DISTRICT" />;
export const TalukasPage = () => <LevelMasterPage level="TALUKA" />;
export const VillagesPage = () => <LevelMasterPage level="VILLAGE" />;
