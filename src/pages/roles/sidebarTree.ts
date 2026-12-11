import type { PermissionMatrix, RoleSidebarItem } from '@/api/roles.api';

/**
 * Roles → Sidebar: client-side preview of what a role's users would see while ticks are being
 * edited. Mirrors the API rule (backend menuAccess / roleSidebar.service): an item shows when it is
 * active, the role holds one of its permissions (or it has none), it is ticked (groups need no tick)
 * and its parent shows; a group shows only when one of its children shows.
 */

export type ItemStatus =
  | { kind: 'visible' }
  | { kind: 'not-ticked' }
  | { kind: 'needs-permission'; keys: string[] }
  | { kind: 'inactive' }
  | { kind: 'parent-hidden' }
  | { kind: 'empty-group' };

/** Every item that can be ticked (page items, i.e. not groups), depth first. */
export function tickableIds(items: RoleSidebarItem[]): string[] {
  const out: string[] = [];
  const walk = (list: RoleSidebarItem[]) => {
    for (const n of list) {
      if (!n.isGroup) out.push(n.id);
      walk(n.children);
    }
  };
  walk(items);
  return out;
}

/** The ticks as saved on the server. */
export function assignedIds(items: RoleSidebarItem[]): Set<string> {
  const out = new Set<string>();
  const walk = (list: RoleSidebarItem[]) => {
    for (const n of list) {
      if (!n.isGroup && n.assigned) out.add(n.id);
      walk(n.children);
    }
  };
  walk(items);
  return out;
}

/** "Match permissions": tick every page item the role is allowed to open. */
export function permittedIds(items: RoleSidebarItem[]): Set<string> {
  const out = new Set<string>();
  const walk = (list: RoleSidebarItem[]) => {
    for (const n of list) {
      if (!n.isGroup && n.roleHasPermission) out.add(n.id);
      walk(n.children);
    }
  };
  walk(items);
  return out;
}

/** Status of every item for the given ticks. */
export function previewStatuses(items: RoleSidebarItem[], ticked: ReadonlySet<string>): Map<string, ItemStatus> {
  const out = new Map<string, ItemStatus>();
  const visit = (n: RoleSidebarItem, parentVisible: boolean): boolean => {
    let own: ItemStatus | null = null;
    if (!n.isActive) own = { kind: 'inactive' };
    else if (!n.roleHasPermission) own = { kind: 'needs-permission', keys: n.permissions.map((p) => p.key) };
    else if (!n.isGroup && !ticked.has(n.id)) own = { kind: 'not-ticked' };
    else if (!parentVisible) own = { kind: 'parent-hidden' };

    const selfVisible = own === null;
    let childVisible = false;
    for (const c of n.children) childVisible = visit(c, selfVisible) || childVisible;

    if (own === null && n.isGroup && !childVisible) own = { kind: 'empty-group' };
    out.set(n.id, own ?? { kind: 'visible' });
    return own === null;
  };
  for (const n of items) visit(n, true);
  return out;
}

/** Tick state of a group from the page items below it. */
export function groupTick(
  group: RoleSidebarItem,
  ticked: ReadonlySet<string>,
): { checked: boolean; indeterminate: boolean; ids: string[] } {
  const ids = tickableIds(group.children);
  const on = ids.filter((id) => ticked.has(id)).length;
  return { checked: ids.length > 0 && on === ids.length, indeterminate: on > 0 && on < ids.length, ids };
}

export function sameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  if (a.size !== b.size) return false;
  for (const v of a) if (!b.has(v)) return false;
  return true;
}

// ---------------------------------------------------------------------------------------------
// Live editing together with the permission matrix (Roles → Permissions & sidebar).

/** Permission keys the role would hold with the draft grants (active permissions only). */
export function heldKeys(matrix: PermissionMatrix, grants: ReadonlyMap<string, unknown>): Set<string> {
  const keys = new Set<string>();
  for (const m of matrix.modules) {
    for (const cell of Object.values(m.cells)) {
      if (cell && cell.isActive && grants.has(cell.permissionId)) keys.add(cell.key);
    }
  }
  return keys;
}

/** The tree with `roleHasPermission` recomputed for the given permission keys. */
export function withHeldKeys(items: RoleSidebarItem[], keys: ReadonlySet<string>): RoleSidebarItem[] {
  return items.map((n) => ({
    ...n,
    roleHasPermission: n.permissions.length === 0 || n.permissions.some((p) => p.isActive && keys.has(p.key)),
    children: withHeldKeys(n.children, keys),
  }));
}

/**
 * Follow permission changes: a page item the admin has not switched by hand is switched on when
 * the role gains a permission that opens it, and off when it loses the last one.
 */
export function followPermissions(
  before: RoleSidebarItem[],
  after: RoleSidebarItem[],
  on: ReadonlySet<string>,
  touched: ReadonlySet<string>,
): Set<string> {
  const was = permittedIds(before);
  const now = permittedIds(after);
  const next = new Set(on);
  for (const id of tickableIds(after)) {
    if (touched.has(id)) continue;
    if (now.has(id) && !was.has(id)) next.add(id);
    if (!now.has(id) && was.has(id)) next.delete(id);
  }
  return next;
}

// ---------------------------------------------------------------------------------------------
// "By menu" view: each menu item's row offers the permissions of its module.

type Cell = NonNullable<PermissionMatrix['modules'][number]['cells'][string]>;

/**
 * The permission checkboxes for a menu item's row, by action code: the cells of the item's module,
 * or, for an item without a module, of the modules its visibility permissions belong to.
 */
export function menuCells(item: RoleSidebarItem, matrix: PermissionMatrix): Record<string, Cell> {
  const out: Record<string, Cell> = {};
  const add = (m: PermissionMatrix['modules'][number] | undefined) => {
    if (!m) return;
    for (const [action, cell] of Object.entries(m.cells)) if (cell && !out[action]) out[action] = cell;
  };
  if (item.module) add(matrix.modules.find((m) => m.id === item.module!.id));
  if (Object.keys(out).length === 0) {
    const keys = new Set(item.permissions.map((p) => p.key));
    for (const m of matrix.modules) if (Object.values(m.cells).some((c) => c && keys.has(c.key))) add(m);
  }
  return out;
}

/** Modules with permissions that no menu item's row offers (grant those in the "By module" view). */
export function modulesWithoutMenu(items: RoleSidebarItem[], matrix: PermissionMatrix): string[] {
  const covered = new Set<string>();
  const walk = (list: RoleSidebarItem[]) => {
    for (const n of list) {
      for (const c of Object.values(menuCells(n, matrix))) covered.add(c.permissionId);
      walk(n.children);
    }
  };
  walk(items);
  return matrix.modules.filter((m) => Object.values(m.cells).some((c) => c && !covered.has(c.permissionId))).map((m) => m.name);
}
