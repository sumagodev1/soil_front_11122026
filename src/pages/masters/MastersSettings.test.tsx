import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { MasterValue, Setting } from '@/api/masters.api';

const acre: MasterValue = {
  id: 'v1',
  type: 'land_unit',
  name: 'Acre',
  translations: { mr: 'एकर' },
  sortOrder: 1,
  isActive: true,
  createdAt: '',
  updatedAt: '',
};
const farms: Setting = {
  key: 'farms.maxPerFarmer',
  group: 'Farmer registration',
  label: 'Max farms per farmer (0 = no limit)',
  type: 'int',
  value: 0,
  default: 0,
  min: 0,
  max: 100,
  changed: false,
  updatedAt: null,
};

const create = vi.fn();
const update = vi.fn();
vi.mock('@/api/masters.api', () => ({
  mastersApi: {
    types: vi.fn(async () => [
      { code: 'land_unit', name: 'Land Area Unit', usedBy: 'Farmer and Distributor apps', active: 1, inactive: 0 },
      { code: 'season', name: 'Season', usedBy: 'Farmer farms', active: 0, inactive: 0 },
    ]),
    list: vi.fn(async () => [acre]),
    create: (...a: unknown[]) => create(...a),
  },
  settingsApi: { list: vi.fn(async () => [farms]), update: (...a: unknown[]) => update(...a) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { MasterListsPage } = await import('./MasterListsPage');
const { SettingsPage } = await import('./SettingsPage');

const renderPage = (page: React.ReactElement) => render(<RouterProvider router={createMemoryRouter([{ path: '/', element: page }])} />);

describe('<MasterListsPage>', () => {
  beforeEach(() => create.mockReset().mockResolvedValue(acre));

  it('shows the first list with translations and adds a value', async () => {
    const user = userEvent.setup();
    renderPage(<MasterListsPage />);
    expect(await screen.findByText('Acre')).toBeInTheDocument();
    expect(screen.getByText('एकर')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add land area unit/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name (English)'), 'Hectare');
    await user.type(within(dialog).getByLabelText('Marathi name (optional)'), 'हेक्टर');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(create).toHaveBeenCalledWith('land_unit', { name: 'Hectare', translations: { mr: 'हेक्टर', hi: '' }, sortOrder: 2 });
  });
});

describe('<SettingsPage>', () => {
  beforeEach(() => update.mockReset().mockResolvedValue({ ...farms, value: 12, changed: true }));

  it('saves a changed setting with a reason, inside the allowed range', async () => {
    const user = userEvent.setup();
    renderPage(<SettingsPage />);
    const field = await screen.findByLabelText('Max farms per farmer (0 = no limit)');
    await user.clear(field);
    await user.type(field, '500');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, '12');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'Large growers');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith('farms.maxPerFarmer', 12, 'Large growers');
  });
});
