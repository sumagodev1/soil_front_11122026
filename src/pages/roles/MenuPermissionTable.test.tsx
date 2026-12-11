import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PermissionMatrix, RoleSidebarItem } from '@/api/roles.api';
import { MenuPermissionTable } from './MenuPermissionTable';

const matrix: PermissionMatrix = {
  actions: [
    { id: 'a1', code: 'list', name: 'List' },
    { id: 'a2', code: 'create', name: 'Create' },
  ],
  modules: [
    {
      id: 'mu',
      code: 'users',
      name: 'Users',
      isActive: true,
      depth: 0,
      parentId: null,
      cells: {
        list: { permissionId: 'p-list', key: 'users:list', isActive: true },
        create: { permissionId: 'p-create', key: 'users:create', isActive: true },
      },
    },
  ],
};
const users: RoleSidebarItem = {
  id: 'menu-users',
  parentId: null,
  title: 'Users',
  icon: null,
  route: '/users',
  sortOrder: 0,
  isActive: true,
  module: { id: 'mu', code: 'users', name: 'Users' },
  isGroup: false,
  assigned: false,
  permissions: [{ key: 'users:list', isActive: true }],
  roleHasPermission: false,
  visible: false,
  children: [],
};

function setup(over: Partial<Parameters<typeof MenuPermissionTable>[0]> = {}) {
  const onGrantsChange = vi.fn();
  const onToggleMenus = vi.fn();
  render(
    <MenuPermissionTable
      items={[users]}
      matrix={matrix}
      grants={new Map()}
      onGrantsChange={onGrantsChange}
      menusOn={new Set()}
      onToggleMenus={onToggleMenus}
      permissionsReadOnly={false}
      sidebarReadOnly={false}
      isSuperAdmin={false}
      maxGrantable={() => 'ALL'}
      {...over}
    />,
  );
  return { onGrantsChange, onToggleMenus };
}

describe('<MenuPermissionTable>', () => {
  it('shows each menu item with checkboxes for its permissions and a sidebar switch', async () => {
    const user = userEvent.setup();
    const { onGrantsChange, onToggleMenus } = setup();
    expect(screen.getByRole('rowheader', { name: /Users/ })).toBeInTheDocument();
    expect(screen.getByText('Needs permission')).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'users:create' }));
    expect(onGrantsChange).toHaveBeenLastCalledWith(new Map([['p-create', 'ALL']]));

    await user.click(screen.getByRole('checkbox', { name: 'Every permission of Users' }));
    expect(onGrantsChange).toHaveBeenLastCalledWith(
      new Map([
        ['p-list', 'ALL'],
        ['p-create', 'ALL'],
      ]),
    );

    await user.click(screen.getByRole('switch', { name: 'Show “Users” in the sidebar' }));
    expect(onToggleMenus).toHaveBeenCalledWith(['menu-users'], true);
  });

  it('grants OWN when the editor only holds OWN, and disables what they cannot grant', () => {
    setup({ maxGrantable: (k) => (k === 'users:list' ? 'OWN' : null) });
    expect(screen.getByRole('checkbox', { name: 'users:list' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'users:create' })).toBeDisabled();
  });

  it('is read-only for the Super Admin role', () => {
    setup({ isSuperAdmin: true, items: [{ ...users, roleHasPermission: true }] });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.getByRole('switch')).toBeDisabled();
    expect(screen.getByText('Visible')).toBeInTheDocument();
  });
});
