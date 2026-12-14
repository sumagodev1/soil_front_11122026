import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Location, LocationDetail } from '@/api/locations.api';

const loc = (id: string, name: string, level: Location['level'], parentId: string | null, childCount = 0): Location => ({
  id,
  name,
  latitude: null,
  longitude: null,
  level,
  parentId,
  code: null,
  isActive: true,
  childCount,
  parent: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
});
const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };

const list = vi.fn();
const create = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    list: (...a: unknown[]) => list(...a),
    get: vi.fn(async (id: string): Promise<LocationDetail> => ({
      ...loc(id, 'Maharashtra', 'STATE', null, 1),
      path: [],
      childLevels: ['DIVISION', 'DISTRICT'],
    })),
    create: (...a: unknown[]) => create(...a),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { LocationsPage } = await import('./LocationsPage');

function renderPage(url = '/masters/locations?view=tree') {
  const router = createMemoryRouter([{ path: '/masters/locations', element: <LocationsPage /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
}

describe('<LocationsPage>', () => {
  beforeEach(() => {
    list
      .mockReset()
      .mockImplementation(async (q: { parentId: string }) =>
        q.parentId === 'root'
          ? { data: [loc('s1', 'Maharashtra', 'STATE', null, 1)], meta }
          : { data: [loc('d1', 'Pune', 'DISTRICT', 's1')], meta },
      );
    create.mockReset().mockResolvedValue(loc('d2', 'Nashik', 'DISTRICT', 's1'));
  });

  it('lists the States, then opens one and shows its path and children', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ parentId: 'root' }), expect.anything());
    await user.click(await screen.findByRole('button', { name: 'Maharashtra' }));
    expect(await screen.findByText('Pune')).toBeInTheDocument();
    expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ parentId: 's1' }), expect.anything());
    expect(screen.getByRole('navigation', { name: 'Location path' })).toHaveTextContent('Maharashtra (State)');
  });

  it('adds a District under the open State', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Maharashtra' }));
    await user.click(await screen.findByRole('button', { name: /Add Division \/ District/ }));
    await user.type(screen.getByLabelText('Name'), 'Nashik');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    expect(create).toHaveBeenCalledWith({ parentId: 's1', level: 'DISTRICT', name: 'Nashik', code: null });
  });

  it('has no Deleted switch, and ?show=deleted still shows the live States', async () => {
    renderPage('/masters/locations?view=tree&show=deleted');
    expect(await screen.findByRole('button', { name: 'Maharashtra' })).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(list.mock.calls.every(([q]) => !('deleted' in (q as object)) && !('show' in (q as object)))).toBe(true);
    expect(screen.getByRole('switch', { name: 'Deactivate State Maharashtra' })).toHaveAttribute('aria-checked', 'true');
  });
});
