import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import {
  ArchiveRestore,
  Ban,
  CheckCircle2,
  Download,
  Eye,
  GraduationCap,
  Link2,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { errorMessage, toApiError } from '@/api/errors';
import { farmerManagementApi, type FarmerDetail, type FarmerLanguage, type FarmerRecordInput } from '@/api/farmerManagement.api';
import { filesApi, uploadFile } from '@/api/notifications.api';
import { distributorsApi, farmersApi, officersApi, type Farmer } from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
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
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { EducationModal } from '@/pages/content/ContentDialogs';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import {
  cleanMobile,
  LinkedUserCell,
  LinkUserModal,
  LocationCascade,
  MOBILE_RE,
  ProfileStatusBadge,
  STATUS_FILTER,
  StatusActionModal,
  type StatusAction,
} from './ProfileParts';
import { LocationFilter } from './LocationFilter';

const FILTERS = [
  'status',
  'source',
  'officerId',
  'distributorId',
  'locationId',
  'isNew',
  'registeredFrom',
  'registeredTo',
  'show',
] as const;

const LANGUAGE_OPTIONS: { value: FarmerLanguage; label: string }[] = [
  { value: 'mr', label: 'Marathi' },
  { value: 'hi', label: 'Hindi' },
  { value: 'en', label: 'English' },
];

/** The list's URL state as API query: `show=deleted` becomes `deleted=true`. */
function apiQuery(q: Record<string, string | number>) {
  const { show, ...rest } = q;
  return { ...rest, ...(show === 'deleted' ? { deleted: 'true' } : {}) };
}

/** Today in India as YYYYMMDD, for the export file name. */
const istStamp = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10).replace(/-/g, '');

