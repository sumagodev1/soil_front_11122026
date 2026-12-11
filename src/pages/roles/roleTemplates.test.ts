import { describe, expect, it } from 'vitest';
import type { PermissionMatrix, RoleSidebarItem } from '@/api/roles.api';
import { copyableGrants, defaultMenus, ROLE_TEMPLATES, templateGrants } from './roleTemplates';

const cell = (id: string, key: string) => ({ permissionId: id, key, isActive: true });
const matrix: PermissionMatrix = {
  actions: ['view', 'list', 'create', 'edit', 'delete'].map((c) => ({ id: c, code: c, name: c })),
  modules: [
    {
      id: 'mu',
      code: 'users',
      name: 'Users',
      isActive: true,
      depth: 0,
      parentId: null,
      cells: {
        view: cell('u-view', 'users:view'),
        list: cell('u-list', 'users:list'),
        create: cell('u-create', 'users:create'),
        edit: cell('u-edit', 'users:edit'),
        delete: cell('u-delete', 'users:delete'),
      },
    },
    { id: 'ma', code: 'audit', name: 'Audit', isActive: true, depth: 0, parentId: null, cells: { list: cell('a-list', 'audit:list') } },
  ],
};
const item = (id: string, moduleCode: string, key: string): RoleSidebarItem => ({
  id,
  parentId: null,
  title: id,
  icon: null,
  route: `/${id}`,
  sortOrder: 0,
  isActive: true,
  module: { id: moduleCode === 'users' ? 'mu' : 'ma', code: moduleCode, name: moduleCode },
  isGroup: false,
  assigned: false,
  permissions: [{ key, isActive: true }],
  roleHasPermission: false,
  visible: false,
  children: [],
});
const items = [item('users', 'users', 'users:list'), item('audit', 'audit', 'audit:list')];
const tpl = (id: string) => ROLE_TEMPLATES.find((t) => t.id === id)!;

describe('role templates', () => {
  it('Viewer grants view + list on every menu module; Editor adds create + edit; Manager everything', () => {
    expect([...templateGrants(tpl('viewer'), items, matrix, () => 'ALL').keys()].sort()).toEqual(['a-list', 'u-list', 'u-view']);
    expect([...templateGrants(tpl('editor'), items, matrix, () => 'ALL').keys()].sort()).toEqual([
      'a-list',
      'u-create',
      'u-edit',
      'u-list',
      'u-view',
    ]);
    expect(templateGrants(tpl('manager'), items, matrix, () => 'ALL').size).toBe(6);
    expect(templateGrants(tpl('blank'), items, matrix, () => 'ALL').size).toBe(0);
  });

  it('never grants more than the editor holds, nor a wider scope', () => {
    const max = (key: string) => (key === 'users:list' ? 'OWN' : key === 'users:view' ? 'ALL' : null);
    const g = templateGrants(tpl('manager'), items, matrix, max);
    expect([...g]).toEqual([
      ['u-view', 'ALL'],
      ['u-list', 'OWN'],
    ]);
  });

  it('the sidebar starts with the items the grants open', () => {
    const g = templateGrants(tpl('viewer'), [items[0]!], matrix, () => 'ALL');
    expect([...defaultMenus(items, matrix, g)]).toEqual(['users']);
  });

  it('copying keeps only grantable permissions and narrows the scope', () => {
    const source = new Map([
      ['u-list', 'ALL'],
      ['u-delete', 'ALL'],
    ] as const);
    const { grants, dropped } = copyableGrants(new Map(source), matrix, (k) => (k === 'users:list' ? 'OWN' : null));
    expect([...grants]).toEqual([['u-list', 'OWN']]);
    expect(dropped).toBe(1);
  });
});
