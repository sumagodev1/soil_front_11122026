import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { FileCheck2, FilePen, GitBranch, GraduationCap, Link2, LogIn, LogOut, MapPin, Pencil, Plus, PowerOff, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL } from '@/api/locations.api';
import type { CreateProfileFor } from '@/api/profileLinks.api';
import {
  ACCOUNT_STATUS_LABEL,
  distributorsApi,
  officersApi,
  VERIFICATION_LABEL,
  type AccountStatus,
  type AreaRef,
  type Distributor,
} from '@/api/profiles.api';
import { tiersApi, type Tier } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions, type RowAction } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { EducationModal } from '@/pages/content/ContentDialogs';
import {
  AreaListPicker,
  cleanMobile,
  LinkedUserCell,
  DistributorStatusBadges,
  LinkUserModal,
  MOBILE_RE,
  StatusActionModal,
  type StatusAction,
} from './ProfileParts';
import { AreasModal, ChangeParentModal } from './DistributorWizards';
import { CorrectProfileModal } from './CorrectProfileModal';
import { ProfileReviewModal } from './DistributorVerificationDialogs';

const FILTERS = ['status', 'verification', 'tierId'] as const;
const ACCOUNT_FILTER = (Object.keys(ACCOUNT_STATUS_LABEL) as AccountStatus[]).map((s) => ({ value: s, label: ACCOUNT_STATUS_LABEL[s] }));
const VERIFICATION_FILTER = Object.entries(VERIFICATION_LABEL).map(([value, label]) => ({ value, label: `Profile: ${label}` }));
const MAIN_COMPANY = 'SCT Main Company';

/** Tier ids above `id`, nearest first. */
function tierAncestors(tiers: Tier[], id: string): string[] {
  const out: string[] = [];
  let t = tiers.find((x) => x.id === id);
  while (t?.parentId) {
    out.push(t.parentId);
    t = tiers.find((x) => x.id === t!.parentId);
  }
  return out;
}

