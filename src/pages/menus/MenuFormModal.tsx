import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import type { Role } from '@/api/roles.api';
import { menusApi, type AdminMenu, type AdminMenuNode, type ModuleNode, type Permission } from '@/api/catalog.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { findNode, subtreeIds, treeOptions } from '@/lib/tree';

const MAX_PERMISSIONS = 20;
const ICON_RE = /^[a-z0-9-]{1,50}$/;
const ROUTE_RE = /^\/[A-Za-z0-9\-_/:]*$/;

interface Props {
  /** `{ menu }` edits it, `{ parentId }` creates; null = closed. */
  target: { menu: AdminMenu } | { parentId: string | null } | null;
  onClose: () => void;
  tree: AdminMenuNode[];
  /** Module tree for the "module" link; null when the user cannot list modules. */
  modules: ModuleNode[] | null;
  /** Every permission; null when the user cannot list permissions (then the visibility rule is kept as is). */
  permissions: Permission[] | null;
  /** Every live role; null when the user cannot list roles (then the role assignment is kept as is). */
  roles: Role[] | null;
  onSaved: () => void;
}

const SUPER_ADMIN = 'SUPER_ADMIN';

type Errors = Partial<Record<'title' | 'icon' | 'route' | 'sortOrder' | 'permissionIds', string>>;

