import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { FileUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { LocationImportModal } from './LocationImportModal';
import {
  PARENTS,
  PLURAL,
  FILTER_KEY,
  deepest,
  pathName,
  pick,
  upperChosen,
  useChainOptions,
  type Chain,
  type ParentLevel,
} from './locationChain';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationsApi, type Location } from '@/api/locations.api';
import { Alert } from '@/components/common/Alert';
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
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { useAsync } from '@/hooks/useAsync';

/** The parents of a Village, State first — the first four columns of the Excel import template. */
const PARENT_LEVELS = PARENTS.VILLAGE;
const FILTERS = ['stateId', 'divisionId', 'districtId', 'talukaId', 'status'] as const;
const NONE = <span className="text-slate-400">—</span>;

/**
 * "All locations": one row per Village with its whole path — State | Division | District | Taluka |
 * Village | Village LGD Code | Latitude | Longitude, the same columns as the Excel import. A new
 * Village is added together with any parent that does not exist yet (POST /locations/path).
 */
export function LocationsFlatView({ tabs }: { tabs: ReactNode }) {
  const { can } = useCan();
  const canDelete = can('locations:delete');

  const list = useListQuery<Location>({
    fetcher: (q, signal) => {
      const { stateId, divisionId, districtId, talukaId, ...rest } = q;
      const ancestorId = String(talukaId || districtId || divisionId || stateId || '');
      return locationsApi.list(
        {
          ...rest,
          level: 'VILLAGE',
          ...(ancestorId ? { ancestorId } : {}),
        },
        signal,
      );
    },
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;

  const filterChain: Chain = Object.fromEntries(PARENT_LEVELS.map((l) => [l, params.filters[FILTER_KEY[l]] ?? '']));
  const filterOpts = useChainOptions(filterChain, PARENT_LEVELS, true, true);
  const setFilter = (l: ParentLevel, id: string) => {
    const next = pick(filterChain, PARENT_LEVELS, l, id);
    setParams({ filters: Object.fromEntries(PARENT_LEVELS.map((p) => [FILTER_KEY[p], next[p] ?? ''])) });
  };

  const [editing, setEditing] = useState<Location | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Location | null>(null);
  const [deactivating, setDeactivating] = useState<Location | null>(null);
  const [importing, setImporting] = useState(false);

  const setStatus = async (l: Location, isActive: boolean) => {
    const updated = await locationsApi.setStatus(l.id, isActive);
    updateRow((x) => x.id === l.id, { ...l, ...updated, path: updated.path ?? l.path });
    toast.success(`${l.name} ${isActive ? 'activated' : 'deactivated'}`);
    if (updated.alsoDeactivated) toast.info(`${updated.alsoDeactivated} location(s) below it were deactivated too`);
  };

  const columns = useMemo<Column<Location>[]>(() => {
    const cols: Column<Location>[] = [
      ...PARENT_LEVELS.map<Column<Location>>((p) => ({
        key: `path-${p}`,
        header: LEVEL_LABEL[p],
        cell: (l) => pathName(l, p) ?? NONE,
      })),
      { key: 'name', header: 'Village', sortKey: 'name', cell: (l) => <span className="font-medium text-slate-900">{l.name}</span> },
      {
        key: 'code',
        header: 'Village LGD Code',
        sortKey: 'code',
        cell: (l) => (l.code ? <code className="font-mono text-xs text-slate-600">{l.code}</code> : NONE),
      },
      { key: 'latitude', header: 'Latitude', cell: (l) => l.latitude ?? NONE },
      { key: 'longitude', header: 'Longitude', cell: (l) => l.longitude ?? NONE },
    ];
    cols.push({
      key: 'status',
      header: 'Status',
      cell: (l) => (
        <StatusToggle
          active={l.isActive}
          entityLabel={`Village ${l.name}`}
          readOnly={!can('locations:edit')}
          notify={false}
          onToggle={(next) => (next ? setStatus(l, true) : (setDeactivating(l), Promise.resolve()))}
        />
      ),
    });
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (l) => (
        <RowActions
          label={`Actions for ${l.name}`}
          actions={[
            { label: 'Edit', icon: Pencil, hidden: !can('locations:edit'), onClick: () => setEditing(l) },
            {
              label: 'Delete',
              icon: Trash2,
              danger: true,
              hidden: !canDelete,
              disabled: l.childCount > 0,
              hint: l.childCount > 0 ? `Has ${l.childCount} sub-location(s). Deactivate it instead.` : undefined,
              onClick: () => setDeleting(l),
            },
          ]}
        />
      ),
    });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, updateRow]);

  const filtered = !!params.search || !!params.filters.status || PARENT_LEVELS.some((l) => !!filterChain[l]);

  return (
    <>
      <PageHeader
        title="Locations"
        description="Every village with its State, Division, District and Taluka — the same columns as the Excel import. Division is optional."
        actions={
          can('locations:create') && (
            <div className="flex flex-wrap gap-2">
              {can('locations:edit') && (
                <Button variant="secondary" onClick={() => setImporting(true)}>
                  <FileUp className="size-4" /> Import from Excel
                </Button>
              )}
              <Button onClick={() => setEditing('new')}>
                <Plus className="size-4" /> Add location
              </Button>
            </div>
          )
        }
      />
      {tabs}

      {filterOpts.error && (
        <div className="mb-4">
          <Alert tone="error">{filterOpts.error}</Alert>
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {PARENT_LEVELS.map((p) => (
          <Select
            key={p}
            searchable
            className="w-44"
            aria-label={`Filter by ${LEVEL_LABEL[p]}`}
            placeholder={`All ${PLURAL[p]}`}
            disabled={!upperChosen(filterChain, PARENT_LEVELS, p)}
            options={filterOpts.options[p].map((o) => ({ value: o.id, label: o.name }))}
            value={filterChain[p] ?? ''}
            onChange={(e) => setFilter(p, e.target.value)}
          />
        ))}
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search village name or LGD code"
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
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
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
        emptyTitle="No villages found"
        emptyText={filtered ? 'Try a different search or filter.' : 'Add the first one with "Add location", or import them from Excel.'}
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
          setParams({ page: 1 });
          reload();
        }}
      />
      <VillagePathFormModal
        target={editing}
        prefillId={deepest(filterChain, PARENT_LEVELS)}
        onClose={() => setEditing(null)}
        onSaved={() => {
          // A new village is the newest: back to page 1, where it is on top.
          if (editing === 'new') setParams({ page: 1 });
          reload();
        }}
      />
      <ConfirmDialog
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        title="Deactivate village"
        confirmLabel="Deactivate"
        message={
          deactivating && (
            <>
              Deactivate Village <strong>{deactivating.name}</strong>? It stops appearing in pickers; existing records keep it.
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
              Delete Village <strong>{deleting.name}</strong>? If it is in use, deactivate it instead.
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

/** Select value meaning "type a new name for this level". */
const NEW = '__new__';
type Field = ParentLevel | 'village' | 'code' | 'latitude' | 'longitude';
type FormErrors = Partial<Record<Field, string>>;
/** How a parent level is entered: picked from the existing ones, "+ Add new" chosen, or typed because a level above is new. */
type Mode = 'select' | 'new' | 'typed';

const BODY_FIELD: Record<string, Field> = {
  state: 'STATE',
  division: 'DIVISION',
  district: 'DISTRICT',
  taluka: 'TALUKA',
  village: 'village',
  villageCode: 'code',
  name: 'village',
  code: 'code',
  latitude: 'latitude',
  longitude: 'longitude',
};

const levelLabel = (l: ParentLevel) => (l === 'DIVISION' ? 'Division (optional)' : LEVEL_LABEL[l]);

/**
 * Add a Village with its whole path (State*, Division, District*, Taluka* picked from the existing
 * ones or typed as new), or edit a Village's name / LGD code / coordinates (its parents are fixed).
 */
function VillagePathFormModal({
  target,
  prefillId,
  onClose,
  onSaved,
}: {
  /** A Village to edit, 'new' to add one, null when closed. */
  target: Location | 'new' | null;
  /** Deepest parent chosen in the page filters: the parent selects start from it. */
  prefillId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = target && target !== 'new' ? target : null;
  const adding = target === 'new';

  const [chain, setChain] = useState<Chain>({});
  const [typed, setTyped] = useState<Partial<Record<ParentLevel, string>>>({});
  /** Names of prefilled ids, in case an option list does not (yet) hold them. */
  const [known, setKnown] = useState<Record<string, string>>({});
  const [village, setVillage] = useState('');
  /** Adding: '' (none chosen), NEW (type a new name) or the id of an existing Village of the chosen Taluka. */
  const [villageId, setVillageId] = useState('');
  /** The existing Village picked in the Village dropdown: saving updates it instead of adding one. */
  const [existing, setExisting] = useState<Location | null>(null);
  const [code, setCode] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [errors, setErrors] = useState<FormErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Option lists only for real ids: a new level has no children yet.
  const idChain: Chain = Object.fromEntries(PARENT_LEVELS.map((l) => [l, chain[l] === NEW ? '' : (chain[l] ?? '')]));
  const { options, error: optionsError } = useChainOptions(idChain, PARENT_LEVELS, adding, false);

  const firstNew = PARENT_LEVELS.findIndex((l) => chain[l] === NEW);
  const mode = (l: ParentLevel): Mode => {
    if (firstNew >= 0 && PARENT_LEVELS.indexOf(l) > firstNew) return 'typed';
    return chain[l] === NEW ? 'new' : 'select';
  };
  // The Villages already under the chosen (existing) Taluka; a new Taluka has none, so the name is typed.
  const talukaId = adding && firstNew < 0 ? (chain.TALUKA ?? '') : '';
  const villages = useAsync(() => (talukaId ? locationsApi.options(talukaId, 'VILLAGE') : Promise.resolve([])), [talukaId], adding);
  const villagePicker = adding && firstNew < 0;
  const typingVillage = !villagePicker || villageId === NEW;

  /** Forget the Village choice (and what it filled in) when the path above it changes. */
  const resetVillage = () => {
    setVillageId('');
    setExisting(null);
    setVillage('');
    setCode('');
    setLat('');
    setLng('');
    setErrors((x) => ({ ...x, village: undefined, code: undefined, latitude: undefined, longitude: undefined }));
  };
  const chooseVillage = (id: string) => {
    resetVillage();
    setVillageId(id);
    if (!id || id === NEW) return;
    setVillage(villages.data?.find((o) => o.id === id)?.name ?? '');
    locationsApi
      .get(id)
      .then((v) => {
        setExisting(v);
        setVillage(v.name);
        setCode(v.code ?? '');
        setLat(v.latitude?.toString() ?? '');
        setLng(v.longitude?.toString() ?? '');
      })
      .catch((err) => setError(toApiError(err).message));
  };
  const nameOf = (l: ParentLevel) => {
    if (mode(l) !== 'select') return (typed[l] ?? '').trim();
    const id = chain[l] ?? '';
    return id ? (options[l].find((o) => o.id === id)?.name ?? known[id] ?? '') : '';
  };

  useEffect(() => {
    if (!target) return;
    setChain({});
    setTyped({});
    setKnown({});
    setVillage(editing?.name ?? '');
    setVillageId('');
    setExisting(null);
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
      .then((d) => {
        if (!live) return;
        const path = [...d.path, { id: d.id, name: d.name, level: d.level }];
        setChain(Object.fromEntries(PARENT_LEVELS.map((l) => [l, path.find((p) => p.level === l)?.id ?? ''])));
        setKnown(Object.fromEntries(path.map((p) => [p.id, p.name])));
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const clearError = (f: Field) => setErrors((x) => ({ ...x, [f]: undefined }));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: FormErrors = {};
    if (adding && !existing) {
      for (const l of PARENT_LEVELS) {
        const name = nameOf(l);
        const m = mode(l);
        const label = LEVEL_LABEL[l];
        // Division may be left empty, except when "+ Add new Division" was chosen explicitly.
        const required = l !== 'DIVISION' || m === 'new';
        if (!name) {
          if (required) fe[l] = m === 'select' ? `Choose a ${label}` : `Enter the ${label} name`;
        } else if (name.length < 2 || name.length > 100) fe[l] = `${label} name must be 2–100 characters`;
      }
    }
    const v = village.trim();
    if (villagePicker && !villageId) fe.village = 'Choose a Village, or "+ Add new Village…"';
    else if (villageId && villageId !== NEW && !existing) fe.village = 'The Village is still loading, try again';
    else if (v.length < 2 || v.length > 100) fe.village = 'Village name must be 2–100 characters';
    if (code.trim() && !/^\d{1,20}$/.test(code.trim())) fe.code = 'Digits only, up to 20';
    const la = lat.trim() === '' ? null : Number(lat);
    const ln = lng.trim() === '' ? null : Number(lng);
    if ((la === null) !== (ln === null)) fe.latitude = 'Give both latitude and longitude, or neither';
    else {
      if (la !== null && (Number.isNaN(la) || la < -90 || la > 90)) fe.latitude = 'Latitude from -90 to 90';
      if (ln !== null && (Number.isNaN(ln) || ln < -180 || ln > 180)) fe.longitude = 'Longitude from -180 to 180';
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;

    setSaving(true);
    setError(null);
    try {
      const target = editing ?? existing;
      if (target) {
        await locationsApi.update(target.id, { name: v, code: code.trim() || null, latitude: la, longitude: ln });
        toast.success(`Village ${v} updated`);
      } else {
        const res = await locationsApi.createPath({
          state: nameOf('STATE'),
          division: nameOf('DIVISION') || null,
          district: nameOf('DISTRICT'),
          taluka: nameOf('TALUKA'),
          village: v,
          villageCode: code.trim() || null,
          latitude: la,
          longitude: ln,
        });
        toast.success('Village added');
        const created = res?.created
          ? PARENT_LEVELS.filter((l) => res.created[l.toLowerCase() as keyof typeof res.created]).map(
              (l) => `${LEVEL_LABEL[l]} ${nameOf(l)}`,
            )
          : [];
        if (created.length) toast.info(`Also created: ${created.join(', ')}`);
      }
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const server: FormErrors = {};
      for (const [k, msg] of Object.entries(apiErr.fieldErrors)) {
        const f = BODY_FIELD[k.replace(/^body\./, '')];
        if (f && !server[f]) server[f] = msg;
      }
      if (apiErr.status === 409 && !Object.keys(server).length) {
        if (/LGD code/i.test(apiErr.message)) server.code = apiErr.message;
        else server.village = apiErr.message;
      }
      setErrors(server);
      if (!Object.keys(server).length) setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  const parentField = (l: ParentLevel) => {
    const label = levelLabel(l);
    if (editing) {
      return <TextField key={l} label={label} value={pathName(editing, l) ?? '—'} disabled readOnly />;
    }
    const m = mode(l);
    const textBox = (
      <TextField
        label={l === 'DIVISION' && m === 'typed' ? 'New Division name (optional)' : `New ${LEVEL_LABEL[l]} name`}
        // Division may be left empty, except when "+ Add new Division" was chosen explicitly.
        required={l !== 'DIVISION' || m === 'new'}
        value={typed[l] ?? ''}
        maxLength={100}
        error={errors[l]}
        hint={
          m === 'typed'
            ? l === 'DIVISION'
              ? 'Leave empty to put the District directly under the State.'
              : 'New, because the level above is new.'
            : undefined
        }
        onChange={(e) => {
          setTyped((x) => ({ ...x, [l]: e.target.value }));
          clearError(l);
        }}
      />
    );
    if (m === 'typed') return <div key={l}>{textBox}</div>;
    const chosen = chain[l] ?? '';
    const missingName = chosen && chosen !== NEW && !options[l].some((o) => o.id === chosen) ? known[chosen] : undefined;
    return (
      <div key={l} className="space-y-2">
        <Select
          searchable
          label={label}
          required={l !== 'DIVISION'}
          placeholder={l === 'DIVISION' ? 'None – directly under State' : `Select ${LEVEL_LABEL[l]}`}
          disabled={!upperChosen(chain, PARENT_LEVELS, l)}
          options={[
            ...options[l].map((o) => ({ value: o.id, label: o.name })),
            // A prefilled id the option list does not hold (e.g. still loading) keeps its name.
            ...(missingName ? [{ value: chosen, label: missingName }] : []),
            { value: NEW, label: `+ Add new ${LEVEL_LABEL[l]}…` },
          ]}
          value={chosen}
          error={m === 'select' ? errors[l] : undefined}
          onChange={(e) => {
            setChain(pick(chain, PARENT_LEVELS, l, e.target.value));
            clearError(l);
            resetVillage();
          }}
        />
        {m === 'new' && textBox}
      </div>
    );
  };

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit Village ${editing.name}` : 'Add location'}
      description={editing ? 'The State, Division, District and Taluka of a village cannot be changed.' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="village-path-form" loading={saving}>
            {editing || existing ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="village-path-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {optionsError && adding && <Alert tone="error">{optionsError}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">{PARENT_LEVELS.map(parentField)}</div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-2">
            {villagePicker && (
              <Select
                searchable
                label="Village"
                required
                placeholder="Select Village"
                disabled={!chain.TALUKA}
                options={[
                  ...(villages.data ?? []).map((o) => ({ value: o.id, label: o.name })),
                  { value: NEW, label: '+ Add new Village…' },
                ]}
                value={villageId}
                error={villageId === NEW ? undefined : errors.village}
                onChange={(e) => chooseVillage(e.target.value)}
              />
            )}
            {existing && <p className="text-xs text-slate-500">Already exists: saving updates its LGD code and coordinates.</p>}
            {typingVillage && (
              <TextField
                label={villagePicker ? 'New Village name' : 'Village'}
                required
                value={village}
                onChange={(e) => {
                  setVillage(e.target.value);
                  clearError('village');
                }}
                error={errors.village}
                hint={adding && !villagePicker ? 'New, because the level above is new.' : undefined}
                maxLength={100}
              />
            )}
          </div>
          <TextField
            label="Village LGD Code (optional)"
            value={code}
            inputMode="numeric"
            onChange={(e) => {
              setCode(e.target.value.replace(/\D/g, ''));
              clearError('code');
            }}
            error={errors.code}
            hint="Digits only. Unique among villages."
            maxLength={20}
          />
          <TextField
            label="Latitude (optional)"
            inputMode="decimal"
            value={lat}
            onChange={(e) => {
              setLat(e.target.value);
              clearError('latitude');
            }}
            error={errors.latitude}
            placeholder="18.5204"
          />
          <TextField
            label="Longitude (optional)"
            inputMode="decimal"
            value={lng}
            onChange={(e) => {
              setLng(e.target.value);
              clearError('longitude');
            }}
            error={errors.longitude}
            placeholder="73.8567"
            hint="Used when weather for the farm pin is unavailable."
          />
        </div>
      </form>
    </Modal>
  );
}
