import type { PermissionMatrix, RoleSidebarItem } from '@/api/roles.api';
import type { PermissionScope } from '@/api/types';
import type { Grants } from '@/components/access/PermissionMatrix';
import { heldKeys, menuCells, permittedIds, withHeldKeys } from './sidebarTree';

/**
 * Starting points for the New role wizard. A template grants actions on every menu item's
 * module, so a new role is useful in one click and then fine-tuned menu by menu.
 */
export interface RoleTemplate {
  id: 'blank' | 'viewer' | 'editor' | 'manager';
  label: string;
  description: string;
  /** Action codes granted on each menu's module; null = every action. */
  actions: readonly string[] | null;
}

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  { id: 'blank', label: 'Blank', description: 'No access. Tick exactly what the role needs.', actions: [] },
  { id: 'viewer', label: 'Viewer', description: 'Opens and reads every menu. Changes nothing.', actions: ['view', 'list'] },
  { id: 'editor', label: 'Editor', description: 'Reads, adds and edits. Cannot delete.', actions: ['view', 'list', 'create', 'edit'] },
  { id: 'manager', label: 'Manager', description: 'Every action on every menu, delete and export included.', actions: null },
];

type MaxGrantable = (key: string) => PermissionScope | null;

/** The grants a template gives, limited to what the editor may grant (never wider than their own scope). */
export function templateGrants(
  template: RoleTemplate,
  items: RoleSidebarItem[],
  matrix: PermissionMatrix,
  maxGrantable: MaxGrantable,
): Grants {
  const out: Grants = new Map();
  const allowed = template.actions ? new Set(template.actions) : null;
  const walk = (list: RoleSidebarItem[]) => {
    for (const item of list) {
      for (const [action, cell] of Object.entries(menuCells(item, matrix))) {
        if (allowed && !allowed.has(action)) continue;
        if (!cell.isActive) continue;
        const max = maxGrantable(cell.key);
        if (max) out.set(cell.permissionId, max);
      }
      walk(item.children);
    }
  };
  walk(items);
  return out;
}

/** The sidebar a role with these grants starts with: every page item it may open. */
export function defaultMenus(items: RoleSidebarItem[], matrix: PermissionMatrix, grants: Grants): Set<string> {
  return permittedIds(withHeldKeys(items, heldKeys(matrix, grants)));
}

/** Copying a role: its grants, kept only where the editor may grant them (scope narrowed if needed). */
export function copyableGrants(source: Grants, matrix: PermissionMatrix, maxGrantable: MaxGrantable): { grants: Grants; dropped: number } {
  const keyOf = new Map<string, string>();
  for (const m of matrix.modules) for (const c of Object.values(m.cells)) if (c) keyOf.set(c.permissionId, c.key);
  const grants: Grants = new Map();
  let dropped = 0;
  for (const [id, scope] of source) {
    const key = keyOf.get(id);
    const max = key ? maxGrantable(key) : null;
    if (!max) dropped++;
    else grants.set(id, max === 'OWN' ? 'OWN' : scope);
  }
  return { grants, dropped };
}
