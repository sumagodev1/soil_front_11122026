import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { CropResult, CropResultDetail } from '@/api/monitoring.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const farmer = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const officer = { id: 'o1', code: 'OFF-000001', name: 'Sachin Patil' };
const distributor = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Krishna Agro',
  ownerName: 'Ramesh Jadhav',
  tier: { id: 't1', name: 'Sr. FSC' },
};
const grape: CropResult = {
  id: 'cr1',
  submittedAt: '2026-12-09T05:30:00.000Z',
  farmer,
  officer,
  distributor,
  crop: { id: 'c1', name: 'Grapes' },
  otherCropName: null,
  plantation: { id: 'p1', label: 'Grapes · North farm (01/06/2026)' },
  photoCount: 3,
  thumbnailKey: 'cr/a.jpg',
  productCount: 2,
  deletedByFarmerAt: null,
};
const other: CropResult = {
  ...grape,
  id: 'cr2',
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Sunita More' },
  officer: null,
  distributor: null,
  crop: null,
  otherCropName: 'Drumstick',
  plantation: null,
  photoCount: 1,
  thumbnailKey: 'cr/b.jpg',
  productCount: 0,
  deletedByFarmerAt: '2026-12-09T09:00:00.000Z',
};
const detail: CropResultDetail = {
  ...grape,
  photoKeys: ['cr/a.jpg', 'cr/b.jpg', 'cr/c.jpg'],
  products: [
    { id: 'pr1', name: 'Vedic Grow' },
    { id: 'pr2', name: 'Soil Charger' },
  ],
  description: 'Bunches are bigger this year',
  plantationInfo: { id: 'p1', cropName: 'Grapes', variety: 'Thompson', farmName: 'North farm', plantationDate: '2026-06-01' },
};

const api = { options: vi.fn(), list: vi.fn(), export: vi.fn(), get: vi.fn(), forFarmer: vi.fn() };
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  cropResultsApi: Object.fromEntries(
    Object.keys(api).map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
const officerOptions = vi.fn();
const distributorOptions = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: { options: (...a: unknown[]) => officerOptions(...a) },
  distributorsApi: { options: (...a: unknown[]) => distributorOptions(...a) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
}));
const fileOpen = vi.fn(async () => undefined);
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:photo'), open: (...a: unknown[]) => fileOpen(...(a as [])) },
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: (...a: unknown[]) => toastError(...a), info: vi.fn() },
}));

const { CropResultsPage } = await import('./CropResultsPage');

