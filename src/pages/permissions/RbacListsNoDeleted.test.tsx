import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ReactElement } from 'react';
import { render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { makeStore } from '@/test/render';

/**
 * The RBAC lists (users, roles, modules, menus, actions) no longer have a "Deleted" view:
 * no Live/Deleted switch or tab, and an old ?show=deleted / ?deleted=true address shows the live list.
 */

const user = {
  id: 'u-1',
  email: 'ravi@example.test',
  username: 'ravi',
  firstName: 'Ravi',
  lastName: 'Kumar',
  isActive: true,
  isLocked: false,
  lockedUntil: null,
  lastLoginAt: null,
  createdById: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  roles: [],
};
const role = {
  id: 'r-1',
  name: 'Agronomist',
  code: 'AGRONOMIST',
  description: null,
  isActive: true,
  isSystem: false,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  deletedAt: null,
  userCount: 0,
  permissionCount: 2,
};
const moduleNode = {
  id: 'm-1',
  parentId: null,
  code: 'crops',
  name: 'Crops',
  description: null,
  sortOrder: 10,
  isActive: true,
  isSystem: false,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  parent: null,
  permissions: [],
  childCount: 0,
  children: [],
};
const menuNode = {
  id: 'mn-1',
  parentId: null,
  title: 'Crop library',
  icon: null,
  route: '/crops',
  sortOrder: 0,
  isActive: true,
  createdAt: '',
  updatedAt: '',
  module: null,
  permissions: [],
  roles: [{ id: 'r-1', code: 'AGRONOMIST', name: 'Agronomist', isActive: true }],
  children: [],
};
const action = {
  id: 'a-1',
  code: 'approve',
  name: 'Approve',
  sortOrder: 50,
  isSystem: false,
  createdAt: '',
  updatedAt: '',
  permissionCount: 0,
};
const page = (data: unknown[]) => ({ data, meta: { page: 1, limit: 10, total: data.length, totalPages: 1 } });

const api = vi.hoisted(() => ({
  usersList: vi.fn(),
  rolesList: vi.fn(),
  rolesAll: vi.fn(),
  modulesTree: vi.fn(),
  modulesList: vi.fn(),
  actionsList: vi.fn(),
  actionsListDeleted: vi.fn(),
  menusTree: vi.fn(),
  menusDeleted: vi.fn(),
  permissionsAll: vi.fn(),
}));
vi.mock('@/api/users.api', () => ({ usersApi: { list: api.usersList } }));
vi.mock('@/api/roles.api', () => ({ rolesApi: { list: api.rolesList, all: api.rolesAll } }));
vi.mock('@/api/catalog.api', () => ({
  modulesApi: { tree: api.modulesTree, list: api.modulesList },
  actionsApi: { list: api.actionsList, listDeleted: api.actionsListDeleted },
  menusApi: { tree: api.menusTree, deleted: api.menusDeleted },
  permissionsApi: { list: vi.fn(async () => page([])), all: api.permissionsAll },
}));

const { UsersPage } = await import('@/pages/users/UsersPage');
const { RolesPage } = await import('@/pages/roles/RolesPage');
const { PermissionsPage } = await import('./PermissionsPage');

function renderAt(ui: ReactElement, url: string) {
  render(
    <Provider store={makeStore({ isSuperAdmin: true })}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

function expectNoDeletedSwitch() {
  expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
  expect(screen.queryByRole('tab', { name: /deleted/i })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /restore/i })).not.toBeInTheDocument();
}

beforeEach(() => {
  api.usersList.mockReset().mockResolvedValue(page([user]));
  api.rolesList.mockReset().mockResolvedValue(page([role]));
  api.rolesAll.mockReset().mockResolvedValue([role]);
  api.modulesTree.mockReset().mockResolvedValue([moduleNode]);
  api.modulesList.mockReset().mockResolvedValue(page([]));
  api.actionsList.mockReset().mockResolvedValue([action]);
  api.actionsListDeleted.mockReset().mockResolvedValue([]);
  api.menusTree.mockReset().mockResolvedValue([menuNode]);
  api.menusDeleted.mockReset().mockResolvedValue([]);
  api.permissionsAll.mockReset().mockResolvedValue([]);
});

describe('RBAC lists without a Deleted view', () => {
  it('Users: no Deleted tab, and ?deleted=true still lists live users with a status switch', async () => {
    renderAt(<UsersPage />, '/users?deleted=true');
    expect(await screen.findByRole('switch', { name: 'Deactivate Ravi Kumar' })).toBeChecked();
    expectNoDeletedSwitch();
    expect(api.usersList.mock.calls.at(-1)![0]).not.toHaveProperty('deleted');
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    const group = screen.getByRole('group', { name: 'Actions for Ravi Kumar' });
    expect(within(group).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('Roles: no Deleted tab, and ?deleted=true still lists live roles with a status switch', async () => {
    renderAt(<RolesPage />, '/roles?deleted=true');
    expect(await screen.findByRole('switch', { name: 'Deactivate Role Agronomist' })).toBeChecked();
    expectNoDeletedSwitch();
    expect(api.rolesList.mock.calls.at(-1)![0]).not.toHaveProperty('deleted');
    const group = screen.getByRole('group', { name: 'Actions for Agronomist' });
    expect(within(group).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('Modules: no Live/Deleted switch, and ?show=deleted still shows the live module tree', async () => {
    renderAt(<PermissionsPage />, '/permissions?tab=modules&show=deleted');
    expect(await screen.findByRole('switch', { name: 'Deactivate module Crops' })).toBeChecked();
    expectNoDeletedSwitch();
    expect(api.modulesList).not.toHaveBeenCalled();
  });

  it('Menus: no Live/Deleted switch, and ?show=deleted still shows the live menu tree', async () => {
    renderAt(<PermissionsPage />, '/permissions?tab=menus&show=deleted');
    expect(await screen.findByRole('switch', { name: 'Deactivate menu Crop library' })).toBeChecked();
    expectNoDeletedSwitch();
    expect(api.menusDeleted).not.toHaveBeenCalled();
  });

  it('Actions: no Live/Deleted switch, and ?show=deleted still shows the live actions', async () => {
    renderAt(<PermissionsPage />, '/permissions?tab=actions&show=deleted');
    expect(await screen.findByText('Approve')).toBeInTheDocument();
    expectNoDeletedSwitch();
    expect(api.actionsListDeleted).not.toHaveBeenCalled();
  });
});
