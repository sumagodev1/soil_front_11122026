/**
 * Permissions → "Sidebar by role": which page items each role shows, as roleId → menu ids.
 * Pure helpers so the grid's bookkeeping can be tested without React.
 */
export type SidebarGrid = Map<string, Set<string>>;

/** Switch the given items on or off for one role (a new grid; the old one is untouched). */
export function setCells(grid: SidebarGrid, roleId: string, menuIds: string[], on: boolean): SidebarGrid {
  const next = new Map(grid);
  const set = new Set(next.get(roleId) ?? []);
  for (const id of menuIds) {
    if (on) set.add(id);
    else set.delete(id);
  }
  next.set(roleId, set);
  return next;
}

export interface RoleChange {
  roleId: string;
  on: number;
  off: number;
}

/** Roles whose switches differ between the saved and the draft grid. */
export function changedRoles(saved: SidebarGrid, draft: SidebarGrid): RoleChange[] {
  const out: RoleChange[] = [];
  for (const [roleId, next] of draft) {
    const before = saved.get(roleId) ?? new Set<string>();
    let on = 0;
    let off = 0;
    for (const id of next) if (!before.has(id)) on++;
    for (const id of before) if (!next.has(id)) off++;
    if (on || off) out.push({ roleId, on, off });
  }
  return out;
}
