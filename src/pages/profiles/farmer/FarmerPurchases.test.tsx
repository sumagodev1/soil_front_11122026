import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerPurchase } from '@/api/commerce.api';
import type { FarmerDetail } from '@/api/farmerManagement.api';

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

const purchase: FarmerPurchase = {
  invoiceId: 'i5',
  billNo: 'FSI/2026-27/000003',
  billDate: '2026-12-10T05:00:00.000Z',
  state: 'ACTIVE',
  saleId: 's1',
  saleNo: 'FS-20261210-0001',
  seller: { id: 'd2', code: 'DST-000002', businessName: 'Haveli Agro' },
  totalAmount: 1200,
  lineCount: 2,
  areaResult: 'OUTSIDE_AREA',
  paymentStatus: 'PAID',
};
const cancelled: FarmerPurchase = {
  ...purchase,
  invoiceId: 'i4',
  billNo: 'FSI/2026-27/000001',
  saleNo: 'FS-20261201-0001',
  state: 'CANCELLED',
  lineCount: 1,
  areaResult: 'WITHIN_AREA',
  paymentStatus: 'REVERSED',
};

const get = vi.fn();
const assignments = vi.fn();
const purchases = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
vi.mock('@/api/commerce.api', async (orig) => ({
  ...(await orig<typeof import('@/api/commerce.api')>()),
  farmerPurchasesApi: { list: (...a: unknown[]) => purchases(...a) },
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

const { FarmerDetailPage } = await import('./FarmerDetailPage');

function InvoicesStub() {
  const location = useLocation();
  return <p>Invoices page {location.search}</p>;
}
const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          { path: '/profiles/farmers/:id', element: <FarmerDetailPage /> },
          { path: '/commerce/invoices', element: <InvoicesStub /> },
        ],
        { initialEntries: [url] },
      )}
    />,
  );

describe('Farmer record: Purchases tab (step 17)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    purchases.mockReset().mockResolvedValue([purchase, cancelled]);
  });

  it('shows the tab with farmers:view and invoices:list; it loads only when chosen', async () => {
    const user = userEvent.setup();
    perms = ['farmers:view', 'invoices:list'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(purchases).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Purchases' }));
    expect(await screen.findByText('FSI/2026-27/000003')).toBeInTheDocument();
    expect(purchases).toHaveBeenCalledWith('f1');
  });

  it('hides the tab without invoices:list, without farmers:view, and for a deleted farmer', async () => {
    perms = ['farmers:view'];
    const first = renderAt('/profiles/farmers/f1?tab=purchases');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Purchases' })).not.toBeInTheDocument();
    first.unmount();

    perms = ['invoices:list', 'invoices:view'];
    const second = renderAt('/profiles/farmers/f1?tab=purchases');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Purchases' })).not.toBeInTheDocument();
    second.unmount();

    perms = 'all';
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=purchases');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Purchases' })).not.toBeInTheDocument();
    expect(purchases).not.toHaveBeenCalled();
  });

  it('lists the farmer’s invoices (cancelled included); a bill number opens it on the Invoices screen', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=purchases');
    const row = (await screen.findByText('FSI/2026-27/000003')).closest('tr')!;
    expect(screen.getByRole('tab', { name: 'Purchases', selected: true })).toBeInTheDocument();
    expect(within(row).getByText('FS-20261210-0001')).toBeInTheDocument();
    expect(within(row).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(row).getByText('₹1,200.00')).toBeInTheDocument();
    expect(within(row).getByText('2 items')).toBeInTheDocument();
    expect(within(row).getByText('Outside Area')).toBeInTheDocument();
    expect(within(row).getByText('Paid')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    const old = screen.getByText('FSI/2026-27/000001').closest('tr')!;
    expect(within(old).getByText('Cancelled')).toBeInTheDocument();
    expect(within(old).getByText('Reversed')).toBeInTheDocument();
    expect(within(old).getByText('1 item')).toBeInTheDocument();

    const link = within(row).getByRole('link', { name: 'Open invoice FSI/2026-27/000003' });
    expect(link).toHaveAttribute('href', '/commerce/invoices?open=i5');
    await user.click(link);
    expect(await screen.findByText('Invoices page ?open=i5')).toBeInTheDocument();
  });

  it('without invoices:view the bill numbers are plain text', async () => {
    perms = ['farmers:view', 'invoices:list'];
    renderAt('/profiles/farmers/f1?tab=purchases');
    await screen.findByText('FSI/2026-27/000003');
    expect(screen.queryByRole('link', { name: /Open invoice/ })).not.toBeInTheDocument();
  });

  it('shows the empty state, and a load error with Retry', async () => {
    const user = userEvent.setup();
    purchases.mockResolvedValueOnce([]);
    const first = renderAt('/profiles/farmers/f1?tab=purchases');
    expect(await screen.findByText('No purchases yet.')).toBeInTheDocument();
    first.unmount();

    purchases.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Server down'));
    renderAt('/profiles/farmers/f1?tab=purchases');
    expect(await screen.findByText('Server down')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry|Try again/ }));
    await waitFor(() => expect(screen.getByText('FSI/2026-27/000003')).toBeInTheDocument());
  });
});
