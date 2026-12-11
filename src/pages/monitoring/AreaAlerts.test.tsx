import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AreaAlert, AreaAlertDetail, AreaAlertSale } from '@/api/monitoring.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const distA = { id: 'dA', code: 'DST-000001', businessName: 'Patil Agro', ownerName: 'Ramesh Patil', tier: { id: 't1', name: 'Dealer' } };
const distB = {
  id: 'dB',
  code: 'DST-000002',
  businessName: 'Shinde Krushi',
  ownerName: 'Vijay Shinde',
  tier: { id: 't1', name: 'Dealer' },
};
const saleA: AreaAlertSale = {
  saleId: 's1',
  saleNo: 'FS-20261209-0001',
  saleAt: '2026-12-09T06:00:00.000Z',
  amount: 9400,
  areaResult: 'OUTSIDE_AREA',
  distributor: distA,
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar' },
  village: { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune' },
  invoice: { id: 'i1', billNo: 'FSI-000101', state: 'ACTIVE' },
};
const saleB: AreaAlertSale = {
  ...saleA,
  saleId: 's2',
  saleNo: 'FS-20261201-0004',
  saleAt: '2026-12-01T06:00:00.000Z',
  amount: 1250.5,
  distributor: distB,
  farmer: { id: 'f2', code: 'FRM-000002', name: 'Sunita More' },
  village: { id: 'v2', name: 'Lonikand', path: 'Lonikand, Haveli, Pune' },
  invoice: { id: 'i2', billNo: 'FSI-000088', state: 'CANCELLED' },
};
const outside: AreaAlert = {
  id: 'a1',
  type: 'OUTSIDE_AREA',
  reviewStatus: 'NEW',
  remarks: null,
  reviewedAt: null,
  reviewedBy: null,
  createdAt: '2026-12-09T06:00:00.000Z',
  updatedAt: '2026-12-09T06:00:00.000Z',
  sale: saleA,
  areaAssignedTo: [{ id: 'dB', code: 'DST-000002', businessName: 'Shinde Krushi' }],
  relatedSale: null,
};
const cross: AreaAlert = {
  ...outside,
  id: 'a2',
  type: 'CROSS_AREA',
  reviewStatus: 'REVIEWED',
  remarks: 'Spoke to both',
  reviewedAt: '2026-12-09T10:00:00.000Z',
  reviewedBy: { id: 'u1', name: 'Super Admin' },
  relatedSale: saleB,
};
const outsideDetail: AreaAlertDetail = {
  ...outside,
  linkedAlerts: [{ id: 'a2', type: 'CROSS_AREA', reviewStatus: 'REVIEWED', saleNo: 'FS-20261209-0001', saleAt: saleA.saleAt }],
};
const crossDetail: AreaAlertDetail = {
  ...cross,
  linkedAlerts: [{ id: 'a1', type: 'OUTSIDE_AREA', reviewStatus: 'NEW', saleNo: 'FS-20261209-0001', saleAt: saleA.saleAt }],
};

const api = { counts: vi.fn(), list: vi.fn(), export: vi.fn(), get: vi.fn(), review: vi.fn() };
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  areaAlertsApi: Object.fromEntries(
    Object.keys(api).map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
const distributorOptions = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { options: (...a: unknown[]) => distributorOptions(...a) },
}));
const tierList = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (...a: unknown[]) => tierList(...a) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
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

const { AreaAlertsPage } = await import('./AreaAlertsPage');

