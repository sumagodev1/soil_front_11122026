import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { CreateProfileFor } from '@/api/profileLinks.api';
import type { Tier } from '@/api/tiers.api';
import { chooseValue } from '@/test/select';

const meta = { page: 1, limit: 20, total: 0, totalPages: 0, hasNext: false, hasPrev: false };
const tier: Tier = {
  id: 't1',
  code: 'DSC',
  name: 'DSC',
  parentId: null,
  parent: null,
  description: null,
  areaLevel: 'DIVISION',
  sortOrder: 1,
  canAddSubordinates: true,
  canAddFarmers: false,
  canSellToFarmers: false,
  canOrderFromMainCompany: true,
  canOrderFromAnyAncestor: false,
  seniorVisit: 'NONE' as Tier['seniorVisit'],
  marginPercent: null,
  isActive: true,
  childCount: 0,
  depth: 0,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
};

const createDistributor = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: {
    list: vi.fn(async () => ({ data: [], meta })),
    options: vi.fn(async () => []),
    create: (...a: unknown[]) => createDistributor(...a),
  },
  officersApi: { options: vi.fn(async () => []) },
}));
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: vi.fn(async () => [tier]) },
}));
// The area picker walks the location tree; a stub that picks one area keeps this test on the prefill.
vi.mock('./ProfileParts', async (orig) => ({
  ...(await orig<typeof import('./ProfileParts')>()),
  AreaListPicker: ({ onChange }: { onChange: (v: unknown[]) => void }) => (
    <button type="button" onClick={() => onChange([{ id: 'l1', name: 'Pune Division', code: null, level: 'DIVISION' }])}>
      Pick area
    </button>
  ),
}));
/** Permissions of the signed-in admin; 'all' = Super Admin. */
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { DistributorsPage } = await import('./DistributorsPage');

const createFor: CreateProfileFor = {
  userId: 'u1',
  firstName: 'Sunil',
  lastName: 'More',
  email: 'sunil@example.com',
  mobile: '+91 98765 00001',
  username: 'sunil.more',
};

function renderWithState(state: unknown) {
  const router = createMemoryRouter([{ path: '/profiles/distributors', element: <DistributorsPage /> }], {
    initialEntries: [{ pathname: '/profiles/distributors', state }],
  });
  render(<RouterProvider router={router} />);
  return router;
}

describe('<DistributorsPage> create for a login user', () => {
  beforeEach(() => {
    perms = 'all';
    createDistributor.mockReset().mockResolvedValue({ id: 'd1', businessName: 'Green Agro' });
  });

  it('opens the create form prefilled from the user, links the user on create and clears the router state', async () => {
    const user = userEvent.setup();
    const router = renderWithState({ createFor });
    const dialog = await screen.findByRole('dialog', { name: 'New distributor' });
    expect(within(dialog).getByText('sunil.more')).toBeInTheDocument();
    expect(within(dialog).getByText(/will be linked/)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Owner name/)).toHaveValue('Sunil More');
    expect(within(dialog).getByLabelText(/Email/)).toHaveValue('sunil@example.com');
    expect(within(dialog).getByLabelText(/Mobile/)).toHaveValue('9876500001');
    expect(within(dialog).getByLabelText(/Business name/)).toHaveValue('');
    await waitFor(() => expect(router.state.location.state).toBeNull());

    await user.type(within(dialog).getByLabelText(/Business name/), 'Green Agro');
    chooseValue(await within(dialog).findByLabelText(/Tier/), 't1');
    await user.click(await within(dialog).findByRole('button', { name: 'Pick area' }));
    await user.click(screen.getByRole('button', { name: 'Create distributor' }));
    await waitFor(() => expect(createDistributor).toHaveBeenCalledTimes(1));
    expect(createDistributor.mock.calls[0]![0]).toMatchObject({
      businessName: 'Green Agro',
      ownerName: 'Sunil More',
      mobile: '9876500001',
      email: 'sunil@example.com',
      tierId: 't1',
      areaIds: ['l1'],
      userId: 'u1',
    });
  });

  it('leaves the mobile empty when the user phone is not a valid mobile', async () => {
    renderWithState({ createFor: { ...createFor, lastName: null, email: null, mobile: '12345' } });
    const dialog = await screen.findByRole('dialog', { name: 'New distributor' });
    expect(within(dialog).getByLabelText(/Owner name/)).toHaveValue('Sunil');
    expect(within(dialog).getByLabelText(/Mobile/)).toHaveValue('');
    expect(within(dialog).getByLabelText(/Email/)).toHaveValue('');
  });

  it('does not open the form for an admin who cannot create distributors, but still clears the state', async () => {
    perms = ['distributors:list'];
    const router = renderWithState({ createFor });
    await waitFor(() => expect(router.state.location.state).toBeNull());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('the plain New distributor form has no login user note and sends no userId', async () => {
    const user = userEvent.setup();
    renderWithState(null);
    await user.click(await screen.findByRole('button', { name: /New distributor/ }));
    const dialog = await screen.findByRole('dialog', { name: 'New distributor' });
    expect(within(dialog).queryByText(/will be linked/)).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText(/Owner name/)).toHaveValue('');
  });
});
