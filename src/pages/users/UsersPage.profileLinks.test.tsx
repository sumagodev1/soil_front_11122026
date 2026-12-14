import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import type { User, UserRole } from '@/api/users.api';
import type { PermissionScope } from '@/api/types';
import { makeStore } from '@/test/render';

const role = (code: string): UserRole => ({ id: `r-${code}`, code, name: code[0] + code.slice(1).toLowerCase(), isActive: true });
const user = (over: Partial<User>): User => ({
  id: 'u-1',
  email: 'ravi@example.test',
  username: 'ravi',
  firstName: 'Ravi',
  lastName: 'Patil',
  phone: '+91 98765 00010',
  avatarUrl: null,
  isActive: true,
  isLocked: false,
  lockedUntil: null,
  failedLoginCount: 0,
  lastLoginAt: null,
  createdById: null,
  createdBy: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  deletedAt: null,
  roles: [],
  ...over,
});
const page = (data: User[]) => ({ data, meta: { page: 1, limit: 10, total: data.length, totalPages: 1 } });

const api = vi.hoisted(() => ({ usersList: vi.fn(), forUsers: vi.fn() }));
vi.mock('@/api/users.api', () => ({ usersApi: { list: api.usersList } }));
vi.mock('@/api/roles.api', () => ({ rolesApi: { all: vi.fn(async () => []) } }));
vi.mock('@/api/profileLinks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profileLinks.api')>()),
  profileLinksApi: { forUsers: api.forUsers },
}));

const { UsersPage } = await import('./UsersPage');

/** Stands in for the profile pages: shows the router state it was opened with. */
function StateProbe() {
  const location = useLocation();
  return <pre data-testid="state">{JSON.stringify({ path: location.pathname, state: location.state })}</pre>;
}