function renderAt(url = '/monitoring/area-alerts') {
  const router = createMemoryRouter([{ path: '/monitoring/area-alerts', element: <AreaAlertsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.counts.mockResolvedValue({
    new: 4,
    reviewed: 6,
    byType: { OUTSIDE_AREA: { new: 3, total: 7 }, AREA_NOT_VERIFIED: { new: 1, total: 2 }, CROSS_AREA: { new: 0, total: 1 } },
  });
  api.list.mockResolvedValue({ data: [outside, cross], meta });
  api.export.mockResolvedValue(undefined);
  api.get.mockImplementation(async (id: string) => (id === 'a2' ? crossDetail : outsideDetail));
  distributorOptions.mockReset().mockResolvedValue([{ id: 'dA', code: 'DST-000001', businessName: 'Patil Agro' }]);
  tierList.mockReset().mockResolvedValue([{ id: 't1', code: 'DEALER', name: 'Dealer', sortOrder: 2 }]);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<AreaAlertsPage>', () => {
  it('lists the alerts (Cross-Area with both sales); chips, filters, Export and Clear use the query', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findAllByText('Ganesh Pawar'))[0]!.closest('tr')!;
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'saleAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('Outside Area')).toBeInTheDocument();
    expect(within(row).getByText('Patil Agro')).toBeInTheDocument();
    expect(within(row).getByText('Ramesh Patil · Dealer')).toBeInTheDocument();
    expect(within(row).getByText('Wagholi, Haveli, Pune')).toBeInTheDocument();
    expect(within(row).getByText('FSI-000101')).toBeInTheDocument();
    expect(within(row).getByText('₹9,400.00')).toBeInTheDocument();
    expect(within(row).getByText('New')).toBeInTheDocument();
    // "Area assigned to" lists the other Distributor.
    expect(within(row).getByText('Shinde Krushi')).toBeInTheDocument();

    const crossRow = screen.getByText('Cross-Area Sales', { selector: 'span.rounded-full' }).closest('tr')!;
    expect(within(crossRow).getByText('Patil Agro')).toBeInTheDocument();
    expect(within(crossRow).getAllByText('Shinde Krushi')).toHaveLength(2);
    expect(within(crossRow).getByText('FSI-000088')).toBeInTheDocument();
    expect(within(crossRow).getByText('₹1,250.50')).toBeInTheDocument();
    expect(within(crossRow).getByText('Sunita More')).toBeInTheDocument();
    expect(within(crossRow).getByText('Reviewed')).toBeInTheDocument();
    expect(within(crossRow).getByRole('button', { name: 'Open Cross-Area Sales alert for sale FS-20261209-0001' })).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Alert counts' });
    await user.click(await within(chips).findByRole('button', { name: /^New\s*4/ }));
    expect(lastQuery()).toMatchObject({ reviewStatus: 'NEW' });
    await user.click(within(chips).getByRole('button', { name: /^New\s*4/, pressed: true }));
    expect(lastQuery()).not.toHaveProperty('reviewStatus');
    await user.click(within(chips).getByRole('button', { name: /^Outside Area.*new \/ total.*3 \/ 7$/ }));
    expect(lastQuery()).toMatchObject({ type: 'OUTSIDE_AREA' });

    await user.click(within(screen.getByRole('group', { name: 'Alert type' })).getByRole('button', { name: 'Cross-Area Sales' }));
    expect(lastQuery()).toMatchObject({ type: 'OUTSIDE_AREA,CROSS_AREA' });
    await user.selectOptions(screen.getByLabelText('Review status'), 'REVIEWED');
    expect(lastQuery()).toMatchObject({ reviewStatus: 'REVIEWED' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Distributor')).getByRole('option', { name: 'Patil Agro (DST-000001)' })).toBeInTheDocument(),
    );
    // Every alert has a Distributor: no "None" choice.
    expect(within(screen.getByLabelText('Distributor')).queryByRole('option', { name: /None/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Distributor'), 'dA');
    expect(lastQuery()).toMatchObject({ distributorId: 'dA' });
    await waitFor(() => expect(within(screen.getByLabelText('Role')).getByRole('option', { name: 'Dealer' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Role'), 't1');
    expect(lastQuery()).toMatchObject({ tierId: 't1' });
    await user.type(within(screen.getByRole('group', { name: 'Sale date' })).getByLabelText('Sale date from'), '2026-12-01');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(api.export).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'OUTSIDE_AREA,CROSS_AREA',
        reviewStatus: 'REVIEWED',
        distributorId: 'dA',
        tierId: 't1',
        from: '2026-12-01',
        sortBy: 'saleAt',
      }),
      'xlsx',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['type', 'reviewStatus', 'distributorId', 'tierId', 'from']) expect(lastQuery()).not.toHaveProperty(k);
  });

  it('an inverted sale date range sends no request and disables Export', async () => {
    const user = userEvent.setup();
    renderAt('/monitoring/area-alerts?from=2026-12-10&to=2026-12-01');
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();
    await user.clear(within(screen.getByRole('group', { name: 'Sale date' })).getByLabelText('Sale date to'));
    await waitFor(() => expect(api.list).toHaveBeenCalled());
  });

  it('?open= shows the alert: sale, Open Sale, area assigned to; a linked alert opens in place', async () => {
    const user = userEvent.setup();
    const router = renderAt('/monitoring/area-alerts?open=a1');
    const d = await screen.findByRole('dialog', { name: 'Outside Area alert' });
    expect(await within(d).findByText('Reviewing never changes or cancels the sale.')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('a1');
    const sale = within(d).getByRole('region', { name: 'Sale' });
    expect(within(sale).getByRole('link', { name: 'Open sale FS-20261209-0001 (invoice FSI-000101)' })).toHaveAttribute(
      'href',
      '/commerce/invoices?open=i1',
    );
    expect(within(sale).getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    expect(within(sale).getByRole('link', { name: 'Patil Agro' })).toHaveAttribute('href', '/profiles/distributors?search=DST-000001');
    expect(within(sale).getByText('₹9,400.00')).toBeInTheDocument();
    expect(within(sale).getByText('Wagholi, Haveli, Pune')).toBeInTheDocument();
    const owners = within(d).getByRole('list', { name: 'Area assigned to' });
    expect(within(owners).getByRole('link', { name: 'Shinde Krushi' })).toBeInTheDocument();

    await user.click(within(d).getByRole('button', { name: 'Open Cross-Area Sales alert for sale FS-20261209-0001' }));
    const crossDialog = await screen.findByRole('dialog', { name: 'Cross-Area Sales alert' });
    expect(api.get).toHaveBeenLastCalledWith('a2');
    expect(within(crossDialog).getByRole('region', { name: 'Sale by Patil Agro' })).toBeInTheDocument();
    const earlier = within(crossDialog).getByRole('region', { name: 'Earlier sale by Shinde Krushi' });
    expect(within(earlier).getByText('FS-20261201-0004')).toBeInTheDocument();
    expect(within(earlier).getByText('Cancelled')).toBeInTheDocument();
    expect(within(crossDialog).getByLabelText('Admin remarks (optional)')).toHaveValue('Spoke to both');
    expect(within(crossDialog).getByText(/Reviewed .* by Super Admin/)).toBeInTheDocument();
    await user.click(within(crossDialog).getByRole('button', { name: 'Back to the first alert' }));
    expect(await screen.findByRole('dialog', { name: 'Outside Area alert' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('Review: saves status + remarks with expectedUpdatedAt, reloads the list; a 409 offers Reload', async () => {
    const user = userEvent.setup();
    api.review.mockResolvedValueOnce({
      ...outsideDetail,
      reviewStatus: 'REVIEWED',
      remarks: 'Checked with the dealer',
      reviewedAt: '2026-12-10T05:00:00.000Z',
      reviewedBy: { id: 'u1', name: 'Super Admin' },
      updatedAt: '2026-12-10T05:00:00.000Z',
    });
    renderAt();
    await screen.findAllByText('Ganesh Pawar');
    await user.click(screen.getByRole('button', { name: 'Open Outside Area alert for sale FS-20261209-0001' }));
    const d = await screen.findByRole('dialog', { name: 'Outside Area alert' });
    const save = await within(d).findByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.selectOptions(within(d).getByLabelText('Review status'), 'REVIEWED');
    await user.type(within(d).getByLabelText('Admin remarks (optional)'), '  Checked with the dealer ');
    expect(within(d).getByText('26/500 characters')).toBeInTheDocument();
    await user.click(save);
    expect(api.review).toHaveBeenCalledWith('a1', {
      reviewStatus: 'REVIEWED',
      remarks: 'Checked with the dealer',
      expectedUpdatedAt: '2026-12-09T06:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Alert marked reviewed.');
    expect(await within(d).findByText(/Reviewed .* by Super Admin/)).toBeInTheDocument();
    await waitFor(() => expect(api.counts).toHaveBeenCalledTimes(2));
    expect(api.list).toHaveBeenCalledTimes(2);

    api.review.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This alert was changed by someone else. Reload it and try again.'));
    await user.selectOptions(within(d).getByLabelText('Review status'), 'NEW');
    await user.click(within(d).getByRole('button', { name: 'Save' }));
    expect(api.review).toHaveBeenLastCalledWith('a1', {
      reviewStatus: 'NEW',
      remarks: 'Checked with the dealer',
      expectedUpdatedAt: '2026-12-10T05:00:00.000Z',
    });
    expect(await within(d).findByText('This alert was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('a 404 closes the dialog with the message', async () => {
    api.get.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'Area alert not found.'));
    const router = renderAt('/monitoring/area-alerts?open=zz');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Area alert not found.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('with area_alerts:list only: no Export, Open or filters needing other permissions; ?open= is refused', async () => {
    perms = ['area_alerts:list'];
    renderAt('/monitoring/area-alerts?open=a1');
    await screen.findAllByText('Ganesh Pawar');
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open / })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Distributor')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this alert'));
    expect(api.get).not.toHaveBeenCalled();
    expect(distributorOptions).not.toHaveBeenCalled();
    expect(tierList).not.toHaveBeenCalled();
  });

  it('with view but not approve the review is read-only; no farmer / invoice links without their permissions', async () => {
    perms = ['area_alerts:list', 'area_alerts:view'];
    api.get.mockResolvedValue(crossDetail);
    renderAt('/monitoring/area-alerts?open=a2');
    const d = await screen.findByRole('dialog', { name: 'Cross-Area Sales alert' });
    expect(await within(d).findByText('Spoke to both')).toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(d).queryByLabelText('Review status')).not.toBeInTheDocument();
    expect(within(d).queryByRole('link', { name: /Open sale/ })).not.toBeInTheDocument();
    expect(within(d).queryByRole('link', { name: 'Ganesh Pawar' })).not.toBeInTheDocument();
    expect(within(d).getByText('FSI-000101')).toBeInTheDocument();
  });
});