/** SCT Distributor profiles: tier, parent Distributor, areas and approval. Uses the RBAC permissions distributors:*. */
export function DistributorsPage() {
  const { can } = useCan();
  const list = useListQuery<Distributor>({
    fetcher: (q, signal) => distributorsApi.list(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const tiers = useAsync(() => tiersApi.list(), []);

  const [editing, setEditing] = useState<Distributor | 'new' | null>(null);
  /** After a create: back to page 1 in the default (newest first) order, so the new record shows at the top. */
  const showNewest = () => {
    setParams({ page: 1, sortBy: 'createdAt', sortOrder: 'desc' });
    reload();
  };
  const [linking, setLinking] = useState<Distributor | null>(null);
  const [acting, setActing] = useState<{ d: Distributor; action: StatusAction } | null>(null);
  const [deleting, setDeleting] = useState<Distributor | null>(null);
  const [education, setEducation] = useState<Distributor | null>(null);
  const [moving, setMoving] = useState<Distributor | null>(null);
  const [areasOf, setAreasOf] = useState<Distributor | null>(null);
  const [business, setBusiness] = useState<Distributor | null>(null);
  const [correcting, setCorrecting] = useState<Distributor | null>(null);
  /** "Create distributor profile" from Access Control → Users: the login user the new profile is created for. */
  const [createFor, setCreateFor] = useState<CreateProfileFor | null>(null);
  const location = useLocation();
  const navigate = useNavigate();

  // Read the router state once: open the prefilled create form, then clear the state so a refresh does not reopen it.
  useEffect(() => {
    const cf = (location.state as { createFor?: CreateProfileFor } | null)?.createFor;
    if (!cf) return;
    if (can('distributors:create')) {
      setCreateFor(cf);
      setEditing('new');
    }
    navigate(location.pathname, { replace: true, state: null });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns = useMemo<Column<Distributor>[]>(() => {
    const act = (d: Distributor, action: StatusAction) => () => setActing({ d, action });
    const cols: Column<Distributor>[] = [
      {
        key: 'name',
        header: 'Distributor',
        sortKey: 'businessName',
        cell: (d) => (
          <div className="min-w-44">
            <p className="font-medium text-slate-900">{d.businessName}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{d.code}</span> · {d.ownerName}
            </p>
          </div>
        ),
      },
      {
        key: 'mobile',
        header: 'Mobile',
        sortKey: 'mobile',
        cell: (d) => <span className="whitespace-nowrap tabular-nums">{d.mobile}</span>,
      },
      { key: 'tier', header: 'Tier', cell: (d) => <Badge tone="brand">{d.tier.name}</Badge> },
      {
        key: 'parent',
        header: 'Under',
        cell: (d) =>
          d.parent ? (
            <span className="text-sm" title={d.parent.code}>
              {d.parent.businessName}
            </span>
          ) : (
            <span className="text-sm text-slate-500">{MAIN_COMPANY}</span>
          ),
      },
      {
        key: 'areas',
        header: 'Areas',
        cell: (d) => (
          <span className="text-sm text-slate-700" title={d.areas.map((a) => a.name).join(', ')}>
            {d.areas
              .slice(0, 2)
              .map((a) => a.name)
              .join(', ')}
            {d.areas.length > 2 && <span className="text-slate-500"> +{d.areas.length - 2}</span>}
          </span>
        ),
      },
      { key: 'officer', header: 'Officer', cell: (d) => d.officer?.name ?? <span className="text-slate-400">—</span> },
      { key: 'user', header: 'Login user', cell: (d) => <LinkedUserCell user={d.user} /> },
    ];
    cols.push({
      key: 'status',
      header: 'Status',
      cell: (d) => {
        const name = d.businessName;
        const badges = (
          <DistributorStatusBadges
            account={d.accountStatus}
            verification={d.verificationStatus}
            reason={d.statusReason}
            loginEnabled={d.loginEnabled}
          />
        );
        if (d.accountStatus === 'PENDING_ACTIVATION') {
          // Off -> on is the activation (distributors:approve); the parent must be active first.
          const parentInactive = !!d.parent && d.parent.accountStatus !== 'ACTIVE';
          return (
            <StatusToggle
              active={false}
              entityLabel={name}
              switchLabel={`Activate ${name}`}
              stateText={badges}
              notify={false}
              readOnly={!can('distributors:approve')}
              disabled={parentInactive}
              disabledReason={parentInactive ? `Activate the parent ${d.parent!.businessName} first.` : undefined}
              onToggle={() => {
                act(d, {
                  label: 'Activate',
                  change: { status: 'ACTIVE' },
                  tone: 'primary',
                  message: 'The account becomes active and the Distributor can use the app. Profile verification is separate.',
                })();
                return Promise.resolve();
              }}
            />
          );
        }
        const active = d.accountStatus === 'ACTIVE';
        return (
          <StatusToggle
            active={active}
            entityLabel={name}
            switchLabel={`${active ? 'Suspend' : 'Reactivate'} ${name}`}
            stateText={badges}
            notify={false}
            readOnly={!can('distributors:edit')}
            onToggle={() => {
              act(
                d,
                active
                  ? {
                      label: 'Suspend',
                      change: { status: 'SUSPENDED' },
                      reason: true,
                      tone: 'danger',
                      message: 'The Distributor cannot use the app and all their sessions end now. Data is kept.',
                    }
                  : {
                      label: 'Reactivate',
                      change: { status: 'ACTIVE' },
                      reason: d.accountStatus === 'DEACTIVATED',
                      tone: 'primary',
                      message: 'The account becomes active again.',
                    },
              )();
              return Promise.resolve();
            }}
          />
        );
      },
    });
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (d) => {
        const noEdit = !can('distributors:edit');
        const hasDependants = d.subordinateCount + d.farmerCount > 0;
        const actions: RowAction[] = [
          { label: 'Edit', icon: Pencil, hidden: noEdit, onClick: () => setEditing(d) },
          { label: 'Business profile', icon: FileCheck2, hidden: !can('distributors:view'), onClick: () => setBusiness(d) },
          {
            label: 'Correct business profile',
            icon: FilePen,
            // The form loads the full profile (GET needs distributors:view).
            hidden: noEdit || !can('distributors:view'),
            onClick: () => setCorrecting(d),
          },
          { label: 'Areas', icon: MapPin, onClick: () => setAreasOf(d) },
          { label: 'Education', icon: GraduationCap, hidden: !can('edu_distributor:view'), onClick: () => setEducation(d) },
          { label: 'Change parent', icon: GitBranch, hidden: noEdit || !d.parentId, onClick: () => setMoving(d) },
          { label: d.user ? 'Change login user' : 'Link login user', icon: Link2, hidden: noEdit, onClick: () => setLinking(d) },
          {
            label: 'Deactivate',
            icon: PowerOff,
            danger: true,
            hidden: noEdit || d.accountStatus === 'DEACTIVATED',
            onClick: act(d, {
              label: 'Deactivate',
              change: { status: 'DEACTIVATED' },
              reason: true,
              tone: 'danger',
              message: 'The account is closed and all sessions end now. History stays; it can be reactivated later.',
            }),
          },
          {
            label: d.loginEnabled ? 'Turn login off' : 'Turn login on',
            icon: d.loginEnabled ? LogOut : LogIn,
            hidden: noEdit,
            onClick: act(d, {
              label: d.loginEnabled ? 'Turn login off' : 'Turn login on',
              change: { loginEnabled: !d.loginEnabled },
              message: d.loginEnabled ? 'Turning login off ends all sessions now.' : 'The Distributor may sign in again.',
            }),
          },
          {
            label: 'Delete',
            icon: Trash2,
            danger: true,
            hidden: !can('distributors:delete'),
            disabled: hasDependants,
            hint: hasDependants ? `Has ${d.subordinateCount} subordinate(s) and ${d.farmerCount} farmer(s).` : undefined,
            onClick: () => setDeleting(d),
          },
        ];
        return <RowActions label={`Actions for ${d.businessName}`} actions={actions} />;
      },
    });
    return cols;
  }, [can]);

  return (
    <>
      <PageHeader
        title="Distributors"
        description="Distributors at each tier, under a parent Distributor or the SCT Main Company. New accounts wait for activation; business profile verification is tracked separately."
        actions={
          can('distributors:create') && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> New distributor
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, mobile, GSTIN or code"
        />
        <Select
          className="w-44"
          placeholder="All account statuses"
          options={ACCOUNT_FILTER}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <Select
          className="w-52"
          placeholder="All profile statuses"
          options={VERIFICATION_FILTER}
          value={params.filters.verification}
          onChange={(e) => setParams({ filters: { verification: e.target.value } })}
        />
        <Select
          searchable
          className="w-40"
          placeholder="All tiers"
          options={(tiers.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          value={params.filters.tierId}
          onChange={(e) => setParams({ filters: { tierId: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(d) => d.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No distributors found"
        emptyText={list.hasFilters() || params.search ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <DistributorFormModal
        distributor={editing}
        createFor={editing === 'new' ? createFor : null}
        tiers={tiers.data ?? []}
        onClose={() => {
          setEditing(null);
          setCreateFor(null);
        }}
        onSaved={editing === 'new' ? showNewest : reload}
      />
      <LinkUserModal
        open={!!linking}
        roleCode="DISTRIBUTOR"
        profileLabel={linking?.businessName ?? ''}
        current={linking?.user ?? null}
        load={distributorsApi.linkableUsers}
        link={async (userId) => updateRow((x) => x.id === linking!.id, await distributorsApi.linkUser(linking!.id, userId))}
        onClose={() => setLinking(null)}
      />
      <StatusActionModal
        target={acting?.d.businessName ?? null}
        action={acting?.action ?? null}
        onClose={() => setActing(null)}
        run={async (change) => {
          const id = acting!.d.id;
          const next =
            change.loginEnabled !== undefined
              ? await distributorsApi.setLogin(id, change.loginEnabled)
              : await distributorsApi.setAccountStatus(id, change.status as 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED', change.reason);
          updateRow((x) => x.id === id, next);
        }}
      />
      <ProfileReviewModal distributor={business} onClose={() => setBusiness(null)} onDecided={reload} />
      <CorrectProfileModal distributor={correcting} onClose={() => setCorrecting(null)} onSaved={reload} />
      <ChangeParentModal distributor={moving} onClose={() => setMoving(null)} onDone={reload} />
      <EducationModal
        app="distributor"
        profile={education && { id: education.id, name: education.businessName }}
        onClose={() => setEducation(null)}
      />
      <AreasModal distributor={areasOf} canEdit={can('distributors:edit')} onClose={() => setAreasOf(null)} onChanged={reload} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete distributor"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete <strong>{deleting.businessName}</strong> ({deleting.code})?
            </>
          )
        }
        onConfirm={async () => {
          await distributorsApi.remove(deleting!.id);
          toast.success(`${deleting!.businessName} deleted`);
          reload();
        }}
      />
    </>
  );
}

/** A user's phone, only when it is a valid 10-digit mobile. */
function prefillMobile(phone: string | null | undefined): string {
  const m = phone ? cleanMobile(phone) : '';
  return MOBILE_RE.test(m) ? m : '';
}

function DistributorFormModal({
  distributor,
  createFor = null,
  tiers,
  onClose,
  onSaved,
}: {
  distributor: Distributor | 'new' | null;
  /** New profile for this login user: owner name, email and mobile come prefilled and the user is linked on create. */
  createFor?: CreateProfileFor | null;
  tiers: Tier[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = distributor && distributor !== 'new' ? distributor : null;
  const open = !!distributor;
  const linkFor = editing ? null : createFor;
  const parents = useAsync(() => distributorsApi.options(), [open], open);
  const officers = useAsync(() => officersApi.options(), [open], open);
  const [tierId, setTierId] = useState('');
  const [parentId, setParentId] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [gstin, setGstin] = useState('');
  const [officerId, setOfficerId] = useState('');
  const [areas, setAreas] = useState<AreaRef[]>([]);
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!distributor) return;
    setTierId(editing?.tierId ?? '');
    setParentId(editing?.parentId ?? '');
    setBusinessName(editing?.businessName ?? '');
    setOwnerName(editing?.ownerName ?? (linkFor ? [linkFor.firstName, linkFor.lastName].filter(Boolean).join(' ') : ''));
    setMobile(editing?.mobile ?? prefillMobile(linkFor?.mobile));
    setEmail(editing?.email ?? linkFor?.email ?? '');
    setGstin(editing?.gstin ?? '');
    setOfficerId(editing?.officerId ?? '');
    setAreas(editing?.areas ?? []);
    setLat(editing?.latitude != null ? String(editing.latitude) : '');
    setLng(editing?.longitude != null ? String(editing.longitude) : '');
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [distributor]);

  const tier = tiers.find((t) => t.id === tierId);
  const above = tier ? tierAncestors(tiers, tier.id) : [];
  const parentChoices = (parents.data ?? []).filter((p) => p.id !== editing?.id && above.includes(p.tierId) && p.tier.canAddSubordinates);
  const activeTiers = tiers.filter((t) => t.isActive || t.id === tierId);

  function changeTier(id: string) {
    setTierId(id);
    setParentId('');
    const next = tiers.find((t) => t.id === id);
    if (next?.areaLevel !== tier?.areaLevel) setAreas([]);
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (!tierId) fe.tierId = 'Choose a tier';
    if (tier?.parentId && !parentId) fe.parentId = 'Choose the parent Distributor';
    if (businessName.trim().length < 2) fe.businessName = 'At least 2 characters';
    if (ownerName.trim().length < 2) fe.ownerName = 'At least 2 characters';
    if (!MOBILE_RE.test(cleanMobile(mobile))) fe.mobile = 'A 10-digit Indian mobile number';
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) fe.email = 'Enter a valid email';
    if (gstin.trim() && !/^\d{2}[A-Z]{5}\d{4}[A-Z][A-Z\d]Z[A-Z\d]$/.test(gstin.trim().toUpperCase()))
      fe.gstin = 'Enter a valid 15-character GSTIN';
    if (!editing && !areas.length) fe.areas = 'Choose at least one area';
    const la = lat.trim() ? Number(lat) : null;
    const lo = lng.trim() ? Number(lng) : null;
    if ((la === null) !== (lo === null)) fe.latitude = 'Give both latitude and longitude, or neither';
    else if (la !== null && (Number.isNaN(la) || la < -90 || la > 90)) fe.latitude = 'Latitude: −90 to 90';
    else if (lo !== null && (Number.isNaN(lo) || lo < -180 || lo > 180)) fe.longitude = 'Longitude: −180 to 180';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const body = {
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        mobile: cleanMobile(mobile),
        email: email.trim() || null,
        gstin: gstin.trim().toUpperCase() || null,
        officerId: officerId || null,
        latitude: lat.trim() ? Number(lat) : null,
        longitude: lng.trim() ? Number(lng) : null,
      };
      if (editing) await distributorsApi.update(editing.id, body);
      else
        await distributorsApi.create({
          ...body,
          tierId,
          parentId: parentId || null,
          areaIds: areas.map((a) => a.id),
          ...(linkFor ? { userId: linkFor.userId } : {}),
        });
      toast.success(editing ? 'Distributor updated' : `${body.businessName} created. It waits for activation.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${editing.businessName}` : 'New distributor'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="distributor-form" loading={saving}>
            {editing ? 'Save' : 'Create distributor'}
          </Button>
        </>
      }
    >
      <form id="distributor-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {linkFor && (
          <Alert>
            Login user <strong>{linkFor.username}</strong> will be linked.
          </Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Select
            searchable
            label="Tier"
            required={!editing}
            placeholder="Choose a tier"
            disabled={!!editing}
            options={activeTiers.map((t) => ({ value: t.id, label: `${'— '.repeat(t.depth)}${t.name}` }))}
            value={tierId}
            onChange={(e) => changeTier(e.target.value)}
            error={errors.tierId}
          />
          {editing ? (
            <TextField
              label="Under"
              value={editing.parent ? `${editing.parent.businessName} (${editing.parent.code})` : MAIN_COMPANY}
              disabled
              hint="Use Change parent to move this Distributor."
            />
          ) : tier && !tier.parentId ? (
            <TextField label="Under" value={MAIN_COMPANY} disabled hint="A top tier sits directly under the SCT Main Company." />
          ) : (
            <Select
              searchable
              label="Parent distributor"
              required={!!tier?.parentId}
              placeholder={
                tier ? (parentChoices.length ? 'Choose the parent' : 'No active parent at a higher tier') : 'Choose the tier first'
              }
              disabled={!tier || !parentChoices.length}
              options={parentChoices.map((p) => ({ value: p.id, label: `${p.businessName} (${p.tier.name})` }))}
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              error={errors.parentId}
            />
          )}
          <TextField
            label="Business name"
            required
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            error={errors.businessName}
            maxLength={150}
          />
          <TextField
            label="Owner name"
            required
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
            error={errors.ownerName}
            maxLength={150}
          />
          <TextField
            label="Mobile"
            required
            inputMode="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            error={errors.mobile}
            hint="May be the same as this person's Farmer mobile."
            maxLength={16}
          />
          <TextField
            label="Email (optional)"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={errors.email}
            maxLength={255}
          />
          <TextField
            label="GSTIN (optional)"
            value={gstin}
            onChange={(e) => setGstin(e.target.value)}
            error={errors.gstin}
            maxLength={15}
          />
          <Select
            searchable
            label="SCT officer (optional)"
            placeholder="No officer"
            options={(officers.data ?? []).map((o) => ({ value: o.id, label: `${o.name}${o.designation ? ` (${o.designation})` : ''}` }))}
            value={officerId}
            onChange={(e) => setOfficerId(e.target.value)}
          />
          <TextField
            label="Map pin latitude (optional)"
            inputMode="decimal"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            error={errors.latitude}
            placeholder="18.520430"
          />
          <TextField
            label="Map pin longitude (optional)"
            inputMode="decimal"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            error={errors.longitude}
            placeholder="73.856743"
          />
        </div>
        {editing ? (
          <p className="text-sm text-slate-600">
            Areas: {editing.areas.map((a) => a.name).join(', ') || '—'}. Use <strong>Areas</strong> in the row menu to add or remove them.
          </p>
        ) : tier ? (
          <AreaListPicker
            label={`Areas (${LEVEL_LABEL[tier.areaLevel]})`}
            required
            level={tier.areaLevel}
            value={areas}
            onChange={setAreas}
            error={errors.areas}
            hint="Areas are separate from the hierarchy: they may differ from the parent's and be shared."
          />
        ) : (
          errors.areas && <p className="text-xs text-red-600">Choose the tier, then its areas.</p>
        )}
      </form>
    </Modal>
  );
}
