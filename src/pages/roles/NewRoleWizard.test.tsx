import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PermissionMatrix, RoleSidebar } from '@/api/roles.api';

const matrix: PermissionMatrix = {
  actions: [
    { id: 'a-list', code: 'list', name: 'List' },
    { id: 'a-create', code: 'create', name: 'Create' },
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
const template: RoleSidebar = {
  roleId: '',
  roleName: '',
  isSuperAdmin: false,
  items: [
    {
      id: 'm-users',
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
    },
  ],
};

const create = vi.fn();
vi.mock('@/api/roles.api', () => ({
  rolesApi: {
    menuTemplate: vi.fn(async () => template),
    matrix: vi.fn(async () => matrix),
    all: vi.fn(async () => []),
    create: (...a: unknown[]) => create(...a),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { NewRoleWizard } = await import('./NewRoleWizard');

describe('<NewRoleWizard>', () => {
  beforeEach(() => create.mockReset().mockResolvedValue({ id: 'r-new', name: 'Support' }));

  it('creates a role from the Viewer template with its permissions and sidebar in one call', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    render(<NewRoleWizard open onClose={() => {}} onCreated={onCreated} />);

    await user.type(screen.getByLabelText('Name'), 'Support Desk');
    expect(screen.getByLabelText('Code')).toHaveValue('SUPPORT_DESK');
    expect(screen.getByRole('radio', { name: /Viewer/ })).toHaveAttribute('aria-checked', 'true');
    await user.click(await screen.findByRole('button', { name: 'Next: access' }));

    // Step 2: Viewer gave List (not Create), and switched the Users item on.
    expect(await screen.findByRole('checkbox', { name: 'users:list' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'users:create' })).not.toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: 'users:create' }));

    await user.click(screen.getByRole('button', { name: /Create role/ }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Support Desk',
        code: 'SUPPORT_DESK',
        permissions: [
          { permissionId: 'p-list', scope: 'ALL' },
          { permissionId: 'p-create', scope: 'ALL' },
        ],
        menuIds: ['m-users'],
      }),
    );
    expect(onCreated).toHaveBeenCalled();
  });

  it('Blank starts with nothing ticked', async () => {
    const user = userEvent.setup();
    render(<NewRoleWizard open onClose={() => {}} onCreated={() => {}} />);
    await user.type(screen.getByLabelText('Name'), 'Empty');
    await user.click(screen.getByRole('radio', { name: /Blank/ }));
    await user.click(await screen.findByRole('button', { name: 'Next: access' }));
    expect(await screen.findByRole('checkbox', { name: 'users:list' })).not.toBeChecked();
    expect(screen.getByText('0 permission(s)')).toBeInTheDocument();
  });
});
