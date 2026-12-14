import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PermissionMatrix, Role, RoleSidebar } from '@/api/roles.api';
import { chooseLabel, optionLabels } from '@/test/select';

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

/** The Officer role's own matrix: it holds users:list. */
const officerMatrix: PermissionMatrix = {
  ...matrix,
  modules: matrix.modules.map((m) => ({ ...m, cells: { ...m.cells, list: { ...m.cells.list!, granted: 'ALL' } } })),
};
const officerMenus: RoleSidebar = { ...template, items: template.items.map((i) => ({ ...i, assigned: true })) };
const OFFICER = { id: 'r-officer', name: 'Officer', code: 'OFFICER', isActive: true } as Role;

const create = vi.fn();
vi.mock('@/api/roles.api', () => ({
  rolesApi: {
    menuTemplate: vi.fn(async () => template),
    matrix: vi.fn(async (roleId?: string) => (roleId === 'r-officer' ? officerMatrix : matrix)),
    menus: vi.fn(async () => officerMenus),
    all: vi.fn(async () => [OFFICER]),
    create: (...a: unknown[]) => create(...a),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { NewRoleWizard } = await import('./NewRoleWizard');

describe('<NewRoleWizard>', () => {
  beforeEach(() => create.mockReset().mockResolvedValue({ id: 'r-new', name: 'Support' }));

  it('starts with no access (no Blank / Viewer / Editor / Manager templates) and creates exactly what was ticked', async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    render(<NewRoleWizard open onClose={() => {}} onCreated={onCreated} />);

    await user.type(screen.getByLabelText('Name'), 'Support Desk');
    expect(screen.getByLabelText('Code')).toHaveValue('SUPPORT_DESK');
    expect(screen.queryByRole('radiogroup', { name: 'Start from' })).not.toBeInTheDocument();
    for (const t of ['Blank', 'Viewer', 'Editor', 'Manager'])
      expect(screen.queryByRole('radio', { name: new RegExp(t) })).not.toBeInTheDocument();
    expect(screen.getByText('The role starts with no access. Tick exactly what it needs in the next step.')).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: 'Next: access' }));

    // Step 2: nothing is ticked yet.
    expect(await screen.findByRole('checkbox', { name: 'users:list' })).not.toBeChecked();
    expect(screen.getByText('0 permission(s)')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: 'users:list' }));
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
      }),
    );
    expect(onCreated).toHaveBeenCalled();
  });

  it('can copy the access of an existing role (optional)', async () => {
    const user = userEvent.setup();
    render(<NewRoleWizard open onClose={() => {}} onCreated={() => {}} />);
    await user.type(screen.getByLabelText('Name'), 'Field Lead');
    const copy = screen.getByLabelText('Copy access from (optional)');
    await waitFor(() => expect(optionLabels(copy)).toEqual(['None – start with no access', 'Officer']));
    chooseLabel(copy, 'Officer');
    expect(screen.getByText(/same permissions and sidebar as that role/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next: access' }));
    expect(await screen.findByRole('checkbox', { name: 'users:list' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'users:create' })).not.toBeChecked();
    await user.click(screen.getByRole('button', { name: /Create role/ }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'FIELD_LEAD', permissions: [{ permissionId: 'p-list', scope: 'ALL' }], menuIds: ['m-users'] }),
    );
  });
});
