import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { CreateProfileFor } from '@/api/profileLinks.api';
import { chooseValue } from '@/test/select';

const meta = { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false, hasPrev: false };
const createFarmer = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { options: vi.fn(async () => []) },
  farmersApi: {
    list: vi.fn(async () => ({ data: [], meta })),
    create: (...a: unknown[]) => createFarmer(...a),
  },
  officersApi: { options: vi.fn(async () => []) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    options: vi.fn(
      async (parentId: string) =>
        ({
          root: [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }],
          s1: [{ id: 'di1', name: 'Pune', level: 'DISTRICT', code: null }],
          di1: [{ id: 'ta1', name: 'Haveli', level: 'TALUKA', code: null }],
          ta1: [{ id: 'v1', name: 'Wagholi', level: 'VILLAGE', code: null }],
        })[parentId] ?? [],
    ),
  },
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { FarmersPage } = await import('./FarmersPage');

const createFor: CreateProfileFor = {
  userId: 'u-farmer-1',
  firstName: 'Ganesh',
  lastName: 'Jadhav',
  email: 'ganesh@example.com',
  mobile: '+91 98765 00002',
  username: 'ganesh.j',
};

function renderWithState(state: unknown) {
  const router = createMemoryRouter([{ path: '/profiles/farmers', element: <FarmersPage /> }], {
    initialEntries: [{ pathname: '/profiles/farmers', state }],
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('<FarmersPage> create for a login user (from Access Control → Users)', () => {
  beforeEach(() => {
    perms = 'all';
    createFarmer.mockReset().mockResolvedValue({});
  });

  it('opens the create form prefilled from the user, links the user on save and clears the router state', async () => {
    const user = userEvent.setup();
    const router = renderWithState({ createFor });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('New farmer')).toBeInTheDocument();
    expect(within(dialog).getByText(/will be linked/)).toHaveTextContent('Login user ganesh.j will be linked.');
    expect(within(dialog).getByLabelText('First name')).toHaveValue('Ganesh');
    expect(within(dialog).getByLabelText('Last name (optional)')).toHaveValue('Jadhav');
    expect(within(dialog).getByLabelText('Mobile')).toHaveValue('9876500002');
    // The state is cleared so a refresh does not reopen the form.
    expect(router.state.location.state).toBeNull();
    expect(router.state.location.pathname).toBe('/profiles/farmers');

    chooseValue(await within(dialog).findByLabelText('State'), 's1');
    chooseValue(await within(dialog).findByLabelText('District'), 'di1');
    chooseValue(await within(dialog).findByLabelText('Taluka'), 'ta1');
    chooseValue(await within(dialog).findByLabelText('Village'), 'v1');
    await user.click(within(dialog).getByRole('button', { name: 'Add farmer' }));
    expect(createFarmer).toHaveBeenCalledWith(
      expect.objectContaining({ firstName: 'Ganesh', lastName: 'Jadhav', mobile: '9876500002', villageId: 'v1', userId: 'u-farmer-1' }),
    );
  });

  it('leaves the mobile empty when the user has no valid 10-digit mobile', async () => {
    renderWithState({ createFor: { ...createFor, mobile: '12345' } });
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('First name')).toHaveValue('Ganesh');
    expect(within(dialog).getByLabelText('Mobile')).toHaveValue('');
  });

  it('a plain New farmer has no login user note and is not prefilled', async () => {
    const user = userEvent.setup();
    renderWithState(null);
    await user.click(await screen.findByRole('button', { name: /New farmer/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByText(/will be linked/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('First name')).toHaveValue('');
  });

  it('does not open the form without farmers:create, and still clears the state', async () => {
    perms = ['farmers:list'];
    const router = renderWithState({ createFor });
    expect(await screen.findByText('No farmers found')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.state).toBeNull();
  });
});
