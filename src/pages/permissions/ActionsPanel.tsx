import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { actionsApi, type Action } from '@/api/catalog.api';
import { toApiError } from '@/api/errors';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { RowActions } from '@/components/common/RowActions';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';

/**
 * The action catalog (view, list, create, export, approve…). A permission is a module + action,
 * so a new action becomes available to every module. System actions cannot be deleted, and an
 * action still used by permissions cannot be deleted either.
 */
export function ActionsPanel({
  actions,
  loading,
  error,
  onChanged,
}: {
  actions: Action[];
  loading: boolean;
  error: string | null;
  onChanged: () => void;
}) {
  const { can } = useCan();
  const [editing, setEditing] = useState<Action | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Action | null>(null);

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Actions are the verbs of permissions. Each module offers some of them.</p>
        {can('permissions:create') && (
          <Button onClick={() => setEditing('new')}>
            <Plus className="size-4" /> New action
          </Button>
        )}
      </div>
      <DataTable
        rows={actions}
        rowKey={(a) => a.id}
        loading={loading}
        error={error}
        onRetry={onChanged}
        emptyTitle="No actions"
        columns={[
          {
            key: 'name',
            header: 'Action',
            cell: (a) => (
              <div className="flex items-center gap-2">
                <span className="font-medium">{a.name}</span>
                {a.isSystem && <Badge>system</Badge>}
              </div>
            ),
          },
          {
            key: 'code',
            header: 'Code',
            cell: (a) => <code className="font-mono text-xs text-slate-600">{a.code}</code>,
          },
          {
            key: 'order',
            header: 'Order',
            className: 'text-center',
            headerClassName: 'text-center',
            cell: (a) => a.sortOrder,
          },
          {
            key: 'used',
            header: 'Permissions',
            className: 'text-center',
            headerClassName: 'text-center',
            cell: (a) => a.permissionCount,
          },
          {
            key: 'actions',
            header: <span className="sr-only">Actions</span>,
            className: 'w-12 text-right',
            cell: (a) => (
              <RowActions
                label={`Actions for ${a.name}`}
                actions={[
                  {
                    label: 'Edit',
                    icon: Pencil,
                    hidden: !can('permissions:edit'),
                    onClick: () => setEditing(a),
                  },
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    hidden: !can('permissions:delete'),
                    disabled: a.isSystem || a.permissionCount > 0,
                    hint: a.isSystem ? 'System actions cannot be deleted' : `Used by ${a.permissionCount} permission(s)`,
                    onClick: () => setDeleting(a),
                  },
                ]}
              />
            ),
          },
        ]}
      />
      <ActionFormModal
        action={editing}
        onClose={() => setEditing(null)}
        onSaved={onChanged}
        nextOrder={Math.max(0, ...actions.map((a) => a.sortOrder)) + 10}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete action"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete the action <strong>{deleting.name}</strong> ({deleting.code})? It is no longer offered as a column of the permission
              matrix.
            </>
          )
        }
        onConfirm={async () => {
          await actionsApi.remove(deleting!.id);
          toast.success(`Action ${deleting!.name} deleted`);
          onChanged();
        }}
      />
    </>
  );
}

function ActionFormModal({
  action,
  onClose,
  onSaved,
  nextOrder,
}: {
  action: Action | 'new' | null;
  onClose: () => void;
  onSaved: () => void;
  nextOrder: number;
}) {
  const editing = action && action !== 'new' ? action : null;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [order, setOrder] = useState('0');
  const [errors, setErrors] = useState<{
    code?: string;
    name?: string;
    order?: string;
  }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!action) return;
    setCode(editing?.code ?? '');
    setName(editing?.name ?? '');
    setOrder(String(editing?.sortOrder ?? nextOrder));
    setErrors({});
    setError(null);
  }, [action, editing, nextOrder]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (!editing && !/^[a-z][a-z0-9_]{1,49}$/.test(code)) fe.code = '2–50 characters: a–z, 0–9 and _, starting with a letter';
    if (name.trim().length < 2 || name.trim().length > 50) fe.name = 'Name must be 2–50 characters';
    const n = Number(order);
    if (!Number.isInteger(n) || n < 0 || n > 10000) fe.order = 'A whole number from 0 to 10000';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      if (editing)
        await actionsApi.update(editing.id, {
          name: name.trim(),
          sortOrder: n,
        });
      else await actionsApi.create({ code, name: name.trim(), sortOrder: n });
      toast.success(editing ? 'Action updated' : `Action ${code} created`);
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
      open={!!action}
      onClose={onClose}
      busy={saving}
      size="sm"
      title={editing ? `Edit ${editing.name}` : 'New action'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="action-form" loading={saving}>
            {editing ? 'Save' : 'Create action'}
          </Button>
        </>
      }
    >
      <form id="action-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="Code"
          required={!editing}
          value={code}
          disabled={!!editing}
          onChange={(e) => setCode(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
          error={errors.code}
          hint={editing ? 'The code cannot be changed.' : 'Used in permission keys, e.g. "approve" → invoices:approve.'}
        />
        <TextField label="Name" required value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={50} />
        <TextField
          label="Column order"
          type="number"
          min={0}
          max={10000}
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          error={errors.order}
          hint="Lower numbers appear first in the permission matrix."
        />
      </form>
    </Modal>
  );
}
