import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Tier } from '@/api/tiers.api';
import { chooseValue } from '@/test/select';

const tier = (id: string, code: string, name: string, parent: Tier['parent'], depth: number, over: Partial<Tier> = {}): Tier => ({
  id,
  code,
  name,
  parentId: parent?.id ?? null,
  parent,
  depth,
  description: null,
  areaLevel: 'VILLAGE',
  sortOrder: depth,
  canAddSubordinates: false,
  canAddFarmers: false,
  canSellToFarmers: false,
  canOrderFromMainCompany: true,
  canOrderFromAnyAncestor: true,
  seniorVisit: 'NONE',
  marginPercent: null,
  isActive: true,
  childCount: 0,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  ...over,
});
const dsc = tier('t1', 'DSC', 'DSC', null, 0, { areaLevel: 'DIVISION', canAddSubordinates: true, childCount: 1 });
const bsc = tier('t2', 'BSC', 'BSC', { id: 't1', code: 'DSC', name: 'DSC' }, 1, { areaLevel: 'TALUKA' });

const create = vi.fn();
const list = vi.fn(async (_q?: Record<string, string>) => [dsc, bsc]);
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (q?: Record<string, string>) => list(q), create: (...a: unknown[]) => create(...a) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { TiersPage } = await import('./TiersPage');

function renderPage(url = '/') {
  const router = createMemoryRouter([{ path: '/', element: <TiersPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
}

describe('<TiersPage>', () => {
  beforeEach(() => create.mockReset().mockResolvedValue(bsc));

  it('shows the tier tree with who each tier orders from', async () => {
    renderPage();
    expect((await screen.findAllByText('BSC')).length).toBeGreaterThan(0);
    expect(screen.getByText('Main Company')).toBeInTheDocument();
    expect(screen.getByText('Add subordinates')).toBeInTheDocument();
  });

  it('creates a tier under a parent with its capabilities', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: /New tier/ }));
    await user.type(screen.getByLabelText('Code'), 'sr_fsc');
    await user.type(screen.getByLabelText('Name'), 'Sr. FSC');
    chooseValue(screen.getByLabelText('Parent tier'), 't2');
    await user.click(screen.getByLabelText(/Add farmers/));
    await user.click(screen.getByRole('button', { name: 'Create tier' }));
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'sr_fsc', name: 'Sr. FSC', parentId: 't2', canAddFarmers: true, canSellToFarmers: false }),
    );
  });

  it('has no Deleted switch, and ?show=deleted still shows the live tiers', async () => {
    renderPage('/?show=deleted');
    expect((await screen.findAllByText('BSC')).length).toBeGreaterThan(0);
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(list.mock.calls.every(([q]) => !q || !('deleted' in q))).toBe(true);
    expect(screen.getByRole('switch', { name: 'Deactivate Tier BSC' })).toHaveAttribute('aria-checked', 'true');
  });
});
