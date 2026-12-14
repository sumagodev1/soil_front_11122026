import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { permissionsApi, type Action, type ModuleNode, type Permission } from '@/api/catalog.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { findNode, treeOptions } from '@/lib/tree';
import { orNull } from '@/lib/validators';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit the description of this permission; omit to create. */
  permission?: Permission | null;
  modules: ModuleNode[];
  actions: Action[];
  /** Pre-select a module (e.g. "Add permission" from the Modules screen). */
  defaultModuleId?: string;
  onSaved: (p: Permission) => void;
}

/**
 * Create `module:action` or edit a permission's description. The key itself is derived from the
 * module and action codes and never changes. Actions the module already has are disabled.
 */
export function PermissionFormModal({ open, onClose, permission, modules, actions, defaultModuleId, onSaved }: Props) {
  const editing = !!permission;
  const [moduleId, setModuleId] = useState('');
  const [actionId, setActionId] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<{
    moduleId?: string;
    actionId?: string;
    description?: string;
  }>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setModuleId(permission?.module.id ?? defaultModuleId ?? '');
    setActionId(permission?.action.id ?? '');
    setDescription(permission?.description ?? '');
    setError(null);
    setFieldErr({});
  }, [open, permission, defaultModuleId]);

  const selectedModule = moduleId ? findNode(modules, moduleId) : null;
  const taken = useMemo(() => new Set(selectedModule?.permissions.map((p) => p.action.id) ?? []), [selectedModule]);
  const actionOptions = actions.map((a) => ({
    value: a.id,
    label: taken.has(a.id) ? `${a.name} (exists)` : a.name,
  }));
  const key = selectedModule && actionId ? `${selectedModule.code}:${actions.find((a) => a.id === actionId)?.code ?? ''}` : null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof fieldErr = {};
    if (!editing && !moduleId) fe.moduleId = 'Choose a module';
    if (!editing && !actionId) fe.actionId = 'Choose an action';
    else if (!editing && taken.has(actionId)) fe.actionId = 'This module already has that permission';
    if (description.length > 500) fe.description = 'At most 500 characters';
    setFieldErr(fe);
    if (Object.keys(fe).length) return;

    setSaving(true);
    setError(null);
    try {
      const saved = permission
        ? await permissionsApi.update(permission.id, orNull(description))
        : await permissionsApi.create({
            moduleId,
            actionId,
            description: orNull(description),
          });
      toast.success(editing ? 'Permission updated' : `Permission ${saved.key} created`);
      onSaved(saved);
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
      title={editing ? `Edit ${permission!.key}` : 'New permission'}
      description={
        editing ? 'Only the description can change; the key is fixed.' : 'A permission is a module + action pair, e.g. reports:export.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="permission-form" loading={saving}>
            {editing ? 'Save' : 'Create permission'}
          </Button>
        </>
      }
    >
      <form id="permission-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {!editing && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              searchable
              label="Module"
              required
              placeholder="Choose…"
              options={treeOptions(modules, (m) => m.name)}
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              error={fieldErr.moduleId}
            />
            <Select
              searchable
              label="Action"
              required
              placeholder="Choose…"
              options={actionOptions}
              value={actionId}
              onChange={(e) => setActionId(e.target.value)}
              error={fieldErr.actionId}
            />
          </div>
        )}
        {key && !editing && (
          <p className="text-sm text-slate-600">
            Key: <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs">{key}</code>
          </p>
        )}
        <TextArea
          label="Description"
          value={description}
          maxLength={500}
          onChange={(e) => setDescription(e.target.value)}
          error={fieldErr.description}
          hint={editing ? undefined : 'Optional. Defaults to "<Action> <Module>".'}
        />
        {!editing && (
          <p className="text-xs text-slate-500">
            New permissions are granted to nobody except Super Admin. Grant them to roles in the role's permission matrix.
          </p>
        )}
      </form>
    </Modal>
  );
}
