import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ImportResult, OtherVillage } from '@/api/locations.api';

const result: ImportResult = {
  rows: [
    { row: 2, path: 'Maharashtra › Pune › Haveli › Wagholi', status: 'new', creates: ['Village Wagholi'], errors: [] },
    { row: 3, path: 'Pune › Haveli › X', status: 'error', creates: [], errors: ['State is required'] },
  ],
  summary: { total: 2, valid: 1, errors: 1, create: { STATE: 0, DIVISION: 0, DISTRICT: 0, TALUKA: 0, VILLAGE: 1 }, updateVillages: 0 },
};
const request: OtherVillage = {
  id: 'r1',
  talukaId: 't1',
  taluka: { id: 't1', name: 'Haveli' },
  talukaPath: 'Haveli, Pune, Maharashtra',
  name: 'New Wadi',
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh' },
  status: 'PENDING',
  village: null,
  note: null,
  resolvedAt: null,
  createdAt: '2026-12-09T05:00:00Z',
};

const preview = vi.fn();
const commit = vi.fn();
const add = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationImportApi: { preview: (...a: unknown[]) => preview(...a), commit: (...a: unknown[]) => commit(...a), downloadTemplate: vi.fn() },
  otherVillagesApi: { list: vi.fn(async () => [request]), add: (...a: unknown[]) => add(...a) },
  locationsApi: { options: vi.fn(async () => []) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { LocationImportModal } = await import('./LocationImportModal');
const { OtherVillagesPage } = await import('./OtherVillagesPage');

describe('<LocationImportModal>', () => {
  beforeEach(() => {
    preview.mockReset().mockResolvedValue(result);
    commit.mockReset().mockResolvedValue(result);
  });

  it('checks the file, shows row errors, then imports the valid rows', async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    render(<LocationImportModal open onClose={vi.fn()} onImported={onImported} />);
    const file = new File(['State,Division'], 'locations.csv', { type: 'text/csv' });
    await user.upload(screen.getByLabelText('2. Upload the filled file'), file);
    await user.click(screen.getByRole('button', { name: 'Check file' }));
    expect(preview).toHaveBeenCalledWith(file);
    expect(await screen.findByText('State is required')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Import 1 valid row' }));
    expect(commit).toHaveBeenCalledWith(file);
    expect(onImported).toHaveBeenCalled();
  });
});

describe('<OtherVillagesPage>', () => {
  beforeEach(() => add.mockReset().mockResolvedValue({ villageId: 'v9', resolved: 1, farmersUpdated: 1 }));

  it('adds a typed village with a corrected name', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <OtherVillagesPage /> }])} />);
    expect(await screen.findByText('New Wadi')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Actions for New Wadi' }));
    await user.click(await screen.findByRole('menuitem', { name: /Add as a new village/ }));
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText('Village name');
    await user.clear(name);
    await user.type(name, 'Navi Wadi');
    await user.click(within(dialog).getByRole('button', { name: 'Add village' }));
    expect(add).toHaveBeenCalledWith('r1', { name: 'Navi Wadi', code: null, latitude: null, longitude: null });
  });
});