function renderPage(opts: { isSuperAdmin?: boolean; permissions?: Record<string, PermissionScope> } = { isSuperAdmin: true }) {
  render(
    <Provider store={makeStore(opts)}>
      <MemoryRouter initialEntries={['/users']}>
        <Routes>
          <Route path="/users" element={<UsersPage />} />
          <Route path="/profiles/*" element={<StateProbe />} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
}

const officerUser = user({ id: 'u-off', firstName: 'Ravi', lastName: 'Patil', roles: [role('OFFICER')] });
const farmerUser = user({ id: 'u-farm', firstName: 'Sunil', lastName: 'More', username: 'sunil', phone: null, roles: [role('FARMER')] });
const plainUser = user({ id: 'u-plain', firstName: 'Asha', lastName: 'Rao', username: 'asha', roles: [role('AGRONOMIST')] });

beforeEach(() => {
  api.usersList.mockReset();
  api.forUsers.mockReset();
});

describe('<UsersPage> Profile column', () => {
  it('shows a linked profile as a badge that links to the profile list', async () => {
    api.usersList.mockResolvedValue(page([officerUser, plainUser]));
    api.forUsers.mockResolvedValue([{ userId: 'u-off', kind: 'officer', id: 'o-1', code: 'OFF-000001', name: 'Ravi Patil' }]);
    renderPage();

    const badge = await screen.findByRole('link', { name: 'Officer OFF-000001' });
    expect(badge).toHaveAttribute('href', '/profiles/officers?search=OFF-000001');
    expect(screen.getByRole('columnheader', { name: 'Profile' })).toBeInTheDocument();
    // Only users holding a profile role are looked up.
    expect(api.forUsers).toHaveBeenCalledTimes(1);
    expect(api.forUsers).toHaveBeenCalledWith(['u-off']);
    expect(screen.queryByText(/No officer profile/)).not.toBeInTheDocument();
  });

  it('shows "No … profile" with a Create button that opens the profile page with the user as createFor', async () => {
    api.usersList.mockResolvedValue(page([officerUser, farmerUser]));
    api.forUsers.mockResolvedValue([]);
    const u = userEvent.setup();
    renderPage();

    expect(await screen.findByText('No officer profile')).toBeInTheDocument();
    expect(screen.getByText('No farmer profile')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Create officer profile' }));

    // No Details popup opened by the row click; the profile page received the user.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const shown = JSON.parse(screen.getByTestId('state').textContent!);
    expect(shown).toEqual({
      path: '/profiles/officers',
      state: {
        createFor: {
          userId: 'u-off',
          firstName: 'Ravi',
          lastName: 'Patil',
          email: 'ravi@example.test',
          mobile: '9876500010',
          username: 'ravi',
        },
      },
    });
  });

  it('passes no mobile when the phone is missing', async () => {
    api.usersList.mockResolvedValue(page([farmerUser]));
    api.forUsers.mockResolvedValue([]);
    const u = userEvent.setup();
    renderPage();

    await u.click(await screen.findByRole('button', { name: 'Create farmer profile' }));
    const shown = JSON.parse(screen.getByTestId('state').textContent!);
    expect(shown.path).toBe('/profiles/farmers');
    expect(shown.state.createFor).toMatchObject({ userId: 'u-farm', username: 'sunil', mobile: null });
  });

  it('offers no Create button without officers:create', async () => {
    api.usersList.mockResolvedValue(page([officerUser]));
    api.forUsers.mockResolvedValue([]);
    renderPage({ permissions: { 'users:list': 'ALL', 'users:view': 'ALL', 'officers:list': 'ALL' } });

    expect(await screen.findByText('No officer profile')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create officer profile' })).not.toBeInTheDocument();
  });

  it('handles a user with two profile roles, and offers officer creation to Super Admin only', async () => {
    const both = user({ id: 'u-both', roles: [role('OFFICER'), role('FARMER')] });
    api.usersList.mockResolvedValue(page([both]));
    api.forUsers.mockResolvedValue([{ userId: 'u-both', kind: 'farmer', id: 'f-1', code: 'FRM-000001', name: 'Ravi Patil' }]);
    renderPage({
      permissions: {
        'users:list': 'ALL',
        'officers:create': 'ALL',
        'officers:list': 'ALL',
        'farmers:create': 'ALL',
        'farmers:list': 'ALL',
        'farmers:view': 'ALL',
      },
    });

    expect(await screen.findByRole('link', { name: 'Farmer FRM-000001' })).toHaveAttribute('href', '/profiles/farmers/f-1');
    expect(screen.getByText('No officer profile')).toBeInTheDocument();
    // officers:create alone is not enough: the Officers page and API require Super Admin.
    expect(screen.queryByRole('button', { name: 'Create officer profile' })).not.toBeInTheDocument();
  });

  it('offers no Create button without the list permission of the profile page', async () => {
    api.usersList.mockResolvedValue(page([farmerUser]));
    api.forUsers.mockResolvedValue([]);
    renderPage({ permissions: { 'users:list': 'ALL', 'farmers:create': 'ALL' } });

    expect(await screen.findByText('No farmer profile')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create farmer profile' })).not.toBeInTheDocument();
  });

  it('makes no lookup when no user on the page holds a profile role', async () => {
    api.usersList.mockResolvedValue(page([plainUser]));
    renderPage();

    expect(await screen.findByRole('link', { name: 'Asha Rao' })).toBeInTheDocument();
    expect(api.forUsers).not.toHaveBeenCalled();
  });

  it('shows — when the lookup fails, and still lists the users', async () => {
    api.usersList.mockResolvedValue(page([officerUser]));
    api.forUsers.mockRejectedValue(new Error('boom'));
    renderPage();

    const row = (await screen.findByRole('link', { name: 'Ravi Patil' })).closest('tr')!;
    expect(await within(row).findByTitle('Could not check linked profiles')).toHaveTextContent('—');
    expect(within(row).queryByText(/No officer profile/)).not.toBeInTheDocument();
    expect(within(row).queryByRole('button', { name: /Create officer profile/ })).not.toBeInTheDocument();
  });
});