function renderAt(url = '/monitoring/crop-results') {
  const router = createMemoryRouter([{ path: '/monitoring/crop-results', element: <CropResultsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.options.mockResolvedValue({ crops: [{ id: 'c1', name: 'Grapes' }] });
  api.list.mockResolvedValue({ data: [grape, other], meta });
  api.export.mockResolvedValue(undefined);
  api.get.mockResolvedValue(detail);
  officerOptions.mockReset().mockResolvedValue([{ id: 'o1', code: 'OFF-000001', name: 'Sachin Patil' }]);
  distributorOptions.mockReset().mockResolvedValue([{ id: 'd1', code: 'DST-000001', businessName: 'Krishna Agro' }]);
  fileOpen.mockClear();
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<CropResultsPage>', () => {
  it('lists the submissions with their columns; filters, Export and Clear use the query', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByRole('link', { name: 'Ganesh Pawar' })).closest('tr')!;
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'submittedAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(screen.getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    expect(within(row).getByText('Grapes')).toBeInTheDocument();
    expect(within(row).getByText('Grapes · North farm (01/06/2026)')).toBeInTheDocument();
    expect(within(row).getByText('Sachin Patil')).toBeInTheDocument();
    expect(within(row).getByText('Krishna Agro')).toBeInTheDocument();
    expect(within(row).getByText('Krishna Agro').nextElementSibling).toHaveTextContent('DST-000001 · Sr. FSC');
    expect(within(row).getByRole('button', { name: 'Open Crop result photo of Ganesh Pawar full size' })).toBeInTheDocument();
    expect(within(row).queryByText('Deleted by farmer')).not.toBeInTheDocument();
    const deleted = screen.getByRole('link', { name: 'Sunita More' }).closest('tr')!;
    expect(within(deleted).getByText('Drumstick')).toBeInTheDocument();
    expect(within(deleted).getByText('Other crop')).toBeInTheDocument();
    expect(within(deleted).getByText('Deleted by farmer')).toBeInTheDocument();

    // Crop filter: the options plus "Other crop".
    await waitFor(() => expect(within(screen.getByLabelText('Crop')).getByRole('option', { name: 'Grapes' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Crop'), 'OTHER');
    expect(lastQuery()).toMatchObject({ cropId: 'OTHER' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: 'Sachin Patil (OFF-000001)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Officer'), 'o1');
    expect(lastQuery()).toMatchObject({ officerId: 'o1' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Distributor')).getByRole('option', { name: 'Krishna Agro (DST-000001)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Distributor'), 'none');
    expect(lastQuery()).toMatchObject({ distributorId: 'none' });
    await user.selectOptions(screen.getByLabelText('Deleted by farmer'), 'only');
    expect(lastQuery()).toMatchObject({ deleted: 'only' });
    const submitted = screen.getByRole('group', { name: 'Submitted' });
    await user.type(within(submitted).getByLabelText('Submitted from'), '2026-12-01');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(api.export).toHaveBeenCalledWith(
      expect.objectContaining({
        cropId: 'OTHER',
        officerId: 'o1',
        distributorId: 'none',
        deleted: 'only',
        from: '2026-12-01',
        sortBy: 'submittedAt',
      }),
      'xlsx',
    );
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['cropId', 'officerId', 'distributorId', 'deleted', 'from']) expect(lastQuery()).not.toHaveProperty(k);
  });

  it('an inverted date range sends no request and disables Export', async () => {
    renderAt('/monitoring/crop-results?from=2026-12-10&to=2026-12-01');
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    expect(screen.getByRole('alert')).toHaveTextContent('Submitted: from must be on or before to');
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();
  });

  it('hides Export, Open and the Officer / Distributor / area filters without their permissions', async () => {
    perms = ['crop_results:list'];
    renderAt();
    await screen.findByText('Ganesh Pawar');
    // No farmers:view: the name is plain text.
    expect(screen.queryByRole('link', { name: 'Ganesh Pawar' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open crop result/ })).not.toBeInTheDocument();
    // No crop_results:view: the photos cannot be opened, so the thumbnail is a photo-count chip.
    expect(screen.queryByRole('button', { name: /^Open Crop result photo/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText('3 photos')).toBeInTheDocument();
    expect(screen.getByLabelText('1 photo')).toBeInTheDocument();
    expect(screen.queryByLabelText('Officer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Distributor')).not.toBeInTheDocument();
    expect(officerOptions).not.toHaveBeenCalled();
    expect(distributorOptions).not.toHaveBeenCalled();
  });

  it('Open (keyboard) shows the submission: photos, crop, products, description, farmer; Done closes it', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Ganesh Pawar');
    const open = screen.getByRole('button', { name: /^Open crop result Grapes of Ganesh Pawar/ });
    open.focus();
    await user.keyboard('{Enter}');
    const d = await screen.findByRole('dialog', { name: 'Crop result · Grapes' });
    expect(api.get).toHaveBeenCalledWith('cr1');
    expect(await within(d).findByText('Bunches are bigger this year')).toBeInTheDocument();
    const photos = within(d).getByRole('list', { name: 'Crop result photos' });
    expect(within(photos).getAllByRole('button')).toHaveLength(3);
    await user.click(within(photos).getByRole('button', { name: 'Open Crop result photo 2 of 3 full size' }));
    expect(fileOpen).toHaveBeenCalledWith('cr/b.jpg');
    expect(within(d).getByText('Thompson')).toBeInTheDocument();
    expect(within(d).getByText('North farm')).toBeInTheDocument();
    const products = within(d).getByRole('list', { name: 'SCT products used' });
    expect(within(products).getByText('Vedic Grow')).toBeInTheDocument();
    expect(within(products).getByText('Soil Charger')).toBeInTheDocument();
    expect(within(d).getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    expect(within(d).getByRole('link', { name: 'Distributor Krishna Agro (DST-000001)' })).toHaveAttribute(
      'href',
      '/profiles/distributors?search=DST-000001',
    );
    expect(within(d).queryByText(/Deleted by farmer on/)).not.toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('?open= shows an Other Crop submission deleted by the farmer; closing drops the parameter', async () => {
    const user = userEvent.setup();
    api.get.mockResolvedValue({
      ...other,
      photoKeys: ['cr/b.jpg'],
      products: [],
      description: null,
      plantationInfo: null,
    } satisfies CropResultDetail);
    const router = renderAt('/monitoring/crop-results?open=cr2');
    const d = await screen.findByRole('dialog', { name: 'Crop result · Drumstick' });
    expect(api.get).toHaveBeenCalledWith('cr2');
    expect(within(d).getByText(/Deleted by farmer on/)).toBeInTheDocument();
    expect(within(d).getByText('Other crop')).toBeInTheDocument();
    expect(within(d).queryByText('Plantation')).not.toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('?open= without crop_results:view shows a toast and opens nothing', async () => {
    perms = ['crop_results:list'];
    const router = renderAt('/monitoring/crop-results?open=cr1');
    await screen.findByText('Ganesh Pawar');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this crop result'));
    expect(api.get).not.toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('a 404 / 403 on the detail closes the dialog with a toast', async () => {
    api.get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Crop result not found.'));
    const router = renderAt('/monitoring/crop-results?open=gone');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Crop result not found.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(router.state.location.search).toBe(''));

    const user = userEvent.setup();
    api.get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    await user.click(screen.getByRole('button', { name: /^Open crop result Grapes/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this crop result'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
