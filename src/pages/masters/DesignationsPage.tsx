import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArchiveRestore, Pencil, Plus, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { designationsApi, type Designation } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { LiveDeletedToggle, useLiveOrDeleted } from '@/components/common/LiveDeletedToggle';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';

/** SCT Officer Designations (FCO, BCO, DCO, SCO, + new ones): labels only, they grant no access. */
export function DesignationsPage() {
  const { can } = useCan();
  const [view, setView] = useLiveOrDeleted(can('designations:delete'));
  const deletedView = view === 'deleted';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const list = useAsync(
    () =>
      designationsApi.list({
        sort: 'newest',
        ...(search ? { search } : {}),
        ...(status ? { status } : {}),
        ...(deletedView ? { deleted: 'true' } : {}),
      }),
    [search, status, deletedView],
  );
  const rows = list.data ?? [];
  const [editing, setEditing] = useState<Designation | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Designation | null>(null);
  const [restoring, setRestoring] = useState<Designation | null>(null);
  const replace = (d: Designation) => list.setData((rs) => rs?.map((r) => (r.id === d.id ? d : r)) ?? null);

  const columns = useMemo<Column<Designation>[]>(() => {
    const cols: Column<Designation>[] = [
      {
        key: 'name',
        header: 'Designation',
        cell: (d) => (
          <div className="min-w-40">
            <p className="font-medium text-slate-900">{d.name}</p>
            <p className="font-mono text-xs text-slate-500">{d.code}</p>
          </div>
        ),
      },
      {
        key: 'description',
        header: 'Description',
        cell: (d) => <p className="line-clamp-2 max-w-md text-slate-600">{d.description ?? <span className="text-slate-400">—</span>}</p>,
      },
      { key: 'order', header: 'Order', className: 'text-center', headerClassName: 'text-center', cell: (d) => d.sortOrder },
    ];
    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (d) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(d.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (d) => (
          <StatusToggle
            active={d.isActive}
            entityLabel={`Designation ${d.name}`}
            readOnly={!can('designations:edit')}
            onToggle={async (next) => replace(await designationsApi.setStatus(d.id, next))}
          />
        ),
      });
    }
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (d) => (
        <RowActions
          label={`Actions for ${d.name}`}
          actions={
            deletedView
              ? [{ label: 'Restore', icon: ArchiveRestore, hidden: !can('designations:delete'), onClick: () => setRestoring(d) }]
              : [
                  { label: 'Edit', icon: Pencil, hidden: !can('designations:edit'), onClick: () => setEditing(d) },
                  { label: 'Delete', icon: Trash2, danger: true, hidden: !can('designations:delete'), onClick: () => setDeleting(d) },
                ]
          }
        />
      ),
    });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, deletedView]);

  return (
    <>
      <PageHeader
        title="Designations"
        description="Officer titles such as FCO, BCO, DCO and SCO. A designation is a label for display and filters; it grants no access."
        actions={
          !deletedView &&
          can('designations:create') && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> New designation
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:w-72" value={search} onChange={setSearch} placeholder="Search code or name" />
        {!deletedView && (
          <Select
            className="w-40"
            placeholder="All statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          />
        )}
        <ResetFiltersButton
          active={!!search || !!status}
          onClick={() => {
            setSearch('');
            setStatus('');
          }}
        />
        {can('designations:delete') && (
          <div className="ml-auto">
            <LiveDeletedToggle value={view} onChange={setView} liveLabel="Designations" />
          </div>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(d) => d.id}
        loading={list.loading && !list.data}
        error={list.error}
        onRetry={list.reload}
        emptyTitle={deletedView ? 'No deleted designations' : 'No designations found'}
        emptyText={search || status ? 'Try a different search or filter.' : undefined}
      />

      <DesignationFormModal
        designation={editing}
        nextOrder={Math.max(0, ...rows.map((d) => d.sortOrder)) + 1}
        onClose={() => setEditing(null)}
        onSaved={list.reload}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete designation"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete the designation <strong>{deleting.name}</strong> ({deleting.code})? You can restore it from the Deleted list.
            </>
          )
        }
        onConfirm={async () => {
          await designationsApi.remove(deleting!.id);
          toast.success(`Designation ${deleting!.name} deleted`);
          list.reload();
        }}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title="Restore designation"
        confirmLabel="Restore"
        tone="primary"
        message={
          restoring && (
            <>
              Restore the designation <strong>{restoring.name}</strong>? It comes back inactive.
            </>
          )
        }
        onConfirm={async () => {
          await designationsApi.restore(restoring!.id);
          toast.success(`Designation ${restoring!.name} restored (inactive)`);
          list.reload();
        }}
      />
    </>
  );
}

function DesignationFormModal({
  designation,
  nextOrder,
  onClose,
  onSaved,
}: {
  designation: Designation | 'new' | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = designation && designation !== 'new' ? designation : null;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [order, setOrder] = useState('0');
  const [errors, setErrors] = useState<{ code?: string; name?: string; order?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!designation) return;
    setCode(editing?.code ?? '');
    setName(editing?.name ?? '');
    setDescription(editing?.description ?? '');
    setOrder(String(editing?.sortOrder ?? nextOrder));
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [designation]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (!editing && !/^[A-Za-z][A-Za-z0-9_ .-]{1,29}$/.test(code.trim())) fe.code = '2–30 characters, starting with a letter';
    if (name.trim().length < 2 || name.trim().length > 60) fe.name = 'Name must be 2–60 characters';
    const n = Number(order);
    if (!Number.isInteger(n) || n < 0 || n > 10000) fe.order = 'A whole number from 0 to 10000';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const body = { name: name.trim(), description: description.trim() || null, sortOrder: n };
      if (editing) await designationsApi.update(editing.id, body);
      else await designationsApi.create({ ...body, code: code.trim() });
      toast.success(editing ? 'Designation updated' : `Designation ${body.name} created`);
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
      open={!!designation}
      onClose={onClose}
      busy={saving}
      size="sm"
      title={editing ? `Edit ${editing.name}` : 'New designation'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="designation-form" loading={saving}>
            {editing ? 'Save' : 'Create designation'}
          </Button>
        </>
      }
    >
      <form id="designation-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="Code"
          required={!editing}
          value={code}
          disabled={!!editing}
          onChange={(e) => setCode(e.target.value)}
          error={errors.code}
          hint={editing ? 'The code cannot be changed.' : 'e.g. FCO. Stored in capitals.'}
          maxLength={30}
        />
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={60} />
        <TextArea
          label="Description (optional)"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={500}
        />
        <TextField
          label="Order in lists"
          type="number"
          min={0}
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          error={errors.order}
        />
      </form>
    </Modal>
  );
}
