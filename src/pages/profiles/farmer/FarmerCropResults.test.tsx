import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerDetail } from '@/api/farmerManagement.api';
import type { CropResult, CropResultDetail } from '@/api/monitoring.api';
import type { FarmerUsageTabProps } from './FarmerUsageTab';

const farmer = {
  id: 'f1',
  code: 'FRM-000001',
  mobile: '9876500002',
  status: 'ACTIVE',
  statusReason: null,
  loginEnabled: true,
  userId: 'u1',
  user: { id: 'u1', username: 'ganesh', name: 'Ganesh Pawar' },
  createdAt: '2026-12-01T05:00:00.000Z',
  updatedAt: '2026-12-05T05:00:00.000Z',
  deletedAt: null,
  name: 'Ganesh Pawar',
  firstName: 'Ganesh',
  lastName: 'Pawar',
  dateOfBirth: null,
  villageId: 'v1',
  village: { id: 'v1', name: 'Wagholi', code: null },
  villagePath: 'Wagholi, Haveli, Pune, Maharashtra',
  officerId: null,
  officer: null,
  distributorId: null,
  distributor: null,
  farmLatitude: null,
  farmLongitude: null,
  source: 'APP',
  photoKey: null,
  whatsappConfirmed: false,
  whatsappConfirmedAt: null,
  address: null,
  farmAddress: null,
  consentAt: null,
  language: 'mr',
  isNew: false,
  lastLoginAt: null,
} as FarmerDetail;

const ref = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const grape: CropResult = {
  id: 'cr1',
  submittedAt: '2026-12-09T05:30:00.000Z',
  farmer: ref,
  officer: null,
  distributor: null,
  crop: { id: 'c1', name: 'Grapes' },
  otherCropName: null,
  plantation: { id: 'p1', label: 'Grapes · North farm (01/06/2026)' },
  photoCount: 3,
  thumbnailKey: 'cr/a.jpg',
  productCount: 2,
  deletedByFarmerAt: null,
};
const deleted: CropResult = {
  ...grape,
  id: 'cr2',
  crop: null,
  otherCropName: 'Drumstick',
  plantation: null,
  photoCount: 1,
  productCount: 0,
  deletedByFarmerAt: '2026-12-09T09:00:00.000Z',
};
const detail: CropResultDetail = {
  ...grape,
  photoKeys: ['cr/a.jpg', 'cr/b.jpg', 'cr/c.jpg'],
  products: [{ id: 'pr1', name: 'Vedic Grow' }],
  description: 'Bunches are bigger this year',
  plantationInfo: { id: 'p1', cropName: 'Grapes', variety: null, farmName: 'North farm', plantationDate: '2026-06-01' },
};

const get = vi.fn();
const assignments = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
const forFarmer = vi.fn();
const cropGet = vi.fn();
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  cropResultsApi: { forFarmer: (...a: unknown[]) => forFarmer(...a), get: (...a: unknown[]) => cropGet(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:photo'), open: vi.fn(async () => undefined) },
}));
// The Usage tab belongs to the other engineer: a stand-in with the fixed props.
vi.mock('./FarmerUsageTab', () => ({
  FarmerUsageTab: ({ farmerId }: FarmerUsageTabProps) => <p>Usage of {farmerId}</p>,
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
const toastError = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a), info: vi.fn() },
}));

const { FarmerDetailPage } = await import('./FarmerDetailPage');

const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/profiles/farmers/:id', element: <FarmerDetailPage /> }], { initialEntries: [url] })}
    />,
  );

describe('Farmer record: Crop results and Usage tabs (step 19)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    forFarmer.mockReset().mockResolvedValue([grape, deleted]);
    cropGet.mockReset().mockResolvedValue(detail);
    toastError.mockReset();
  });

  it('shows Crop results after Visits and Usage after Purchases with their permissions; no later-steps note', async () => {
    perms = ['farmers:view', 'farm_visits:list', 'crop_results:list', 'invoices:list', 'farmer_ranking:list'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs.indexOf('Crop results')).toBe(tabs.indexOf('Visits') + 1);
    expect(tabs.indexOf('Purchases')).toBe(tabs.indexOf('Crop results') + 1);
    expect(tabs.indexOf('Usage')).toBe(tabs.indexOf('Purchases') + 1);
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
    expect(forFarmer).not.toHaveBeenCalled();
  });

  it('hides the tabs without their permissions, without farmers:view, and for a deleted farmer', async () => {
    perms = ['farmers:view'];
    const first = renderAt('/profiles/farmers/f1?tab=crop-results');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Crop results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Usage' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Profile', selected: true })).toBeInTheDocument();
    first.unmount();

    perms = ['crop_results:list', 'farmer_ranking:list'];
    const second = renderAt('/profiles/farmers/f1?tab=usage');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Crop results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Usage' })).not.toBeInTheDocument();
    second.unmount();

    perms = 'all';
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=crop-results');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Crop results' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Usage' })).not.toBeInTheDocument();
    expect(forFarmer).not.toHaveBeenCalled();
  });

  it('lists the submissions incl. deleted ones and opens one with crop_results:view', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=crop-results');
    const row = (await screen.findByText('Grapes · North farm (01/06/2026)')).closest('tr')!;
    expect(forFarmer).toHaveBeenCalledWith('f1');
    expect(screen.getByRole('tab', { name: 'Crop results', selected: true })).toBeInTheDocument();
    expect(within(row).getByText('Grapes')).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    const other = screen.getByText('Drumstick').closest('tr')!;
    expect(within(other).getByText('Deleted by farmer')).toBeInTheDocument();
    // The farmer's own record: no farmer column.
    expect(within(row).queryByText('FRM-000001', { exact: false })).not.toBeInTheDocument();

    await user.click(within(row).getByRole('button', { name: /^Open crop result Grapes/ }));
    const d = await screen.findByRole('dialog', { name: 'Crop result · Grapes' });
    expect(cropGet).toHaveBeenCalledWith('cr1');
    expect(await within(d).findByText('Bunches are bigger this year')).toBeInTheDocument();
    expect(within(d).getByText('Vedic Grow')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('without crop_results:view the rows do not open; a load error offers Retry; the Usage tab renders', async () => {
    const user = userEvent.setup();
    perms = ['farmers:view', 'crop_results:list', 'farmer_ranking:list'];
    forFarmer.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Server error'));
    renderAt('/profiles/farmers/f1?tab=crop-results');
    expect(await screen.findByText('Server error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Drumstick');
    expect(screen.queryByRole('button', { name: /^Open crop result/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Usage' }));
    expect(await screen.findByText('Usage of f1')).toBeInTheDocument();
  });

  it('shows "No crop results" when there are none', async () => {
    forFarmer.mockResolvedValue([]);
    renderAt('/profiles/farmers/f1?tab=crop-results');
    expect(await screen.findByText('No crop results')).toBeInTheDocument();
  });
});
