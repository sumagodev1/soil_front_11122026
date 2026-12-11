import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import type { Role, RoleSidebar } from '@/api/roles.api';

const roles: Role[] = [
  { id: 'r-admin', name: 'Admin', code: 'ADMIN' },
  { id: 'r-sa', name: 'Super Admin', code: 'SUPER_ADMIN' },
].map((r) => ({
  ...r,
  description: null,
  isActive: true,
  isSystem: false,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  userCount: 1,
  permissionCount: 1,
}));

const sidebar = (roleId: string, assigned: boolean, permitted: boolean): RoleSidebar => ({
  roleId,
  roleName: roleId,
  isSuperAdmin: roleId === 'r-sa',
  items: [
    {
      id: 'm-users',
      parentId: null,
      title: 'Users',
      icon: null,
      route: '/users',
      sortOrder: 0,
      isActive: true,
      module: null,
      isGroup: false,
      assigned,
      permissions: [{ key: 'users:list', isActive: true }],
      roleHasPermission: permitted,
      visible: assigned && permitted,
      children: [],
    },
  ],
});

const setMenus = vi.fn();
vi.mock('@/api/roles.api', () => ({
  rolesApi: {
    all: vi.fn(async () => roles),
    menus: vi.fn(async (id: string) => (id === 'r-sa' ? sidebar(id, true, true) : sidebar(id, true, false))),
    setMenus: (...a: unknown[]) => setMenus(...a),
  },
}));
vi.mock('@/pages/roles/useRoleRules', () => ({ useRoleRules: () => () => ({ allowed: true }) }));
vi.mock('@/features/auth/authThunks', () => ({ reloadAccess: () => ({ type: 'noop' }) }));

const { SidebarByRolePanel } = await import('./SidebarByRolePanel');

function renderPanel() {
  const store = configureStore({ reducer: { x: (s = {}) => s } });
  const router = createMemoryRouter([{ path: '/', element: <SidebarByRolePanel /> }]);
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>,
  );
}

describe('<SidebarByRolePanel>', () => {
  beforeEach(() => setMenus.mockReset().mockResolvedValue({}));

  it('shows menus × roles with Super Admin first and locked on', async () => {
    renderPanel();
    const headers = await screen.findAllByRole('columnheader');
    expect(headers.map((h) => h.textContent)).toEqual([
      expect.stringMatching(/Menu item/),
      expect.stringMatching(/^Super Admin/),
      expect.stringMatching(/^Admin/),
    ]);
    expect(screen.getByRole('switch', { name: 'Users for Super Admin' })).toBeDisabled();
    // Admin has it switched on but lacks users:list: marked with the key.
    expect(screen.getByLabelText('Lacks permission: stays hidden')).toBeInTheDocument();
  });

  it('switches a cell and saves only the changed role', async () => {
    const user = userEvent.setup();
    renderPanel();
    const cell = await screen.findByRole('switch', { name: 'Users for Admin' });
    expect(cell).toHaveAttribute('aria-checked', 'true');
    await user.click(cell);
    expect(cell).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText(/Admin \(0 on, 1 off\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save sidebar/ }));
    expect(setMenus).toHaveBeenCalledTimes(1);
    expect(setMenus).toHaveBeenCalledWith('r-admin', []);
  });

  it('a column switch turns every item on or off for that role', async () => {
    const user = userEvent.setup();
    renderPanel();
    const column = await screen.findByRole('switch', { name: 'Every menu item for Admin' });
    await user.click(column);
    expect(within(screen.getByRole('table')).getByRole('switch', { name: 'Users for Admin' })).toHaveAttribute('aria-checked', 'false');
  });
});
