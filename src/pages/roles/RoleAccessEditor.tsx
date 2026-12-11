import { useCallback, useEffect, useMemo, useState } from 'react';
import { useBeforeUnload, useBlocker, useSearchParams } from 'react-router';
import { Grid3x3, LayoutList, RotateCcw, Save } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { rolesApi, type PermissionMatrix as Matrix, type Role, type RoleGrant, type RoleSidebar } from '@/api/roles.api';
import { useAppDispatch } from '@/app/hooks';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Spinner } from '@/components/common/Spinner';
import { PermissionMatrix, grantsFromMatrix, sameGrants, type Grants } from '@/components/access/PermissionMatrix';
import { PermissionSummary } from '@/components/access/PermissionSummary';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { reloadAccess } from '@/features/auth/authThunks';
import { cn } from '@/lib/cn';
import { MenuPermissionTable } from './MenuPermissionTable';
import { SidebarMenuList } from './SidebarMenuList';
import { assignedIds, followPermissions, heldKeys, modulesWithoutMenu, sameSet, tickableIds, withHeldKeys } from './sidebarTree';
import { useRoleRules } from './useRoleRules';

type View = 'menu' | 'module';

/**
 * A role's permissions and sidebar menus, edited together with one Save. Used on the role page
 * (Roles → role → Permissions & sidebar) and on Permissions → "By role & menu".
 * "By menu" lists every sidebar item with its permissions and sidebar switch; "By module" shows
 * the full permission matrix followed by the sidebar switches.
 */
