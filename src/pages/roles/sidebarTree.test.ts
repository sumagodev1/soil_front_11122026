import { describe, expect, it } from 'vitest';
import type { PermissionMatrix, RoleSidebarItem } from '@/api/roles.api';
import {
  assignedIds,
  followPermissions,
  groupTick,
  heldKeys,
  menuCells,
  modulesWithoutMenu,
  permittedIds,
  previewStatuses,
  sameSet,
  tickableIds,
  withHeldKeys,
} from './sidebarTree';

const item = (id: string, over: Partial<RoleSidebarItem> = {}, children: RoleSidebarItem[] = []): RoleSidebarItem => ({
  id,
  parentId: null,
  title: id,
  icon: null,
  route: `/${id}`,
  sortOrder: 0,
  isActive: true,
  module: null,
  isGroup: false,
  assigned: false,
  permissions: [],
  roleHasPermission: true,
  visible: false,
  children,
  ...over,
});
const group = (id: string, children: RoleSidebarItem[], over: Partial<RoleSidebarItem> = {}) =>
  item(id, { route: null, isGroup: true, ...over }, children);

// Dashboard (open to all) · Access group { Users (held), Roles (not held), Audit (inactive) }
const tree = [
  item('dashboard', { assigned: true }),
  group('access', [
    item('users', { assigned: true, permissions: [{ key: 'users:list', isActive: true }] }),
    item('roles', { roleHasPermission: false, permissions: [{ key: 'roles:list', isActive: true }] }),
    item('audit', { assigned: true, isActive: false }),
  ]),
];

describe('sidebarTree', () => {
  it('lists tickable page items and the saved ticks, skipping groups', () => {
    expect(tickableIds(tree)).toEqual(['dashboard', 'users', 'roles', 'audit']);
    expect([...assignedIds(tree)]).toEqual(['dashboard', 'users', 'audit']);
  });

  it('"Match permissions" ticks every page the role may open', () => {
    expect([...permittedIds(tree)].sort()).toEqual(['audit', 'dashboard', 'users']);
  });

  it('previews each status from the current ticks', () => {
    const s = previewStatuses(tree, new Set(['dashboard', 'users', 'roles']));
    expect(s.get('dashboard')).toEqual({ kind: 'visible' });
    expect(s.get('access')).toEqual({ kind: 'visible' });
    expect(s.get('users')).toEqual({ kind: 'visible' });
    expect(s.get('roles')).toEqual({ kind: 'needs-permission', keys: ['roles:list'] });
    expect(s.get('audit')).toEqual({ kind: 'inactive' });
  });

  it('an unticked page is hidden and a group with nothing visible is hidden', () => {
    const s = previewStatuses(tree, new Set(['dashboard']));
    expect(s.get('users')).toEqual({ kind: 'not-ticked' });
    expect(s.get('access')).toEqual({ kind: 'empty-group' });
  });

  it('a hidden parent hides its children', () => {
    const nested = [item('reports', { assigned: true }, [item('monthly', { assigned: true })])];
    const s = previewStatuses(nested, new Set(['monthly']));
    expect(s.get('reports')).toEqual({ kind: 'not-ticked' });
    expect(s.get('monthly')).toEqual({ kind: 'parent-hidden' });
  });

  it('a group tick is checked, indeterminate or clear from its pages', () => {
    const access = tree[1]!;
    expect(groupTick(access, new Set(['users', 'roles', 'audit']))).toMatchObject({ checked: true, indeterminate: false });
    expect(groupTick(access, new Set(['users']))).toMatchObject({ checked: false, indeterminate: true });
    expect(groupTick(access, new Set())).toMatchObject({ checked: false, indeterminate: false, ids: ['users', 'roles', 'audit'] });
  });

  it('compares sets', () => {
    expect(sameSet(new Set(['a', 'b']), new Set(['b', 'a']))).toBe(true);
    expect(sameSet(new Set(['a']), new Set(['a', 'b']))).toBe(false);
  });

  describe('following the permission matrix', () => {
    const matrix: PermissionMatrix = {
      actions: [],
      modules: [
        {
          id: 'm',
          code: 'users',
          name: 'Users',
          isActive: true,
          depth: 0,
          parentId: null,
          cells: {
            list: { permissionId: 'p-users', key: 'users:list', isActive: true },
            view: { permissionId: 'p-off', key: 'users:view', isActive: false },
            edit: null,
          },
        },
        {
          id: 'r',
          code: 'roles',
          name: 'Roles',
          isActive: true,
          depth: 0,
          parentId: null,
          cells: { list: { permissionId: 'p-roles', key: 'roles:list', isActive: true } },
        },
      ],
    };

    it('reads the held keys from draft grants (inactive permissions grant nothing)', () => {
      expect([
        ...heldKeys(
          matrix,
          new Map([
            ['p-users', 'ALL'],
            ['p-off', 'ALL'],
          ]),
        ),
      ]).toEqual(['users:list']);
    });

    it('recomputes "has permission" for the draft', () => {
      const live = withHeldKeys(tree, new Set(['roles:list']));
      const access = live[1]!;
      expect(access.children.find((c) => c.id === 'roles')!.roleHasPermission).toBe(true);
      expect(access.children.find((c) => c.id === 'users')!.roleHasPermission).toBe(false);
      expect(live[0]!.roleHasPermission).toBe(true); // no permission needed
    });

    it('switches untouched items on when a permission is granted and off when it is removed', () => {
      const before = withHeldKeys(tree, new Set(['users:list']));
      const after = withHeldKeys(tree, new Set(['roles:list']));
      const on = followPermissions(before, after, new Set(['dashboard', 'users']), new Set());
      expect([...on].sort()).toEqual(['dashboard', 'roles']);
    });

    it('offers a menu item the permissions of its module, or of its visibility permission', () => {
      const byModule = item('users', { module: { id: 'm', code: 'users', name: 'Users' } });
      expect(Object.keys(menuCells(byModule, matrix)).sort()).toEqual(['list', 'view']);
      const byKey = item('roles', { permissions: [{ key: 'roles:list', isActive: true }] });
      expect(menuCells(byKey, matrix).list?.permissionId).toBe('p-roles');
      expect(menuCells(item('dashboard'), matrix)).toEqual({});
    });

    it('lists modules whose permissions no menu item offers', () => {
      const menus = [item('users', { module: { id: 'm', code: 'users', name: 'Users' } })];
      expect(modulesWithoutMenu(menus, matrix)).toEqual(['Roles']);
    });

    it('leaves items switched by hand alone', () => {
      const before = withHeldKeys(tree, new Set(['users:list']));
      const after = withHeldKeys(tree, new Set(['roles:list']));
      const on = followPermissions(before, after, new Set(['users']), new Set(['users', 'roles']));
      expect([...on]).toEqual(['users']);
    });
  });
});
