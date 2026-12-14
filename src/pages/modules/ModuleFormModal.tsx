import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { modulesApi, type Action, type AppModule, type ModuleNode } from '@/api/catalog.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { findNode, subtreeIds, treeOptions } from '@/lib/tree';
import { orNull } from '@/lib/validators';

/** Actions most modules need; pre-ticked for a new module. */
const DEFAULT_ACTIONS = ['view', 'list', 'create', 'edit', 'delete'];

interface Props {
  /** `{ module }` edits it, `{ parentId }` creates (optionally under a parent); null = closed. */
  target: { module: AppModule } | { parentId: string | null } | null;
  onClose: () => void;
  tree: ModuleNode[];
  /** The action catalog. Null when the user cannot list actions: then no permissions are generated. */
  actions: Action[] | null;
  onSaved: (m: AppModule) => void;
}

type Errors = Partial<Record<'code' | 'name' | 'description' | 'sortOrder', string>>;

export function ModuleFormModal({ target, onClose, tree, actions, onSaved }: Props) {
  const editing = target && 'module' in target ? target.module : null;
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [parentId, setParentId] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    const m = 'module' in target ? target.module : null;
    const parent = m ? m.parentId : (target as { parentId: string | null }).parentId;
    setCode(m?.code ?? '');
    setName(m?.name ?? '');
    setDescription(m?.description ?? '');
    setParentId(parent ?? '');
    setIsActive(true);
    const siblings = parent ? (findNode(tree, parent)?.children ?? []) : tree;
    setSortOrder(String(m?.sortOrder ?? Math.max(0, ...siblings.map((s) => s.sortOrder)) + 10));
    setPicked(new Set(m ? [] : DEFAULT_ACTIONS));
    setErrors({});
    setError(null);
    // Reset only when the dialog opens for a new target.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  /** A module cannot move under itself or one of its descendants. */
  const parentOptions = useMemo(() => {
    const node = editing ? findNode(tree, editing.id) : null;
    return treeOptions(tree, (m) => m.name, node ? subtreeIds(node) : new Set());
  }, [tree, editing]);

  const toggle = (c: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c);
      else next.add(c);
      return next;
    });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Errors = {};
    const cleanCode = code.trim().toLowerCase();
    if (!editing && !/^[a-z][a-z0-9_]{1,49}$/.test(cleanCode)) fe.code = '2–50 characters: a–z, 0–9 and _, starting with a letter';
    if (name.trim().length < 2 || name.trim().length > 100) fe.name = 'Name must be 2–100 characters';
    if (description.length > 500) fe.description = 'At most 500 characters';
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 10000) fe.sortOrder = 'A whole number from 0 to 10000';
    setErrors(fe);
    if (Object.keys(fe).length) return;

    setSaving(true);
    setError(null);
    try {
      const saved = editing
        ? await modulesApi.update(editing.id, {
            name: name.trim(),
            description: orNull(description),
            parentId: parentId || null,
            sortOrder: order,
          })
        : await modulesApi.create({
            code: cleanCode,
            name: name.trim(),
            description: orNull(description),
            parentId: parentId || null,
            sortOrder: order,
            isActive,
            actions: actions ? actions.filter((a) => picked.has(a.code)).map((a) => a.code) : [],
          });
      toast.success(
        editing ? `Module ${saved.name} updated` : `Module ${saved.name} created with ${saved.permissions.length} permission(s)`,
      );
      onSaved(saved);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const f = apiErr.fieldErrors;
      if (f.code || f.name || f.description || f.sortOrder)
        setErrors({ code: f.code, name: f.name, description: f.description, sortOrder: f.sortOrder });
      setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${editing.name}` : 'New module'}
      description={
        editing
          ? 'The code is part of every permission key and cannot change.'
          : 'A module is an area of the application that permissions are granted on.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="module-form" loading={saving}>
            {editing ? 'Save' : 'Create module'}
          </Button>
        </>
      }
    >
      <form id="module-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Code"
            required={!editing}
            value={code}
            disabled={!!editing}
            onChange={(e) => setCode(e.target.value.toLowerCase().replace(/\s+/g, '_'))}
            error={errors.code}
            hint={editing ? undefined : 'e.g. invoices → invoices:view, invoices:create…'}
            autoFocus={!editing}
          />
          <TextField
            label="Name"
            required
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
            autoFocus={!!editing}
          />
          <Select
            searchable
            label="Parent module"
            placeholder="None (top level)"
            options={parentOptions}
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          />
          <TextField
            label="Sort order"
            type="number"
            min={0}
            max={10000}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            error={errors.sortOrder}
            hint="Lower numbers come first among siblings."
          />
        </div>
        <TextArea
          label="Description"
          value={description}
          maxLength={500}
          onChange={(e) => setDescription(e.target.value)}
          error={errors.description}
        />

        {!editing && (
          <>
            <div className="flex items-center gap-2.5 text-sm text-slate-700">
              <Switch checked={isActive} onChange={setIsActive} label="Active" />
              <span aria-hidden>{isActive ? 'Active' : 'Inactive: its permissions grant nothing until activated'}</span>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-slate-700">Generate permissions</legend>
              {actions ? (
                <>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {actions.map((a) => (
                      <Checkbox key={a.id} label={a.name} checked={picked.has(a.code)} onChange={() => toggle(a.code)} />
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {picked.size
                      ? `Creates ${[...picked].map((c) => `${code || '<code>'}:${c}`).join(', ')}. Only Super Admin holds them until you grant them to roles.`
                      : 'No permissions will be created. You can add them later.'}
                  </p>
                </>
              ) : (
                <p className="text-sm text-slate-500">
                  You need permissions:list to choose actions; the module will be created without permissions.
                </p>
              )}
            </fieldset>
          </>
        )}
      </form>
    </Modal>
  );
}
