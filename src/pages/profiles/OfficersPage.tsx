import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { Eye, Link2, LogIn, LogOut, Pencil, Plus, PowerOff, Trash2 } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router';
import { toApiError } from '@/api/errors';
import { filesApi, uploadFile } from '@/api/notifications.api';
import type { CreateProfileFor } from '@/api/profileLinks.api';
import { officersApi, type AreaRef, type Officer } from '@/api/profiles.api';
import { TextArea } from '@/components/common/TextArea';
import { designationsApi } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { FileDropzone } from '@/components/common/FileDropzone';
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
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import {
  AreaListPicker,
  cleanMobile,
  LinkedUserCell,
  LinkUserModal,
  MOBILE_RE,
  ProfileStatusBadge,
  STATUS_FILTER,
  StatusActionModal,
  type StatusAction,
} from './ProfileParts';
import { DeactivateOfficerModal, OfficerActivityModal } from './OfficerPanels';

const FILTERS = ['status', 'designationId'] as const;

/** SCT Officer profiles: designation and Districts covered. Uses the RBAC permissions officers:*. */
export function OfficersPage() {
  const { can, isSuperAdmin } = useCan();
  const list = useListQuery<Officer>({
    fetcher: (q, signal) => officersApi.list(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const designations = useAsync(() => designationsApi.list(), []);

  const [editing, setEditing] = useState<Officer | 'new' | null>(null);
  /** Login user to link to the new officer ("Create officer profile" from Access Control → Users). */
  const [createFor, setCreateFor] = useState<CreateProfileFor | null>(null);
  const canCreate = can('officers:create') && isSuperAdmin;
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const target = (location.state as { createFor?: CreateProfileFor } | null)?.createFor;
    if (!target) return;
    if (canCreate) {
      setCreateFor(target);
      setEditing('new');
    }
    // Clear the router state so a refresh does not reopen the form.
    navigate(location.pathname + location.search, { replace: true, state: null });
    // Read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /** After a create: back to page 1 in the default (newest first) order, so the new record shows at the top. */
  const showNewest = () => {
    setParams({ page: 1, sortBy: 'createdAt', sortOrder: 'desc' });
    reload();
  };
  const [linking, setLinking] = useState<Officer | null>(null);
  const [acting, setActing] = useState<{ o: Officer; action: StatusAction } | null>(null);
  const [deleting, setDeleting] = useState<Officer | null>(null);
  const [viewing, setViewing] = useState<Officer | null>(null);
  const [deactivating, setDeactivating] = useState<Officer | null>(null);

  const columns = useMemo<Column<Officer>[]>(() => {
    const cols: Column<Officer>[] = [
      {
        key: 'name',
        header: 'Officer',
        sortKey: 'firstName',
        cell: (o) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{o.name}</p>
            <p className="font-mono text-xs text-slate-500">{o.code}</p>
          </div>
        ),
      },
      {
        key: 'mobile',
        header: 'Mobile',
        sortKey: 'mobile',
        cell: (o) => <span className="whitespace-nowrap tabular-nums">{o.mobile}</span>,
      },
      { key: 'designation', header: 'Designation', cell: (o) => o.designation?.name ?? <span className="text-slate-400">—</span> },
      {
        key: 'districts',
        header: 'Districts',
        cell: (o) =>
          o.districts.length ? (
            <span className="text-sm text-slate-700" title={o.districts.map((d) => d.name).join(', ')}>
              {o.districts
                .slice(0, 2)
                .map((d) => d.name)
                .join(', ')}
              {o.districts.length > 2 && <span className="text-slate-500"> +{o.districts.length - 2}</span>}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'mapped',
        header: 'Mapped',
        cell: (o) => (
          <span className="text-xs whitespace-nowrap text-slate-600">
            {o.farmerCount} farmers · {o.distributorCount} distributors
          </span>
        ),
      },
      { key: 'user', header: 'Login user', cell: (o) => <LinkedUserCell user={o.user} /> },
      {
        key: 'status',
        header: 'Status',
        cell: (o) => {
          const on = o.status === 'ACTIVE';
          const canTurnOn = o.status === 'SUSPENDED' || o.status === 'DEACTIVATED';
          return (
            <StatusToggle
              active={on}
              entityLabel={o.name}
              readOnly={!can('officers:edit')}
              disabled={!on && !canTurnOn}
              disabledReason="Only a suspended or deactivated officer can be reactivated"
              notify={false}
              switchLabel={`${on ? 'Suspend' : 'Reactivate'} ${o.name}`}
              stateText={<ProfileStatusBadge status={o.status} reason={o.statusReason} loginEnabled={o.loginEnabled} />}
              onToggle={() => {
                setActing({
                  o,
                  action: on
                    ? {
                        label: 'Suspend',
                        change: { status: 'SUSPENDED' },
                        reason: true,
                        tone: 'danger',
                        message: 'The officer cannot use the app and all their sessions end now.',
                      }
                    : {
                        label: 'Reactivate',
                        change: { status: 'ACTIVE' },
                        reason: o.status === 'DEACTIVATED',
                        message: 'Mark the officer active again. Farmers and distributors that were moved stay with their new officer.',
                      },
                });
                return Promise.resolve();
              }}
            />
          );
        },
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (o) => {
          const edit = !can('officers:edit');
          const busy = o.farmerCount + o.distributorCount > 0;
          return (
            <RowActions
              label={`Actions for ${o.name}`}
              actions={[
                { label: 'Profile & activity', icon: Eye, onClick: () => setViewing(o) },
                { label: 'Edit', icon: Pencil, hidden: edit, onClick: () => setEditing(o) },
                { label: o.user ? 'Change login user' : 'Link login user', icon: Link2, hidden: edit, onClick: () => setLinking(o) },
                {
                  label: 'Deactivate & reassign',
                  icon: PowerOff,
                  danger: true,
                  hidden: edit || o.status === 'DEACTIVATED',
                  onClick: () => setDeactivating(o),
                },
                {
                  label: o.loginEnabled ? 'Turn login off' : 'Turn login on',
                  icon: o.loginEnabled ? LogOut : LogIn,
                  hidden: edit,
                  onClick: () =>
                    setActing({
                      o,
                      action: {
                        label: o.loginEnabled ? 'Turn login off' : 'Turn login on',
                        change: { loginEnabled: !o.loginEnabled },
                        message: o.loginEnabled ? 'Turning login off ends all sessions now.' : 'The officer may sign in again.',
                      },
                    }),
                },
                {
                  label: 'Delete',
                  icon: Trash2,
                  danger: true,
                  hidden: !can('officers:delete'),
                  disabled: busy,
                  hint: busy ? 'Move their farmers and distributors to another officer first.' : undefined,
                  onClick: () => setDeleting(o),
                },
              ]}
            />
          );
        },
      },
    ];
    return cols;
  }, [can]);

  return (
    <>
      <PageHeader
        title="Officers"
        description="SCT field officers. A designation is a label; what an officer may do comes from the roles of their login user."
        actions={
          canCreate && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> New officer
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, mobile or code"
        />
        <Select
          className="w-44"
          placeholder="All statuses"
          options={STATUS_FILTER.filter((s) => s.value === 'ACTIVE' || s.value === 'SUSPENDED')}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <Select
          searchable
          className="w-44"
          placeholder="All designations"
          options={(designations.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
          value={params.filters.designationId}
          onChange={(e) => setParams({ filters: { designationId: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(o) => o.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No officers found"
        emptyText={list.hasFilters() || params.search ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <OfficerFormModal
        officer={editing}
        createFor={editing === 'new' ? createFor : null}
        onClose={() => {
          setEditing(null);
          setCreateFor(null);
        }}
        onSaved={editing === 'new' ? showNewest : reload}
      />
      <LinkUserModal
        open={!!linking}
        roleCode="OFFICER"
        profileLabel={linking?.name ?? ''}
        current={linking?.user ?? null}
        load={officersApi.linkableUsers}
        link={async (userId) => updateRow((x) => x.id === linking!.id, await officersApi.linkUser(linking!.id, userId))}
        onClose={() => setLinking(null)}
      />
      <StatusActionModal
        target={acting?.o.name ?? null}
        action={acting?.action ?? null}
        onClose={() => setActing(null)}
        run={async (change) => updateRow((x) => x.id === acting!.o.id, await officersApi.setStatus(acting!.o.id, change))}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete officer"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete officer <strong>{deleting.name}</strong> ({deleting.code})?
            </>
          )
        }
        onConfirm={async () => {
          await officersApi.remove(deleting!.id);
          toast.success(`Officer ${deleting!.name} deleted`);
          reload();
        }}
      />
      <OfficerActivityModal officer={viewing} onClose={() => setViewing(null)} />
      <DeactivateOfficerModal officer={deactivating} onClose={() => setDeactivating(null)} onDone={reload} />
    </>
  );
}

/** Latest date of birth for an 18-year-old today. */
const adultCutoff = () => {
  const t = new Date();
  return new Date(Date.UTC(t.getFullYear() - 18, t.getMonth(), t.getDate())).toISOString().slice(0, 10);
};

function OfficerFormModal({
  officer,
  createFor = null,
  onClose,
  onSaved,
}: {
  officer: Officer | 'new' | null;
  /** New officer only: prefill from this login user and link it on save. */
  createFor?: CreateProfileFor | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = officer && officer !== 'new' ? officer : null;
  const linkUser = editing ? null : createFor;
  const designations = useAsync(() => designationsApi.list({ status: 'active' }), [], !!officer);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [designationId, setDesignationId] = useState('');
  const [districts, setDistricts] = useState<AreaRef[]>([]);
  const [employeeId, setEmployeeId] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [address, setAddress] = useState('');
  const [photoKey, setPhotoKey] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!officer) return;
    const phone = linkUser?.mobile ? cleanMobile(linkUser.mobile) : '';
    setFirstName(editing?.firstName ?? linkUser?.firstName ?? '');
    setLastName(editing?.lastName ?? linkUser?.lastName ?? '');
    setMobile(editing?.mobile ?? (MOBILE_RE.test(phone) ? phone : ''));
    setEmail(editing?.email ?? linkUser?.email ?? '');
    setDesignationId(editing?.designationId ?? '');
    setDistricts(editing?.districts ?? []);
    setEmployeeId(editing?.employeeId ?? '');
    setDateOfBirth(editing?.dateOfBirth?.slice(0, 10) ?? '');
    setAddress(editing?.address ?? '');
    setPhotoKey(editing?.photoKey ?? '');
    setPhotoUrl(null);
    if (editing?.photoKey)
      filesApi
        .url(editing.photoKey)
        .then(setPhotoUrl)
        .catch(() => setPhotoUrl(null));
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [officer, linkUser]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (firstName.trim().length < 2) fe.firstName = 'At least 2 characters';
    if (!MOBILE_RE.test(cleanMobile(mobile))) fe.mobile = 'A 10-digit Indian mobile number';
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) fe.email = 'Enter a valid email';
    if (!/^[A-Za-z0-9-]{3,20}$/.test(employeeId.trim())) fe.employeeId = '3–20 letters, digits or hyphens';
    if (!dateOfBirth) fe.dateOfBirth = 'Enter the date of birth';
    else if (dateOfBirth > adultCutoff()) fe.dateOfBirth = 'The officer must be 18 or older';
    if (address.trim().length < 10) fe.address = '10–250 characters';
    if (!photoKey) fe.photo = 'Upload a photo (JPG or PNG)';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const body = {
        firstName: firstName.trim(),
        lastName: lastName.trim() || null,
        mobile: cleanMobile(mobile),
        email: email.trim() || null,
        designationId: designationId || null,
        districtIds: districts.map((d) => d.id),
        employeeId: employeeId.trim(),
        dateOfBirth,
        address: address.trim(),
        photoKey,
      };
      if (editing) await officersApi.update(editing.id, body);
      else await officersApi.create(linkUser ? { ...body, userId: linkUser.userId } : body);
      toast.success(editing ? 'Officer updated' : `Officer ${body.firstName} created`);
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
      open={!!officer}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${editing.name}` : 'New officer'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="officer-form" loading={saving} disabled={uploading}>
            {editing ? 'Save' : 'Create officer'}
          </Button>
        </>
      }
    >
      <form id="officer-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <FormSection title="Photo" description="Shown on the officer's profile and ID. Use a recent, clear face photo.">
          <FileDropzone
            id="officer-photo"
            className="sm:col-span-2"
            label="Photo"
            required
            variant="image"
            round
            accept="image/jpeg,image/png"
            hint="JPG or PNG. A clear face photo."
            previewUrl={photoUrl}
            busy={uploading}
            error={errors.photo}
            onRemove={() => {
              setPhotoKey('');
              setPhotoUrl(null);
            }}
            onFiles={async ([file]) => {
              if (!file) return;
              setUploading(true);
              try {
                setPhotoKey(await uploadFile('OFFICER_PHOTO', file));
                setPhotoUrl(URL.createObjectURL(file));
                setErrors((x) => ({ ...x, photo: '' }));
              } catch (err) {
                setErrors((x) => ({ ...x, photo: toApiError(err).message }));
              } finally {
                setUploading(false);
              }
            }}
          />
        </FormSection>

        <FormSection title="Personal details" description="Name, date of birth and the officer's employee ID.">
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
            label="Date of birth"
            required
            type="date"
            max={adultCutoff()}
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            error={errors.dateOfBirth}
          />
          <TextField
            label="Employee ID"
            required
            value={employeeId}
            onChange={(e) => setEmployeeId(e.target.value)}
            error={errors.employeeId}
            maxLength={20}
          />
        </FormSection>

        <FormSection title="Contact" description="How to reach the officer.">
          <TextField
            label="Mobile"
            required
            inputMode="tel"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            error={errors.mobile}
            hint="Not shared with any Farmer, Distributor or admin login."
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
          <TextArea
            className="sm:col-span-2"
            label="Address"
            required
            rows={2}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            error={errors.address}
            maxLength={250}
          />
        </FormSection>

        <FormSection title="Work" description="Designation and the Districts this officer covers.">
          {linkUser && (
            <div className="sm:col-span-2">
              <Alert>
                Login user <strong>{linkUser.username}</strong> will be linked.
              </Alert>
            </div>
          )}
          <Select
            searchable
            label="Designation"
            placeholder="No designation"
            options={(designations.data ?? []).map((d) => ({ value: d.id, label: `${d.name} (${d.code})` }))}
            value={designationId}
            onChange={(e) => setDesignationId(e.target.value)}
          />
          <div className="sm:col-span-2">
            <AreaListPicker
              label="Districts covered"
              level="DISTRICT"
              value={districts}
              onChange={setDistricts}
              hint="Farmers mapped to this officer must live in these Districts."
            />
          </div>
        </FormSection>
      </form>
    </Modal>
  );
}

/** A titled block of the officer form: small uppercase heading, short description, then a two-column grid on sm+. */
function FormSection({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
      <legend className="float-left w-full text-xs font-semibold tracking-wider text-slate-500 uppercase">{title}</legend>
      <p className="clear-both pt-0.5 text-xs text-slate-500">{description}</p>
      <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}