/** Hands CSV text to the browser as a file (with a BOM, so Excel reads Marathi/Hindi names). */
function downloadCsv(text: string, name: string) {
  const blob = new Blob([text.startsWith('\uFEFF') ? text : `\uFEFF${text}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** SCT Farmer profiles: village, Officer and Distributor. Uses the RBAC permissions farmers:*. */
export function FarmersPage() {
  const { can } = useCan();
  const navigate = useNavigate();
  const [view, setView] = useLiveOrDeleted(can('farmers:delete'));
  const deletedView = view === 'deleted';
  const list = useListQuery<Farmer>({
    fetcher: (q, signal) => farmersApi.list(apiQuery(q), signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const officerOptions = useAsync(() => officersApi.options(), [], can('officers:list'));
  const canFilterDistributor = can('distributors:list');
  const distributorOptions = useAsync(() => distributorsApi.options(), [], canFilterDistributor);
  const canFilterLocation = can('locations:list');
  /** Bumped to remount (reset) the location filter when the filters are cleared. */
  const [locationKey, setLocationKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const canOpen = can('farmers:view') && !deletedView;
  const openRecord = (f: Farmer) => navigate(`/profiles/farmers/${f.id}`);
  const badRange =
    !!params.filters.registeredFrom && !!params.filters.registeredTo && params.filters.registeredFrom > params.filters.registeredTo;

  async function exportCsv() {
    setExporting(true);
    try {
      const q: Record<string, string | number> = { sortBy: params.sortBy, sortOrder: params.sortOrder };
      if (params.search) q.search = params.search;
      for (const [k, v] of Object.entries(params.filters)) if (v) q[k] = v;
      const text = await farmerManagementApi.exportCsv(apiQuery(q));
      downloadCsv(text, `farmers-${istStamp()}.csv`);
      toast.success('Export downloaded');
    } catch (err) {
      // The server's own message (validation, permission, ...), not a generic "Request failed".
      toast.error(`Export failed: ${errorMessage(err)}`);
    } finally {
      setExporting(false);
    }
  }

  const [editing, setEditing] = useState<Farmer | 'new' | null>(null);
  /** After a create: back to page 1 in the default (newest first) order, so the new record shows at the top. */
  const showNewest = () => {
    setParams({ page: 1, sortBy: 'createdAt', sortOrder: 'desc' });
    reload();
  };
  const [linking, setLinking] = useState<Farmer | null>(null);
  const [acting, setActing] = useState<{ f: Farmer; action: StatusAction } | null>(null);
  const [deleting, setDeleting] = useState<Farmer | null>(null);
  const [restoring, setRestoring] = useState<Farmer | null>(null);
  const [education, setEducation] = useState<Farmer | null>(null);

  const columns = useMemo<Column<Farmer>[]>(() => {
    const cols: Column<Farmer>[] = [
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
      {
        key: 'mobile',
        header: 'Mobile',
        sortKey: 'mobile',
        cell: (f) => <span className="whitespace-nowrap tabular-nums">{f.mobile}</span>,
      },
      {
        key: 'village',
        header: 'Village',
        cell: (f) => (
          <div className="min-w-36">
            <p className="text-sm text-slate-800">{f.village.name}</p>
            <p className="line-clamp-1 text-xs text-slate-500" title={f.villagePath}>
              {f.villagePath.split(', ').slice(1).join(', ')}
            </p>
          </div>
        ),
      },
      { key: 'distributor', header: 'Distributor', cell: (f) => f.distributor?.businessName ?? <span className="text-slate-400">—</span> },
      { key: 'officer', header: 'Officer', cell: (f) => f.officer?.name ?? <span className="text-slate-400">—</span> },
      {
        key: 'source',
        header: 'Added',
        cell: (f) => <Badge tone={f.source === 'APP' ? 'blue' : 'gray'}>{f.source === 'APP' ? 'Self-registered' : 'Manual'}</Badge>,
      },
      { key: 'user', header: 'Login user', cell: (f) => <LinkedUserCell user={f.user} /> },
    ];
    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (f) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(f.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (f) => <ProfileStatusBadge status={f.status} reason={f.statusReason} loginEnabled={f.loginEnabled} />,
      });
    }
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (f) => {
        const noEdit = !can('farmers:edit');
        const act = (action: StatusAction) => () => setActing({ f, action });
        return (
          <RowActions
            label={`Actions for ${f.name}`}
            actions={
              deletedView
                ? [{ label: 'Restore', icon: ArchiveRestore, hidden: !can('farmers:delete'), onClick: () => setRestoring(f) }]
                : [
                    { label: 'Open record', icon: Eye, hidden: !canOpen, onClick: () => openRecord(f) },
                    { label: 'Edit', icon: Pencil, hidden: noEdit, onClick: () => setEditing(f) },
                    { label: 'Education', icon: GraduationCap, hidden: !can('edu_farmer:view'), onClick: () => setEducation(f) },
                    { label: f.user ? 'Change login user' : 'Link login user', icon: Link2, hidden: noEdit, onClick: () => setLinking(f) },
                    {
                      label: 'Suspend',
                      icon: Ban,
                      hidden: noEdit || f.status !== 'ACTIVE',
                      onClick: act({
                        label: 'Suspend',
                        change: { status: 'SUSPENDED' },
                        reason: true,
                        tone: 'danger',
                        message: 'The farmer stays on record with the same Farmer ID.',
                      }),
                    },
                    {
                      label: 'Reactivate',
                      icon: CheckCircle2,
                      hidden: noEdit || f.status !== 'SUSPENDED',
                      onClick: act({
                        label: 'Reactivate',
                        change: { status: 'ACTIVE' },
                        tone: 'primary',
                        message: 'Mark the farmer active again.',
                      }),
                    },
                    {
                      label: f.loginEnabled ? 'Turn login off' : 'Turn login on',
                      icon: f.loginEnabled ? LogOut : LogIn,
                      hidden: noEdit,
                      onClick: act({
                        label: f.loginEnabled ? 'Turn login off' : 'Turn login on',
                        change: { loginEnabled: !f.loginEnabled },
                        message: 'Records whether this farmer may sign in to the app.',
                      }),
                    },
                    { label: 'Delete', icon: Trash2, danger: true, hidden: !can('farmers:delete'), onClick: () => setDeleting(f) },
                  ]
            }
          />
        );
      },
    });
    return cols;
    // openRecord only uses navigate.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, deletedView, canOpen, navigate]);

  return (
    <>
      <PageHeader
        title="Farmers"
        description="Every farmer has a village. A Distributor must be at a tier that may add farmers and cover that village."
        actions={
          <>
            {can('farmers:export') && (
              <Button
                variant="secondary"
                onClick={exportCsv}
                loading={exporting}
                disabled={badRange}
                title="Download every farmer matching the current filters (up to 10,000)"
              >
                <Download className="size-4" /> Export CSV
              </Button>
            )}
            {!deletedView && can('farmers:create') && (
              <Button onClick={() => setEditing('new')}>
                <Plus className="size-4" /> New farmer
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, mobile or Farmer ID"
        />
        {!deletedView && (
          <Select
            className="w-40"
            placeholder="All statuses"
            options={STATUS_FILTER.filter((s) => s.value === 'ACTIVE' || s.value === 'SUSPENDED')}
            value={params.filters.status}
            onChange={(e) => setParams({ filters: { status: e.target.value } })}
          />
        )}
        <Select
          className="w-44"
          placeholder="Manual and app"
          options={[
            { value: 'MANUAL', label: 'Added manually' },
            { value: 'APP', label: 'Self-registered' },
          ]}
          value={params.filters.source}
          onChange={(e) => setParams({ filters: { source: e.target.value } })}
        />
        <Select
          className="w-44"
          aria-label="Officer"
          placeholder="All officers"
          options={[
            { value: 'none', label: 'None (no officer)' },
            ...(officerOptions.data ?? []).map((o) => ({ value: o.id, label: `${o.name} (${o.code})` })),
            // Keep a chosen officer selectable while the options load.
            ...(params.filters.officerId &&
            params.filters.officerId !== 'none' &&
            !officerOptions.data?.some((o) => o.id === params.filters.officerId)
              ? [{ value: params.filters.officerId, label: 'Chosen officer' }]
              : []),
          ]}
          value={params.filters.officerId}
          onChange={(e) => setParams({ filters: { officerId: e.target.value } })}
        />
        {canFilterDistributor && (
          <Select
            className="w-48"
            aria-label="Distributor"
            placeholder="All distributors"
            options={[
              { value: 'none', label: 'None (no distributor)' },
              ...(distributorOptions.data ?? []).map((d) => ({ value: d.id, label: `${d.businessName} (${d.code})` })),
              // Keep a chosen distributor selectable while the options load.
              ...(params.filters.distributorId &&
              params.filters.distributorId !== 'none' &&
              !distributorOptions.data?.some((d) => d.id === params.filters.distributorId)
                ? [{ value: params.filters.distributorId, label: 'Chosen distributor' }]
                : []),
            ]}
            value={params.filters.distributorId}
            onChange={(e) => setParams({ filters: { distributorId: e.target.value } })}
          />
        )}
        <Checkbox
          label="New only"
          checked={params.filters.isNew === 'true'}
          onChange={(e) => setParams({ filters: { isNew: e.target.checked ? 'true' : '' } })}
        />
        <div className="flex items-center gap-2" role="group" aria-label="Registered">
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            Registered from
            <input
              type="date"
              value={params.filters.registeredFrom}
              max={params.filters.registeredTo || undefined}
              onChange={(e) => setParams({ filters: { registeredFrom: e.target.value } })}
              className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
            />
          </label>
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            to
            <input
              type="date"
              aria-label="Registered to"
              value={params.filters.registeredTo}
              min={params.filters.registeredFrom || undefined}
              aria-invalid={badRange || undefined}
              onChange={(e) => setParams({ filters: { registeredTo: e.target.value } })}
              className={`rounded-lg border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100 ${badRange ? 'border-red-400' : 'border-slate-300 focus:border-brand-500'}`}
            />
          </label>
        </div>
        <ResetFiltersButton
          active={list.hasFilters(['show'])}
          onClick={() => {
            list.clearFilters(['show']);
            setLocationKey((k) => k + 1);
          }}
        />
        {can('farmers:delete') && (
          <div className="ml-auto">
            <LiveDeletedToggle value={view} onChange={setView} liveLabel="Farmers" />
          </div>
        )}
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
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(f) => f.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canOpen ? openRecord : undefined}
        emptyTitle={deletedView ? 'No deleted farmers' : 'No farmers found'}
        emptyText={list.hasFilters(['show']) || params.search ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <FarmerFormModal farmer={editing} onClose={() => setEditing(null)} onSaved={editing === 'new' ? showNewest : reload} />
      <EducationModal app="farmer" profile={education} onClose={() => setEducation(null)} />
      <LinkUserModal
        open={!!linking}
        roleCode="FARMER"
        profileLabel={linking?.name ?? ''}
        current={linking?.user ?? null}
        load={farmersApi.linkableUsers}
        link={async (userId) => updateRow((x) => x.id === linking!.id, await farmersApi.linkUser(linking!.id, userId))}
        onClose={() => setLinking(null)}
      />
      <StatusActionModal
        target={acting?.f.name ?? null}
        action={acting?.action ?? null}
        onClose={() => setActing(null)}
        run={async (change) => updateRow((x) => x.id === acting!.f.id, await farmersApi.setStatus(acting!.f.id, change))}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete farmer"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete farmer <strong>{deleting.name}</strong> ({deleting.code})? You can restore it from the Deleted list.
            </>
          )
        }
        onConfirm={async () => {
          await farmersApi.remove(deleting!.id);
          toast.success(`Farmer ${deleting!.name} deleted`);
          reload();
        }}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title="Restore farmer"
        confirmLabel="Restore"
        tone="primary"
        message={
          restoring && (
            <>
              Restore farmer <strong>{restoring.name}</strong>? It keeps its Farmer ID and comes back suspended.
            </>
          )
        }
        onConfirm={async () => {
          await farmersApi.restore(restoring!.id);
          toast.success(`Farmer ${restoring!.name} restored (suspended)`);
          reload();
        }}
      />
    </>
  );
}

/** The record fields as the form holds them. */
function recordState(f: Pick<FarmerDetail, 'photoKey' | 'whatsappConfirmed' | 'address' | 'farmAddress' | 'language'> | null) {
  return {
    photoKey: f?.photoKey ?? '',
    whatsapp: (f?.whatsappConfirmed == null ? '' : f.whatsappConfirmed ? 'yes' : 'no') as '' | 'yes' | 'no',
    address: f?.address ?? '',
    farmAddress: f?.farmAddress ?? '',
    language: (f?.language ?? '') as FarmerLanguage | '',
  };
}

/** Server field (`body.dateOfBirth`) to form error key. */
const FIELD_KEY: Record<string, string> = {
  firstName: 'firstName',
  mobile: 'mobile',
  dateOfBirth: 'dob',
  villageId: 'village',
  farmLatitude: 'lat',
  farmLongitude: 'lat',
  photoKey: 'photo',
  address: 'address',
  farmAddress: 'farmAddress',
};

function FarmerFormModal({ farmer, onClose, onSaved }: { farmer: Farmer | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const { can } = useCan();
  const editing = farmer && farmer !== 'new' ? farmer : null;
  const open = !!farmer;
  const officers = useAsync(() => officersApi.options(), [open], open);
  const distributors = useAsync(() => distributorsApi.options(), [open], open);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mobile, setMobile] = useState('');
  const [dob, setDob] = useState('');
  const [village, setVillage] = useState<{ id: string; label: string } | null>(null);
  const [changingVillage, setChangingVillage] = useState(false);
  const [officerId, setOfficerId] = useState('');
  const [distributorId, setDistributorId] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  // Step 13 record fields. List rows may not carry them, so editing loads GET /farmers/:id.
  const record = useAsync(() => farmerManagementApi.get(editing!.id), [farmer], !!editing);
  const recordReady = !editing || (!!record.data && record.data.id === editing.id);
  const [photoKey, setPhotoKey] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [whatsapp, setWhatsapp] = useState<'' | 'yes' | 'no'>('');
  const [address, setAddress] = useState('');
  const [farmAddress, setFarmAddress] = useState('');
  const [language, setLanguage] = useState<FarmerLanguage | ''>('');
  const canUploadPhoto = can('farmers:edit');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  /** A 409 on save: the farmer changed meanwhile; offer Reload. */
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  /**
   * The farmer version the form's values came from: the list row at first, then the full record when
   * it is newer, or after Reload. Its updatedAt is sent as expectedUpdatedAt (409 when stale).
   */
  const base = useRef<Farmer | null>(null);
  /** Reload asked for: refill every field from the next loaded record. */
  const resetOnLoad = useRef(false);

  /** Fills the main fields (not the record fields) from a farmer, or empties them for a new one. */
  function fillMain(f: Farmer | null) {
    base.current = f;
    setFirstName(f?.firstName ?? '');
    setLastName(f?.lastName ?? '');
    setMobile(f?.mobile ?? '');
    setDob(f?.dateOfBirth?.slice(0, 10) ?? '');
    setVillage(f ? { id: f.villageId, label: f.villagePath } : null);
    setChangingVillage(!f);
    setOfficerId(f?.officerId ?? '');
    setDistributorId(f?.distributorId ?? '');
    setLat(f?.farmLatitude?.toString() ?? '');
    setLng(f?.farmLongitude?.toString() ?? '');
  }

  useEffect(() => {
    if (!farmer) return;
    fillMain(editing);
    resetOnLoad.current = false;
    setConflict(false);
    const r = recordState(null);
    setPhotoKey(r.photoKey);
    setPhotoUrl(null);
    setWhatsapp(r.whatsapp);
    setAddress(r.address);
    setFarmAddress(r.farmAddress);
    setLanguage(r.language);
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [farmer]);

  // Fill the record fields once the full record of the farmer being edited has loaded. If it is newer
  // than the values in the form (stale list row) or Reload was asked for, refill the main fields too.
  useEffect(() => {
    if (!editing || !record.data || record.data.id !== editing.id) return;
    const newer = !base.current || Date.parse(record.data.updatedAt) > Date.parse(base.current.updatedAt);
    if (resetOnLoad.current || newer) {
      resetOnLoad.current = false;
      fillMain(record.data);
      setErrors({});
    }
    const r = recordState(record.data);
    setPhotoKey(r.photoKey);
    setWhatsapp(r.whatsapp);
    setAddress(r.address);
    setFarmAddress(r.farmAddress);
    setLanguage(r.language);
    setPhotoUrl(null);
    let live = true;
    if (r.photoKey)
      filesApi
        .url(r.photoKey)
        .then((u) => live && setPhotoUrl(u))
        .catch(() => undefined);
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record.data, farmer]);

  const sellers = (distributors.data ?? []).filter((d) => d.tier.canAddFarmers || d.id === distributorId);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (firstName.trim().length < 2) fe.firstName = 'At least 2 characters';
    if (!MOBILE_RE.test(cleanMobile(mobile))) fe.mobile = 'A 10-digit Indian mobile number';
    if (!village) fe.village = 'Choose the village';
    const la = lat.trim() === '' ? null : Number(lat);
    const ln = lng.trim() === '' ? null : Number(lng);
    if ((la === null) !== (ln === null)) fe.lat = 'Give both latitude and longitude, or neither';
    else if (la !== null && (Number.isNaN(la) || la < -90 || la > 90)) fe.lat = 'Latitude from -90 to 90';
    else if (ln !== null && (Number.isNaN(ln) || ln < -180 || ln > 180)) fe.lat = 'Longitude from -180 to 180';
    if (address.trim().length > 200) fe.address = 'At most 200 characters';
    if (farmAddress.trim().length > 300) fe.farmAddress = 'At most 300 characters';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    setConflict(false);
    try {
      const main = {
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        mobile: cleanMobile(mobile),
        dateOfBirth: dob || null,
        villageId: village!.id,
        farmLatitude: la,
        farmLongitude: ln,
        ...recordChanges(),
      };
      const officer = officerId || null;
      const seller = distributorId || null;
      const was = base.current;
      if (editing) {
        // The version the form was filled from; an untouched Officer / Distributor is not re-sent,
        // so a reassignment made meanwhile is never silently undone.
        await farmersApi.update(editing.id, {
          ...main,
          ...(officer !== (was?.officerId ?? null) ? { officerId: officer } : {}),
          ...(seller !== (was?.distributorId ?? null) ? { distributorId: seller } : {}),
          ...(was ? { expectedUpdatedAt: was.updatedAt } : {}),
        });
      } else await farmersApi.create({ ...main, officerId: officer, distributorId: seller });
      toast.success(editing ? 'Farmer updated' : `Farmer ${main.firstName} added`);
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      setError(apiErr.message);
      // Only a stale-copy 409 offers Reload; e.g. "mobile already belongs to …" must keep the admin's edits.
      if (editing && apiErr.status === 409 && /reload/i.test(apiErr.message)) setConflict(true);
      const fields: Record<string, string> = {};
      for (const [k, v] of Object.entries(apiErr.fieldErrors)) {
        const key = FIELD_KEY[k.replace(/^body\./, '')];
        if (key && !fields[key]) fields[key] = v;
      }
      if (Object.keys(fields).length) setErrors(fields);
    } finally {
      setSaving(false);
    }
  }

  /**
   * Record fields to send: all of them for a new farmer; for an edit only those changed, and
   * none until the full record has loaded (so nothing is cleared by mistake).
   */
  function recordChanges(): FarmerRecordInput {
    const now: FarmerRecordInput = {
      photoKey: photoKey || null,
      whatsappConfirmed: whatsapp === '' ? null : whatsapp === 'yes',
      address: address.trim() || null,
      farmAddress: farmAddress.trim() || null,
      language: language || null,
    };
    if (!editing) return now;
    if (!recordReady || !record.data) return {};
    const was = record.data;
    const out: FarmerRecordInput = {};
    if (now.photoKey !== (was.photoKey ?? null)) out.photoKey = now.photoKey;
    if (now.whatsappConfirmed !== (was.whatsappConfirmed ?? null)) out.whatsappConfirmed = now.whatsappConfirmed;
    if (now.address !== (was.address ?? null)) out.address = now.address;
    if (now.farmAddress !== (was.farmAddress ?? null)) out.farmAddress = now.farmAddress;
    if (now.language !== (was.language ?? null)) out.language = now.language;
    return out;
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${editing.name} (${editing.code})` : 'New farmer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="farmer-form" loading={saving} disabled={uploading}>
            {editing ? 'Save' : 'Add farmer'}
          </Button>
        </>
      }
    >
      <form id="farmer-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && (
          <Alert tone="error">
            {error}
            {conflict && (
              <div className="mt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => {
                    // Refetch the farmer; the record effect then refills the whole form from it.
                    resetOnLoad.current = true;
                    setConflict(false);
                    setError(null);
                    void record.reload();
                  }}
                >
                  Reload
                </Button>
              </div>
            )}
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="First name"
            required
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            error={errors.firstName}
            maxLength={100}
          />
          <TextField label="Last name (optional)" value={lastName} onChange={(e) => setLastName(e.target.value)} maxLength={100} />
          <TextField
            label="Mobile"
            required
            inputMode="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            error={errors.mobile}
            maxLength={16}
          />
          <TextField
            label="Date of birth (optional)"
            type="date"
            value={dob}
            max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => setDob(e.target.value)}
            error={errors.dob}
          />
        </div>
        <fieldset>
          <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', REQUIRED_MARK)}>Village</legend>
          {village && !changingVillage ? (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <span className="inline-flex items-center gap-2 text-sm text-slate-800">
                <MapPin className="size-4 text-brand-600" aria-hidden /> {village.label}
              </span>
              <Button type="button" variant="ghost" onClick={() => setChangingVillage(true)}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <LocationCascade target="VILLAGE" onPick={(o, path) => setVillage({ id: o.id, label: path.join(', ') })} />
              {village && changingVillage && <p className="mt-1 text-xs text-slate-500">Chosen: {village.label}</p>}
            </>
          )}
          {errors.village && <p className="mt-1 text-xs text-red-600">{errors.village}</p>}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            label="Distributor (optional)"
            placeholder="No distributor"
            options={sellers.map((d) => ({ value: d.id, label: `${d.businessName} (${d.tier.name})` }))}
            value={distributorId}
            onChange={(e) => setDistributorId(e.target.value)}
          />
          <Select
            label="SCT officer (optional)"
            placeholder="No officer"
            options={(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name}${o.designation ? ` (${o.designation})` : ''}` }))}
            value={officerId}
            onChange={(e) => setOfficerId(e.target.value)}
          />
          <TextField
            label="Farm latitude (optional)"
            inputMode="decimal"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            error={errors.lat}
            placeholder="18.5204"
          />
          <TextField
            label="Farm longitude (optional)"
            inputMode="decimal"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            placeholder="73.8567"
          />
        </div>
        <fieldset className="space-y-4 border-t border-slate-200 pt-4" disabled={!recordReady}>
          <legend className="sr-only">Record details</legend>
          {editing && record.error && <Alert tone="warning">Could not load photo, WhatsApp, address and language: {record.error}</Alert>}
          <div className="flex items-center gap-4">
            <div className="size-16 shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
              {photoUrl && <img src={photoUrl} alt="Farmer photo" className="size-full object-cover" />}
            </div>
            <div>
              <label className="text-sm font-medium text-slate-700" htmlFor="farmer-photo">
                Photo (optional)
              </label>
              <input
                id="farmer-photo"
                type="file"
                accept="image/jpeg,image/png"
                className="mt-1 block text-sm"
                disabled={uploading || !canUploadPhoto}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setUploading(true);
                  try {
                    setPhotoKey(await uploadFile('FARMER_PHOTO', file));
                    setPhotoUrl(URL.createObjectURL(file));
                    setErrors((x) => ({ ...x, photo: '' }));
                  } catch (err) {
                    setErrors((x) => ({ ...x, photo: toApiError(err).message }));
                  } finally {
                    setUploading(false);
                  }
                }}
              />
              <p className={`mt-1 text-xs ${errors.photo ? 'text-red-600' : 'text-slate-500'}`}>
                {uploading
                  ? 'Uploading…'
                  : errors.photo ||
                    (canUploadPhoto ? 'JPG or PNG, square works best.' : 'Uploading a photo needs the farmers:edit permission.')}
              </p>
              {photoKey && !uploading && (
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-1"
                  onClick={() => {
                    setPhotoKey('');
                    setPhotoUrl(null);
                  }}
                >
                  Remove photo
                </Button>
              )}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Mobile is on WhatsApp"
              placeholder="Not confirmed"
              options={[
                { value: 'yes', label: 'Yes' },
                { value: 'no', label: 'No' },
              ]}
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value as '' | 'yes' | 'no')}
            />
            <Select
              label="App language"
              placeholder="Not chosen"
              options={LANGUAGE_OPTIONS}
              value={language}
              onChange={(e) => setLanguage(e.target.value as FarmerLanguage | '')}
            />
            <TextField
              label="Address / landmark (optional)"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              error={errors.address}
              maxLength={200}
            />
            <TextField
              label="Farm address (optional)"
              value={farmAddress}
              onChange={(e) => setFarmAddress(e.target.value)}
              error={errors.farmAddress}
              maxLength={300}
            />
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
