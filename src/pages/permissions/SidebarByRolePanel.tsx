import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useBeforeUnload, useBlocker } from 'react-router';
import { KeyRound, Lock, RotateCcw, Save } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { rolesApi, type Role, type RoleSidebarItem } from '@/api/roles.api';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Spinner } from '@/components/common/Spinner';
import { Switch } from '@/components/common/Switch';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { toast } from '@/components/feedback/toast';
import { SUPER_ADMIN_ROLE } from '@/features/access/useActor';
import { reloadAccess } from '@/features/auth/authThunks';
import { cn } from '@/lib/cn';
import { useRoleRules } from '@/pages/roles/useRoleRules';
import { assignedIds, groupTick, permittedIds, tickableIds } from '@/pages/roles/sidebarTree';
import { changedRoles, setCells, type SidebarGrid } from './sidebarGrid';

interface Loaded {
  roles: Role[];
  /** The menu tree (the same for every role). */
  items: RoleSidebarItem[];
  /** roleId → page items the role holds a permission for. */
  permitted: Map<string, Set<string>>;
}

const isSuper = (r: Role) => r.code === SUPER_ADMIN_ROLE;

/**
 * Permissions → "Sidebar by role": every menu item (rows) × every role (columns), each cell an
 * on/off switch for "this role shows this item in its sidebar". Super Admin always sees everything.
 * A switched-on item still needs one of its permissions to appear: a key marks the cells where the
 * role lacks it. All changes are saved together.
 */