export function RoleAccessEditor({
  role,
  focusMenus = false,
  showSidebar = true,
  onSaved,
  onDirtyChange,
}: {
  role: Role;
  /** Scroll to the menu list once loaded (links from the Menus page). */
  focusMenus?: boolean;
  /** Edit the sidebar here too. Off where the sidebar has its own tab (Permissions → Sidebar by role). */
  showSidebar?: boolean;
  onSaved?: () => void;
  /** Told whenever there are / are no longer unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { can, isSuperAdmin, scopeOf } = useCan();
  const rules = useRoleRules();
  return (
    <RoleAccessForm
      role={role}
      editable={rules(role, 'permissions').allowed}
      notEditableReason={rules(role, 'permissions').reason}
      maxGrantable={(key) => (isSuperAdmin ? 'ALL' : scopeOf(key))}
      canUseMatrix={can('permissions:list')}
      sidebarEditable={showSidebar && rules(role, 'sidebar').allowed}
      showSidebar={showSidebar}
      focusMenus={focusMenus}
      onSaved={onSaved ?? (() => {})}
      onDirtyChange={onDirtyChange}
    />
  );
}

function RoleAccessForm({
  role,
  editable,
  notEditableReason,
  sidebarEditable,
  maxGrantable,
  canUseMatrix,
  focusMenus,
  showSidebar,
  onSaved,
  onDirtyChange,
}: {
  role: Role;
  /** May change the permissions. */
  editable: boolean;
  notEditableReason?: string;
  /** May change which menu items the role shows. */
  sidebarEditable: boolean;
  maxGrantable: (key: string) => 'ALL' | 'OWN' | null;
  canUseMatrix: boolean;
  /** Opened from a "sidebar" link: scroll to the menu list once loaded. */
  focusMenus: boolean;
  showSidebar: boolean;
  onSaved: () => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const dispatch = useAppDispatch();
  // ?view=module keeps the chosen arrangement across reloads and links.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedView = searchParams.get('view');
  const setView = (v: View) =>
    setSearchParams(
      (p) => {
        const next = new URLSearchParams(p);
        if (v === 'menu') next.delete('view');
        else next.set('view', v);
        return next;
      },
      { replace: true },
    );
  const [matrix, setMatrix] = useState<Matrix | null>(null);
  const [grants, setGrants] = useState<RoleGrant[] | null>(null); // fallback without permissions:list
  const [saved, setSaved] = useState<Grants>(new Map());
  const [draft, setDraft] = useState<Grants>(new Map());
  const [sidebar, setSidebar] = useState<RoleSidebar | null>(null);
  const [savedMenus, setSavedMenus] = useState<Set<string>>(new Set());
  const [draftMenus, setDraftMenus] = useState<Set<string>>(new Set());
  /** Menu items switched by hand: these no longer follow permission changes automatically. */
  const [touched, setTouched] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [m, perms, s] = await Promise.all([
        canUseMatrix ? rolesApi.matrix(role.id) : Promise.resolve(null),
        canUseMatrix ? Promise.resolve(null) : rolesApi.permissions(role.id),
        rolesApi.menus(role.id),
      ]);
      if (m) {
        const g = grantsFromMatrix(m);
        setMatrix(m);
        setSaved(g);
        setDraft(g);
      }
      if (perms) setGrants(perms);
      const on = assignedIds(s.items);
      setSidebar(s);
      setSavedMenus(on);
      setDraftMenus(on);
      setTouched(new Set());
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [role.id, canUseMatrix]);

  useEffect(() => {
    void load();
  }, [load]);

  // Coming from Menus → "Shown for roles" (?tab=sidebar): bring the menu list into view.
  useEffect(() => {
    if (focusMenus && sidebar) document.getElementById('sidebar-menus')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusMenus, sidebar]);

  /** The menu tree as it would be with the draft permissions. */
  const liveItems = useCallback(
    (g: Grants) => (!sidebar ? [] : !matrix || sidebar.isSuperAdmin ? sidebar.items : withHeldKeys(sidebar.items, heldKeys(matrix, g))),
    [sidebar, matrix],
  );
  const items = useMemo(() => liveItems(draft), [liveItems, draft]);

  /** Permission change: menu items not switched by hand follow it. */
  function changeGrants(next: Grants) {
    if (sidebar && !sidebar.isSuperAdmin && sidebarEditable) {
      setDraftMenus((on) => followPermissions(liveItems(draft), liveItems(next), on, touched));
    }
    setDraft(next);
  }
  function toggleMenus(ids: string[], on: boolean) {
    setTouched((t) => new Set([...t, ...ids]));
    setDraftMenus((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }
  function replaceMenus(next: Set<string>) {
    setTouched(new Set(tickableIds(items)));
    setDraftMenus(next);
  }

  const grantsDirty = useMemo(() => !sameGrants(saved, draft), [saved, draft]);
  const menusDirty = useMemo(() => !sameSet(savedMenus, draftMenus), [savedMenus, draftMenus]);
  const dirty = grantsDirty || menusDirty;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const changes = useMemo(() => {
    let added = 0,
      removed = 0,
      scoped = 0,
      menusOn = 0,
      menusOff = 0;
    for (const [k, v] of draft) {
      if (!saved.has(k)) added++;
      else if (saved.get(k) !== v) scoped++;
    }
    for (const k of saved.keys()) if (!draft.has(k)) removed++;
    for (const id of draftMenus) if (!savedMenus.has(id)) menusOn++;
    for (const id of savedMenus) if (!draftMenus.has(id)) menusOff++;
    return { added, removed, scoped, menusOn, menusOff };
  }, [saved, draft, savedMenus, draftMenus]);

  // Protect unsaved changes: in-app navigation asks first, closing the tab shows the browser prompt.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname);
  useBeforeUnload(
    useCallback(
      (e: BeforeUnloadEvent) => {
        if (dirty) e.preventDefault();
      },
      [dirty],
    ),
  );

  function discard() {
    setDraft(saved);
    setDraftMenus(savedMenus);
    setTouched(new Set());
  }

  async function save() {
    setSaving(true);
    try {
      if (grantsDirty) {
        await rolesApi.setPermissions(
          role.id,
          [...draft].map(([permissionId, scope]) => ({ permissionId, scope })),
        );
        setSaved(draft);
      }
      if (menusDirty) {
        await rolesApi.setMenus(role.id, [...draftMenus]);
        setSavedMenus(draftMenus);
      }
      const what = grantsDirty && menusDirty ? 'Permissions and sidebar' : grantsDirty ? 'Permissions' : 'Sidebar';
      toast.success(`${what} of ${role.name} saved. Users with this role get the change on their next request.`);
      // The signed-in user may hold this role: refresh their own access and sidebar.
      void dispatch(reloadAccess());
      onSaved();
      void load();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;
  if ((canUseMatrix && !matrix) || (!canUseMatrix && !grants) || !sidebar) return <Spinner />;

  const isSuperAdminRole = role.code === 'SUPER_ADMIN';
  const view: View = requestedView === 'module' || !matrix ? 'module' : 'menu';
  const uncovered = matrix ? modulesWithoutMenu(sidebar.items, matrix) : [];
  const anyEditable = (editable && canUseMatrix) || sidebarEditable;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" aria-label="Arrange permissions" className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
          {(
            [
              ['menu', 'By menu', LayoutList],
              ['module', 'By module', Grid3x3],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              disabled={v === 'menu' && !matrix}
              title={v === 'menu' && !matrix ? 'Needs permissions:list' : undefined}
              onClick={() => setView(v)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-50',
                view === v ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              <Icon className="size-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500">
          {view === 'menu'
            ? 'Each sidebar item with its permissions and its sidebar switch.'
            : 'Every module and action, then the sidebar switches.'}
        </p>
      </div>

      {isSuperAdminRole ? (
        <Alert tone="info">Super Admin implicitly holds every permission and sees every menu item, including ones added later.</Alert>
      ) : (
        !editable && notEditableReason && <Alert tone="info">Read-only: {notEditableReason}.</Alert>
      )}

      {view === 'menu' && matrix ? (
        <div id="sidebar-menus" className="scroll-mt-4">
          <SectionTitle
            title="Menus and their permissions"
            text={
              showSidebar
                ? "Tick a permission to grant it to this role. Switch a row on to show that item in the role's sidebar: ticking the key permission switches it on for you, unless you have switched it yourself."
                : 'Tick a permission to grant it to this role. Which roles show each item in the sidebar is set in the “Sidebar by role” tab; the last column shows the result.'
            }
          />
          <MenuPermissionTable
            items={items}
            matrix={matrix}
            grants={draft}
            onGrantsChange={changeGrants}
            menusOn={draftMenus}
            onToggleMenus={toggleMenus}
            permissionsReadOnly={!editable}
            sidebarReadOnly={!sidebarEditable}
            showSidebarSwitch={showSidebar}
            isSuperAdmin={sidebar.isSuperAdmin}
            maxGrantable={maxGrantable}
          />
          {uncovered.length > 0 && (
            <p className="mt-3 text-xs text-slate-500">
              {uncovered.join(', ')} {uncovered.length === 1 ? 'has' : 'have'} permissions without a menu item.{' '}
              <button type="button" onClick={() => setView('module')} className="font-medium text-brand-700 hover:underline">
                Grant them in “By module”
              </button>
              .
            </p>
          )}
        </div>
      ) : (
        <>
          <div>
            <SectionTitle step={1} title="Permissions" text="What users with this role can do." />
            {matrix ? (
              <PermissionMatrix matrix={matrix} value={draft} onChange={changeGrants} readOnly={!editable} maxGrantable={maxGrantable} />
            ) : (
              <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
                <p className="mb-3 text-xs text-slate-500">Read-only: editing in the matrix needs permissions:list.</p>
                <PermissionSummary
                  permissions={grants!.map((g) => ({
                    key: g.key,
                    scope: g.scope,
                  }))}
                  isSuperAdmin={isSuperAdminRole}
                  emptyText="This role has no permissions yet."
                />
              </div>
            )}
          </div>

          {showSidebar && (
            <div id="sidebar-menus" className="scroll-mt-4">
              <SectionTitle
                step={2}
                title="Sidebar menus"
                text={
                  sidebar.isSuperAdmin
                    ? 'What users with this role see in the sidebar.'
                    : 'Switch on the menu items users with this role see. Ticking a permission above switches on the items it opens, unless you have switched them yourself. A user with several roles sees every item any of their roles shows.'
                }
              />
              <SidebarMenuList
                items={items}
                value={draftMenus}
                onToggle={toggleMenus}
                onReplace={replaceMenus}
                readOnly={!sidebarEditable}
                isSuperAdmin={sidebar.isSuperAdmin}
              />
            </div>
          )}
        </>
      )}

      {anyEditable && (
        <div
          className={`sticky bottom-0 z-30 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white/95 p-3 ring-1 backdrop-blur transition ${dirty ? 'ring-brand-200 shadow-lg' : 'ring-slate-200'}`}
        >
          <p className="text-sm text-slate-600">
            {dirty ? (
              <>
                Unsaved:{' '}
                {grantsDirty && (
                  <>
                    permissions <strong>+{changes.added}</strong> / <strong>−{changes.removed}</strong>
                    {changes.scoped > 0 && <> / {changes.scoped} scope</>}
                  </>
                )}
                {grantsDirty && menusDirty && ' · '}
                {menusDirty && (
                  <>
                    menus <strong>{changes.menusOn} on</strong> / <strong>{changes.menusOff} off</strong>
                  </>
                )}
              </>
            ) : (
              'No unsaved changes'
            )}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={!dirty || saving} onClick={discard}>
              <RotateCcw className="size-4" /> Discard
            </Button>
            <Button disabled={!dirty} loading={saving} onClick={save}>
              <Save className="size-4" /> Save changes
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Discard unsaved changes?"
        confirmLabel="Leave without saving"
        message="You changed this role's permissions or sidebar but did not save them."
        onConfirm={async () => blocker.proceed?.()}
      />
    </section>
  );
}

function SectionTitle({ step, title, text }: { step?: number; title: string; text: string }) {
  return (
    <div className="mb-3 flex items-start gap-3">
      {step !== undefined && (
        <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-600 text-xs font-bold text-white">
          {step}
        </span>
      )}
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="max-w-3xl text-sm text-slate-500">{text}</p>
      </div>
    </div>
  );
}