export function MenuFormModal({ target, onClose, tree, modules, permissions, roles, onSaved }: Props) {
  const editing = target && 'menu' in target ? target.menu : null;
  const [title, setTitle] = useState('');
  const [icon, setIcon] = useState('');
  const [route, setRoute] = useState('');
  const [parentId, setParentId] = useState('');
  const [moduleId, setModuleId] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [permIds, setPermIds] = useState<string[]>([]);
  const [permSearch, setPermSearch] = useState('');
  /** 'auto' (new items only): the API picks the roles holding one of the item's permissions. */
  const [roleMode, setRoleMode] = useState<'auto' | 'pick'>('auto');
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!target) return;
    const m = 'menu' in target ? target.menu : null;
    const parent = m ? m.parentId : (target as { parentId: string | null }).parentId;
    const siblings = parent ? (findNode(tree, parent)?.children ?? []) : tree;
    setTitle(m?.title ?? '');
    setIcon(m?.icon ?? '');
    setRoute(m?.route ?? '');
    setParentId(parent ?? '');
    setModuleId(m?.module?.id ?? '');
    setSortOrder(String(m?.sortOrder ?? Math.max(0, ...siblings.map((s) => s.sortOrder)) + 10));
    setIsActive(true);
    setPermIds(m?.permissions.map((p) => p.id) ?? []);
    setPermSearch('');
    setRoleMode(m ? 'pick' : 'auto');
    setRoleIds(m?.roles.map((r) => r.id) ?? []);
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  const parentOptions = useMemo(() => {
    const node = editing ? findNode(tree, editing.id) : null;
    return treeOptions(tree, (m) => m.title, node ? subtreeIds(node) : new Set());
  }, [tree, editing]);

  const byId = useMemo(() => new Map((permissions ?? []).map((p) => [p.id, p])), [permissions]);
  const shownPermissions = useMemo(() => {
    const q = permSearch.trim().toLowerCase();
    return (permissions ?? []).filter((p) => !q || p.key.includes(q) || (p.description ?? '').toLowerCase().includes(q));
  }, [permissions, permSearch]);

  /** Picking a module suggests its "list"/"view" permission as the visibility rule, if none is set. */
  function pickModule(id: string) {
    setModuleId(id);
    if (!id || permIds.length || !permissions) return;
    const mod = modules && findNode(modules, id);
    const suggestion = mod?.permissions.find((p) => p.action.code === 'list') ?? mod?.permissions.find((p) => p.action.code === 'view');
    if (suggestion) setPermIds([suggestion.id]);
  }

  const pickableRoles = useMemo(() => (roles ?? []).filter((r) => r.code !== SUPER_ADMIN), [roles]);
  const toggleRole = (id: string) => setRoleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const togglePermission = (id: string) =>
    setPermIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= MAX_PERMISSIONS ? prev : [...prev, id]));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Errors = {};
    const t = title.trim();
    const i = icon.trim();
    const r = route.trim();
    if (!t || t.length > 100) fe.title = 'Title must be 1–100 characters';
    if (i && !ICON_RE.test(i)) fe.icon = 'A lucide icon name: a–z, 0–9 and -, e.g. "file-text"';
    if (r && (!ROUTE_RE.test(r) || r.length > 255)) fe.route = 'Must start with "/" and contain only path characters';
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0 || order > 10000) fe.sortOrder = 'A whole number from 0 to 10000';
    if (permIds.length > MAX_PERMISSIONS) fe.permissionIds = `At most ${MAX_PERMISSIONS} permissions`;
    setErrors(fe);
    if (Object.keys(fe).length) return;

    const input = {
      title: t,
      icon: i || null,
      route: r || null,
      parentId: parentId || null,
      // Without modules:list the module cannot be picked: keep what is there.
      ...(modules ? { moduleId: moduleId || null } : {}),
      sortOrder: order,
      ...(permissions ? { permissionIds: permIds } : {}),
      // Group headings need no roles; without roles:list (or on "automatic") the API decides / keeps them.
      ...(roles && r && roleMode === 'pick' ? { roleIds } : {}),
    };
    setSaving(true);
    setError(null);
    try {
      if (editing) await menusApi.update(editing.id, input);
      else await menusApi.create({ moduleId: null, permissionIds: [], ...input, isActive });
      toast.success(editing ? `Menu "${t}" updated` : `Menu "${t}" created`);
      onSaved();
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const f = apiErr.fieldErrors;
      setErrors({ title: f.title, icon: f.icon, route: f.route, sortOrder: f.sortOrder, permissionIds: f.permissionIds });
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
      size="xl"
      title={editing ? `Edit "${editing.title}"` : 'New menu item'}
      description="A menu item without a route is a group heading. Visibility follows the permissions below."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="menu-form" loading={saving}>
            {editing ? 'Save' : 'Create menu item'}
          </Button>
        </>
      }
    >
      <form id="menu-form" onSubmit={onSubmit} noValidate className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <TextField
            label="Title"
            required
            value={title}
            maxLength={100}
            onChange={(e) => setTitle(e.target.value)}
            error={errors.title}
            autoFocus
          />
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <TextField
                label="Icon"
                value={icon}
                onChange={(e) => setIcon(e.target.value.toLowerCase().trim())}
                error={errors.icon}
                hint="A lucide.dev icon name, e.g. users, shield, file-text"
              />
            </div>
            <div
              className="mt-6 flex size-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600"
              aria-label="Icon preview"
            >
              {icon && ICON_RE.test(icon) ? <MenuIcon name={icon} className="size-5" /> : null}
            </div>
          </div>
          <TextField
            label="Route"
            value={route}
            placeholder="/reports"
            onChange={(e) => setRoute(e.target.value)}
            error={errors.route}
            hint="Leave empty for a group heading."
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              searchable
              label="Parent"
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
            />
          </div>
          {modules ? (
            <Select
              searchable
              label="Module"
              placeholder="None"
              options={treeOptions(modules, (m) => m.name)}
              value={moduleId}
              onChange={(e) => pickModule(e.target.value)}
            />
          ) : (
            editing?.module && <p className="text-sm text-slate-600">Module: {editing.module.name}</p>
          )}
          {!editing && (
            <div className="flex items-center gap-2.5 text-sm text-slate-700">
              <Switch checked={isActive} onChange={setIsActive} label="Active" />
              <span aria-hidden>{isActive ? 'Active: shown in the sidebar' : 'Inactive: hidden from everyone'}</span>
            </div>
          )}

          <fieldset className="min-w-0 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-medium text-slate-700">Shown in the sidebar of</legend>
            {!route.trim() ? (
              <p className="text-xs text-slate-500">A group heading needs no roles: it shows whenever one of its items shows.</p>
            ) : !roles ? (
              <p className="text-xs text-slate-500">
                You need roles:list to change which roles show this item.
                {editing && ` Currently: ${editing.roles.map((r) => r.name).join(', ') || 'Super Admin only'}.`}
              </p>
            ) : (
              <div className="space-y-2">
                {!editing && (
                  <div className="flex flex-col gap-1.5 text-sm text-slate-700" role="radiogroup" aria-label="Which roles show this item">
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="role-mode"
                        className="mt-1 accent-brand-600"
                        checked={roleMode === 'auto'}
                        onChange={() => setRoleMode('auto')}
                      />
                      <span>
                        Automatic
                        <span className="block text-xs text-slate-500">
                          Every role that holds one of the permissions on the right (all roles if none).
                        </span>
                      </span>
                    </label>
                    <label className="flex items-start gap-2">
                      <input
                        type="radio"
                        name="role-mode"
                        className="mt-1 accent-brand-600"
                        checked={roleMode === 'pick'}
                        onChange={() => setRoleMode('pick')}
                      />
                      <span>Choose roles</span>
                    </label>
                  </div>
                )}
                {roleMode === 'pick' && (
                  <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2">
                    {pickableRoles.length === 0 && <p className="p-1 text-xs text-slate-500">No roles other than Super Admin.</p>}
                    {pickableRoles.map((r) => (
                      <Checkbox
                        key={r.id}
                        checked={roleIds.includes(r.id)}
                        onChange={() => toggleRole(r.id)}
                        label={r.name}
                        description={r.isActive ? undefined : 'Inactive role'}
                      />
                    ))}
                  </div>
                )}
                <p className="text-xs text-slate-500">
                  Super Admin always sees every item. A user also needs one of the item's permissions to see it.
                </p>
              </div>
            )}
          </fieldset>
        </div>

        <fieldset className="min-w-0">
          <legend className="mb-1 text-sm font-medium text-slate-700">Visible to users with any of</legend>
          {permissions ? (
            <>
              <div className="mb-2 flex min-h-8 flex-wrap gap-1.5">
                {permIds.length === 0 ? (
                  <span className="text-xs text-amber-700">No permission selected: every signed-in user sees this item.</span>
                ) : (
                  permIds.map((id) => (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1 rounded bg-brand-50 py-0.5 pl-2 pr-1 font-mono text-xs text-brand-700"
                    >
                      {byId.get(id)?.key ?? id}
                      <button
                        type="button"
                        onClick={() => togglePermission(id)}
                        className="rounded p-0.5 hover:bg-brand-100"
                        aria-label={`Remove ${byId.get(id)?.key ?? id}`}
                      >
                        <X className="size-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>
              <SearchInput value={permSearch} onChange={setPermSearch} placeholder="Filter permissions" delay={0} />
              <div className="mt-2 max-h-72 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                {shownPermissions.length === 0 && <p className="p-2 text-sm text-slate-500">No permissions match.</p>}
                {shownPermissions.map((p) => (
                  <Checkbox
                    key={p.id}
                    checked={permIds.includes(p.id)}
                    disabled={!permIds.includes(p.id) && permIds.length >= MAX_PERMISSIONS}
                    onChange={() => togglePermission(p.id)}
                    label={<code className={`font-mono text-xs ${p.isActive ? '' : 'text-slate-400 line-through'}`}>{p.key}</code>}
                  />
                ))}
              </div>
              {errors.permissionIds && <p className="mt-1 text-xs text-red-600">{errors.permissionIds}</p>}
              <p className="mt-1 text-xs text-slate-500">
                {permIds.length}/{MAX_PERMISSIONS} selected. A hidden item hides its children too; a group heading (no route) is hidden when
                none of its children is visible.
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">
              You need permissions:list to change who sees this item.
              {editing && ` Current rule: ${editing.permissions.map((p) => p.key).join(', ') || 'everyone'}.`}
            </p>
          )}
        </fieldset>
      </form>
    </Modal>
  );
}