export function SidebarByRolePanel() {
  const dispatch = useAppDispatch();
  const rules = useRoleRules();
  const [data, setData] = useState<Loaded | null>(null);
  const [saved, setSaved] = useState<SidebarGrid>(new Map());
  const [draft, setDraft] = useState<SidebarGrid>(new Map());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const all = await rolesApi.all();
      const roles = [...all.filter(isSuper), ...all.filter((r) => !isSuper(r))];
      const sidebars = await Promise.all(roles.map((r) => rolesApi.menus(r.id)));
      const grid: SidebarGrid = new Map();
      const permitted = new Map<string, Set<string>>();
      roles.forEach((r, i) => {
        grid.set(r.id, assignedIds(sidebars[i]!.items));
        permitted.set(r.id, permittedIds(sidebars[i]!.items));
      });
      setData({ roles, items: sidebars[0]?.items ?? [], permitted });
      setSaved(grid);
      setDraft(grid);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rows = useMemo(() => {
    const out: { item: RoleSidebarItem; depth: number; last: boolean }[] = [];
    const walk = (list: RoleSidebarItem[], depth: number) =>
      list.forEach((item, i) => {
        out.push({ item, depth, last: i === list.length - 1 });
        walk(item.children, depth + 1);
      });
    walk(data?.items ?? [], 0);
    const q = filter.trim().toLowerCase();
    return q ? out.filter(({ item }) => item.title.toLowerCase().includes(q) || (item.route ?? '').toLowerCase().includes(q)) : out;
  }, [data, filter]);

  const changes = useMemo(() => changedRoles(saved, draft), [saved, draft]);
  const dirty = changes.length > 0;
  const allPages = useMemo(() => tickableIds(data?.items ?? []), [data]);

  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useBeforeUnload(
    useCallback(
      (e: BeforeUnloadEvent) => {
        if (dirty) e.preventDefault();
      },
      [dirty],
    ),
  );

  async function save() {
    if (!data) return;
    setSaving(true);
    const done: string[] = [];
    try {
      for (const c of changes) {
        await rolesApi.setMenus(c.roleId, [...(draft.get(c.roleId) ?? [])]);
        done.push(c.roleId);
      }
      toast.success(`Sidebar saved for ${changes.length} role(s). Their users see the change on their next request.`);
      void dispatch(reloadAccess());
      void load();
    } catch (err) {
      const names = done.map((id) => data.roles.find((r) => r.id === id)?.name).filter(Boolean);
      toast.error(`${errorMessage(err)}${names.length ? ` (saved before the error: ${names.join(', ')})` : ''}`);
      void load();
    } finally {
      setSaving(false);
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Spinner />;
  if (data.items.length === 0) return <Alert tone="info">No menu items yet. Create them in Permissions → Menus.</Alert>;

  const nameOf = (id: string) => data.roles.find((r) => r.id === id)?.name ?? id;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <SearchInput className="w-full sm:w-64" value={filter} onChange={setFilter} placeholder="Filter menu items" delay={0} />
          <ResetFiltersButton active={!!filter} onClick={() => setFilter('')} className="self-auto" />
        </div>
        <p className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
          <span>On = the role shows the item in its sidebar.</span>
          <span className="inline-flex items-center gap-1">
            <KeyRound className="size-3.5 text-amber-600" aria-hidden /> = on, but the role lacks its permission, so it stays hidden
          </span>
        </p>
      </div>

      <div className="overflow-x-auto rounded-xl bg-white ring-1 ring-slate-200">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-64 bg-slate-50 px-4 py-3 text-left text-xs font-semibold text-slate-500 uppercase"
              >
                Menu item
              </th>
              {data.roles.map((r) => {
                const sa = isSuper(r);
                const rule = rules(r, 'sidebar');
                const on = draft.get(r.id) ?? new Set<string>();
                const all = allPages.length > 0 && allPages.every((id) => on.has(id));
                return (
                  <th key={r.id} scope="col" className="w-36 min-w-36 px-3 py-3 text-center align-top">
                    <Link to={`/roles/${r.id}`} className="block text-sm font-semibold text-slate-800 hover:text-brand-700" title={r.code}>
                      {r.name}
                    </Link>
                    <div className="mt-1 flex flex-wrap justify-center gap-1">
                      {sa ? (
                        <Badge tone="brand">sees all</Badge>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {on.size}/{allPages.length} on
                        </span>
                      )}
                      {!r.isActive && <Badge tone="amber">inactive</Badge>}
                    </div>
                    {!sa && (
                      <div className="mt-2 flex justify-center" title={rule.allowed ? undefined : rule.reason}>
                        <Switch
                          checked={all}
                          disabled={!rule.allowed}
                          label={`Every menu item for ${r.name}`}
                          onChange={(next) => setDraft((g) => setCells(g, r.id, allPages, next))}
                        />
                      </div>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map(({ item, depth, last }) => (
              <tr key={item.id} className={cn('group/row', item.isGroup ? 'bg-slate-50' : 'bg-white hover:bg-slate-50')}>
                <th
                  scope="row"
                  className={cn(
                    'sticky left-0 z-10 px-4 py-2.5 text-left font-medium',
                    item.isGroup ? 'bg-slate-50' : 'bg-white group-hover/row:bg-slate-50',
                  )}
                >
                  {/* Tree guide: a line from the parent's icon down to this item. */}
                  {depth > 0 && (
                    <>
                      <span
                        aria-hidden
                        className={cn('absolute top-0 w-px bg-slate-300', last ? 'h-1/2' : 'bottom-0')}
                        style={{ left: 16 + 14 + (depth - 1) * 26 }}
                      />
                      <span aria-hidden className="absolute top-1/2 h-px w-3 bg-slate-300" style={{ left: 16 + 14 + (depth - 1) * 26 }} />
                    </>
                  )}
                  <div className="flex items-center gap-2.5" style={{ paddingLeft: depth * 26 }}>
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                      <MenuIcon name={item.icon} />
                    </span>
                    <span className="min-w-0">
                      <span
                        className={cn(
                          'block whitespace-nowrap',
                          item.isGroup ? 'font-semibold text-slate-900' : 'text-slate-800',
                          !item.isActive && 'text-slate-400',
                        )}
                      >
                        {item.title}
                        {item.isGroup && <span className="ml-1.5 text-xs font-normal text-slate-400">group</span>}
                        {!item.isActive && <span className="ml-1.5 text-xs font-normal text-slate-400">(inactive)</span>}
                      </span>
                      <span className="block text-xs font-normal whitespace-nowrap text-slate-500">
                        {item.route ? <span className="font-mono">{item.route}</span> : 'Turns its items on or off'}
                        {item.permissions.length > 0 && (
                          <>
                            {' '}
                            · needs <span className="font-mono">{item.permissions.map((p) => p.key).join(' or ')}</span>
                          </>
                        )}
                      </span>
                    </span>
                  </div>
                </th>
                {data.roles.map((r) => {
                  if (isSuper(r)) {
                    return (
                      <td key={r.id} className="w-36 px-3 py-2.5" title="Super Admin sees every menu item">
                        <Centered extra={<Lock className="size-3 text-slate-400" aria-hidden />}>
                          <Switch checked disabled label={`${item.title} for ${r.name}`} onChange={() => {}} />
                        </Centered>
                      </td>
                    );
                  }
                  const rule = rules(r, 'sidebar');
                  const on = draft.get(r.id) ?? new Set<string>();
                  const group = item.isGroup ? groupTick(item, on) : null;
                  const checked = group ? group.checked : on.has(item.id);
                  const lacks = !item.isGroup && checked && !data.permitted.get(r.id)?.has(item.id);
                  const changed = !item.isGroup && on.has(item.id) !== (saved.get(r.id)?.has(item.id) ?? false);
                  return (
                    <td
                      key={r.id}
                      className={cn('w-36 px-3 py-2.5', changed && 'bg-brand-50')}
                      title={
                        !rule.allowed
                          ? rule.reason
                          : lacks
                            ? `${r.name} lacks ${item.permissions.map((p) => p.key).join(' or ')}: stays hidden`
                            : undefined
                      }
                    >
                      <Centered
                        extra={
                          lacks ? (
                            <KeyRound className="size-3.5 text-amber-600" aria-label="Lacks permission: stays hidden" />
                          ) : group ? (
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {group.ids.filter((id) => on.has(id)).length}/{group.ids.length}
                            </span>
                          ) : null
                        }
                      >
                        <Switch
                          checked={checked}
                          disabled={!rule.allowed || (group !== null && group.ids.length === 0)}
                          label={`${item.isGroup ? `Every item in ${item.title}` : item.title} for ${r.name}`}
                          onChange={(next) => setDraft((g) => setCells(g, r.id, group ? group.ids : [item.id], next))}
                        />
                      </Centered>
                    </td>
                  );
                })}
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={data.roles.length + 1} className="px-4 py-8 text-center text-sm text-slate-500">
                  No menu item matches “{filter}”.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div
        className={`sticky bottom-0 z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/95 p-3 ring-1 backdrop-blur transition ${dirty ? 'shadow-lg ring-brand-200' : 'ring-slate-200'}`}
      >
        <p className="text-sm text-slate-600">
          {dirty ? `Unsaved: ${changes.map((c) => `${nameOf(c.roleId)} (${c.on} on, ${c.off} off)`).join(' · ')}` : 'No unsaved changes'}
        </p>
        <div className="flex gap-2">
          <Button variant="secondary" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
            <RotateCcw className="size-4" /> Discard
          </Button>
          <Button disabled={!dirty} loading={saving} onClick={save}>
            <Save className="size-4" /> Save sidebar
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Discard unsaved changes?"
        confirmLabel="Leave without saving"
        message="You changed which menu items some roles show but did not save it."
        onConfirm={async () => blocker.proceed?.()}
      />
    </section>
  );
}

/**
 * Keeps the switch exactly in the middle of its cell; a lock, count or key icon hangs to its right
 * without pushing it, so every switch in a column lines up.
 */
function Centered({ children, extra }: { children: ReactNode; extra?: ReactNode }) {
  return (
    <div className="flex justify-center">
      <div className="relative">
        {children}
        {extra && <span className="absolute top-1/2 left-full ml-1.5 flex -translate-y-1/2 items-center">{extra}</span>}
      </div>
    </div>
  );
}
