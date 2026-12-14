import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminOrder, AdminOrderDetail, DistributorRef } from '@/api/commerce.api';
import type { Tier } from '@/api/tiers.api';
import type { Distributor } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const buyer: DistributorRef = {
  id: 'd2',
  code: 'DST-000002',
  businessName: 'Haveli Agro',
  ownerName: 'Ravi Patil',
  tier: { id: 't2', name: 'Jr. FSC' },
  mobile: '9876500021',
};
const upstream: DistributorRef = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Wagholi Krushi',
  ownerName: 'Anil Jadhav',
  tier: { id: 't1', name: 'Sr. FSC' },
  mobile: '9876500020',
};
const companyOrder: AdminOrder = {
  id: 'o1',
  orderNo: 'ORD-20261209-0001',
  orderDate: '2026-12-09T05:00:00.000Z',
  status: 'SUBMITTED',
  buyer,
  buyerTierName: 'Jr. FSC',
  supplier: { type: 'COMPANY', distributor: null, name: 'SCT Vedic Main Company' },
  totalAmount: 9400,
  itemCount: 2,
  payment: { id: 'p1', mode: 'ONLINE', onlineType: 'UPI', amount: 9400, status: 'PAID' },
  invoice: null,
  division: { id: 'div1', name: 'Pune Division' },
  updatedAt: '2026-12-09T05:00:00.000Z',
};
const upstreamOrder: AdminOrder = {
  ...companyOrder,
  id: 'o2',
  orderNo: 'ORD-20261208-0004',
  status: 'INVOICED',
  supplier: { type: 'DISTRIBUTOR', distributor: upstream, name: 'Wagholi Krushi' },
  totalAmount: 1250.5,
  itemCount: 1,
  payment: { id: 'p2', mode: 'CASH', onlineType: null, amount: 1250.5, status: 'REVERSED' },
  invoice: { id: 'inv2', type: 'POI', billNo: 'POI/2026-27/000118', state: 'ACTIVE' },
};
const detail: AdminOrderDetail = {
  ...companyOrder,
  remarks: 'Deliver before Friday',
  lines: [
    { id: 'l1', productId: 'pr1', packId: 'pk1', productName: 'Bio Charge', unitPackSize: '1 L', quantity: 4, rate: 2100, amount: 8400 },
    { id: 'l2', productId: 'pr2', packId: 'pk2', productName: 'Soil Plus', unitPackSize: '5 kg', quantity: 1, rate: 1000, amount: 1000 },
  ],
  deliveryLocations: [
    {
      seq: 1,
      locationName: 'Main godown',
      village: { id: 'v1', name: 'Wagholi' },
      villagePath: 'Wagholi, Haveli, Pune, Pune Division',
      address: 'Gat 12, Nagar Road',
      contactPerson: 'Sunil',
      contactNumber: '9876500030',
      location: { latitude: 18.58, longitude: 73.98 },
      deliveryNote: 'Call before arriving',
    },
  ],
  payment: {
    id: 'p1',
    mode: 'ONLINE',
    onlineType: 'UPI',
    amount: 9400,
    status: 'PAID',
    transactionReference: 'UPI-REF-778',
    recordedAt: '2026-12-09T05:00:00.000Z',
    recordedBy: { id: 'u5', name: 'Ravi Patil' },
    reversal: null,
  },
  timeline: [
    { status: 'SUBMITTED', at: '2026-12-09T05:00:00.000Z', actorKind: 'BUYER', actor: { id: 'u5', name: 'Ravi Patil' }, note: null },
  ],
  rejectionReason: null,
  cancelReason: null,
  invoices: [],
  allowedActions: ['ACCEPT', 'REJECT'],
  viewOnlyReason: null,
};
const accepted: AdminOrderDetail = {
  ...detail,
  status: 'INVOICED',
  invoice: { id: 'inv1', type: 'POI', billNo: 'POI/2026-27/000119', state: 'ACTIVE' },
  invoices: [{ id: 'inv1', type: 'POI', billNo: 'POI/2026-27/000119', state: 'ACTIVE' }],
  allowedActions: [],
  updatedAt: '2026-12-10T05:00:00.000Z',
};
const viewOnly: AdminOrderDetail = {
  ...detail,
  id: 'o2',
  orderNo: 'ORD-20261208-0004',
  supplier: upstreamOrder.supplier,
  allowedActions: [],
  viewOnlyReason: 'Placed with an upstream Distributor – view only.',
};
const tiers = [
  { id: 't1', name: 'Sr. FSC', isActive: true },
  { id: 't2', name: 'Jr. FSC', isActive: true },
] as Tier[];
const distributors = [
  { id: 'd1', code: 'DST-000001', businessName: 'Wagholi Krushi', accountStatus: 'ACTIVE' },
  { id: 'd2', code: 'DST-000002', businessName: 'Haveli Agro', accountStatus: 'ACTIVE' },
] as unknown as Distributor[];

const list = vi.fn();
const counts = vi.fn();
const get = vi.fn();
const accept = vi.fn();
const reject = vi.fn();
const exportOrders = vi.fn();
vi.mock('@/api/commerce.api', async (orig) => ({
  ...(await orig<typeof import('@/api/commerce.api')>()),
  ordersApi: {
    list: (...a: unknown[]) => list(...a),
    counts: () => counts(),
    get: (...a: unknown[]) => get(...a),
    accept: (...a: unknown[]) => accept(...a),
    reject: (...a: unknown[]) => reject(...a),
    export: (...a: unknown[]) => exportOrders(...a),
  },
}));
const tierList = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (...a: unknown[]) => tierList(...a) },
}));
const locationOptions = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: (...a: unknown[]) => locationOptions(...a) },
}));
const distributorList = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { list: (...a: unknown[]) => distributorList(...a) },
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

const { OrdersPage } = await import('./OrdersPage');

function renderAt(url = '/commerce/orders') {
  const router = createMemoryRouter(
    [
      { path: '/commerce/orders', element: <OrdersPage /> },
      { path: '/commerce/invoices', element: <p>Invoices page</p> },
      { path: '/commerce/payments', element: <p>Payments page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [companyOrder, upstreamOrder], meta });
  counts.mockReset().mockResolvedValue({ companyToProcess: 3, submitted: 5, invoiced: 7, rejected: 1, cancelled: 2 });
  get.mockReset().mockImplementation(async (id: string) => (id === 'o2' ? viewOnly : detail));
  accept.mockReset().mockResolvedValue(accepted);
  reject.mockReset().mockResolvedValue({ ...detail, status: 'REJECTED', allowedActions: [] });
  exportOrders.mockReset().mockResolvedValue(undefined);
  tierList.mockReset().mockResolvedValue(tiers);
  locationOptions
    .mockReset()
    .mockImplementation(async (parentId: string) =>
      parentId === 'root'
        ? [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }]
        : [{ id: 'div1', name: 'Pune Division', level: 'DIVISION', code: null }],
    );
  distributorList.mockReset().mockResolvedValue({ data: distributors, meta: { page: 1, limit: 20, total: 2, totalPages: 1 } });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<OrdersPage>', () => {
  it('opens on the "to process" tab: Company orders newest first, the count badge, and the columns', async () => {
    renderAt();
    const row = (await screen.findByText('ORD-20261209-0001')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ tab: 'company', sortBy: 'orderDate', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(lastQuery()).not.toHaveProperty('status');
    const tab = screen.getByRole('tab', { name: /Orders to SCT Vedic \(to process\)/ });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(await within(tab).findByText('3')).toBeInTheDocument();
    // The status filter belongs to the All Orders tab.
    expect(screen.queryByRole('group', { name: 'Status' })).not.toBeInTheDocument();

    expect(within(row).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(row).getByText('DST-000002').parentElement).toHaveTextContent('DST-000002 · Jr. FSC');
    expect(within(row).getByText('SCT Vedic Main Company')).toBeInTheDocument();
    expect(within(row).getByText('₹9,400.00')).toBeInTheDocument();
    expect(within(row).getByText('2 items')).toBeInTheDocument();
    expect(within(row).getByText('Online – UPI')).toBeInTheDocument();
    expect(within(row).getByText('Submitted')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open order ORD-20261209-0001' })).toBeInTheDocument();

    const other = screen.getByText('ORD-20261208-0004').closest('tr')!;
    expect(within(other).getByText('Wagholi Krushi')).toBeInTheDocument();
    expect(within(other).getByText('Cash')).toBeInTheDocument();
    expect(within(other).getByText('Reversed')).toBeInTheDocument();
    expect(within(other).getByText('Invoiced')).toBeInTheDocument();
    expect(within(other).getByText('POI/2026-27/000118')).toBeInTheDocument();
  });

  it('All Orders: newest first, and every filter is sent; Clear filters keeps the tab', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('ORD-20261209-0001');
    await user.click(screen.getByRole('tab', { name: 'All Orders' }));
    expect(router.state.location.search).toBe('?tab=all');
    expect(lastQuery()).toMatchObject({ tab: 'all', sortBy: 'orderDate', sortOrder: 'desc' });

    const status = screen.getByRole('group', { name: 'Status' });
    await user.click(within(status).getByRole('button', { name: 'Submitted' }));
    await user.click(within(status).getByRole('button', { name: 'Rejected' }));
    expect(lastQuery()).toMatchObject({ status: 'SUBMITTED,REJECTED' });

    await user.selectOptions(screen.getByLabelText('Payment mode'), 'CARD');
    expect(lastQuery()).toMatchObject({ paymentMode: 'CARD' });
    await waitFor(() => expect(within(screen.getByLabelText('Buyer tier')).getByRole('option', { name: 'Jr. FSC' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Buyer tier'), 't2');
    expect(lastQuery()).toMatchObject({ tierId: 't2' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Delivery division')).getByRole('option', { name: 'Pune Division' })).toBeInTheDocument(),
    );
    expect(locationOptions).toHaveBeenCalledWith('s1', 'DIVISION');
    await user.selectOptions(screen.getByLabelText('Delivery division'), 'div1');
    expect(lastQuery()).toMatchObject({ divisionId: 'div1' });

    const buyerGroup = screen.getByRole('group', { name: 'Buyer' });
    await user.click(within(buyerGroup).getByRole('combobox', { name: 'Distributor' }));
    await user.click(await screen.findByRole('option', { name: /Haveli Agro/ }));
    expect(lastQuery()).toMatchObject({ buyerId: 'd2' });

    const supplierGroup = screen.getByRole('group', { name: 'Supplier' });
    await user.selectOptions(within(supplierGroup).getByLabelText('Supplier type'), 'COMPANY');
    expect(lastQuery()).toMatchObject({ supplierType: 'COMPANY' });
    await user.selectOptions(within(supplierGroup).getByLabelText('Supplier type'), 'DISTRIBUTOR');
    await user.click(within(supplierGroup).getByRole('combobox', { name: 'Distributor' }));
    await user.click(await screen.findByRole('option', { name: /Wagholi Krushi/ }));
    expect(lastQuery()).toMatchObject({ supplierType: 'DISTRIBUTOR', supplierId: 'd1' });

    const dates = screen.getByRole('group', { name: 'Order date' });
    await user.type(within(dates).getByLabelText('Order date from'), '2026-12-01');
    await user.type(within(dates).getByLabelText('Order date to'), '2026-12-09');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01', to: '2026-12-09' });

    await user.type(screen.getByLabelText('Search order ID, buyer, code or mobile'), 'Haveli{Enter}');
    expect(lastQuery()).toMatchObject({ search: 'Haveli', tab: 'all' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastQuery();
    expect(cleared).toMatchObject({ tab: 'all' });
    for (const k of ['status', 'paymentMode', 'tierId', 'divisionId', 'buyerId', 'supplierType', 'supplierId', 'from', 'to', 'search'])
      expect(cleared).not.toHaveProperty(k);

    // Back on the "to process" tab the All Orders filters are not sent.
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Cancelled' }));
    await user.click(screen.getByRole('tab', { name: /Orders to SCT Vedic/ }));
    expect(lastQuery()).toMatchObject({ tab: 'company', sortOrder: 'desc' });
    expect(lastQuery()).not.toHaveProperty('status');
    // Many interactions: a longer timeout for a loaded machine running the whole suite.
  }, 20_000);

  it('an inverted date range shows an error, sends no request and disables Export', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('ORD-20261209-0001');
    const dates = screen.getByRole('group', { name: 'Order date' });
    await user.type(within(dates).getByLabelText('Order date to'), '2026-12-01');
    const calls = list.mock.calls.length;
    await user.type(within(dates).getByLabelText('Order date from'), '2026-12-05');
    expect(await screen.findByText('Order date: from must be on or before to')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls);
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();
  });

  it('Export menu downloads CSV or Excel with the current tab and filters', async () => {
    const user = userEvent.setup();
    renderAt('/commerce/orders?tab=all&paymentMode=CASH');
    await screen.findByText('ORD-20261209-0001');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    await waitFor(() =>
      expect(exportOrders).toHaveBeenCalledWith(expect.objectContaining({ tab: 'all', paymentMode: 'CASH', sortOrder: 'desc' }), 'xlsx'),
    );
    expect(exportOrders.mock.calls[0]![0]).not.toHaveProperty('page');
    expect(toastSuccess).toHaveBeenCalledWith('Export downloaded');

    exportOrders.mockRejectedValueOnce(new ApiError(422, 'VALIDATION_ERROR', 'Too many rows to export (12000).'));
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Export failed: Too many rows to export (12000).'));
    expect(exportOrders).toHaveBeenLastCalledWith(expect.anything(), 'csv');
  });

  it('with orders:list only: no Export, no option filters, no Open buttons, rows do not open', async () => {
    const user = userEvent.setup();
    perms = ['orders:list'];
    renderAt();
    await screen.findByText('ORD-20261209-0001');
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Buyer tier')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Delivery division')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Distributor' })).not.toBeInTheDocument();
    expect(tierList).not.toHaveBeenCalled();
    expect(locationOptions).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Open order/ })).not.toBeInTheDocument();
    await user.click(screen.getByText('ORD-20261209-0001'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('the Open button (keyboard) shows the order: lines, no tax, delivery, payment, timeline, links', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('ORD-20261209-0001');
    screen.getByRole('button', { name: 'Open order ORD-20261209-0001' }).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Order ORD-20261209-0001' });
    expect(get).toHaveBeenCalledWith('o1');
    expect(await within(dialog).findByText('Bio Charge')).toBeInTheDocument();
    expect(within(dialog).getByText('₹8,400.00')).toBeInTheDocument();
    expect(within(dialog).getByText(/No tax/)).toBeInTheDocument();
    expect(within(dialog).getByText('Deliver before Friday')).toBeInTheDocument();
    expect(within(dialog).getByText('Delivery Note: Call before arriving')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Open Main godown on the map' })).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=18.58,73.98',
    );
    expect(within(dialog).getByText('UPI-REF-778')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: 'Order timeline' })).toHaveTextContent('Submitted');
    expect(within(dialog).getByText(/No invoice yet/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('link', { name: 'View payment' }));
    expect(router.state.location.pathname).toBe('/commerce/payments');
    expect(router.state.location.search).toBe('?open=p1');
  });

  it('Accept asks for confirmation, sends expectedUpdatedAt, reloads and shows the invoice link', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await user.click(await screen.findByText('ORD-20261209-0001'));
    const dialog = await screen.findByRole('dialog', { name: /ORD-20261209-0001/ });
    await user.click(await within(dialog).findByRole('button', { name: 'Accept' }));
    expect(within(dialog).getByText('Accept this order? The Product Order Invoice is generated at once.')).toBeInTheDocument();
    get.mockResolvedValue(accepted);
    const listCalls = list.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Confirm accept' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith('o1', { expectedUpdatedAt: '2026-12-09T05:00:00.000Z' }));
    expect(toastSuccess).toHaveBeenCalledWith('Order ORD-20261209-0001 accepted. Invoice POI/2026-27/000119 generated.');
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(listCalls));
    expect(within(dialog).queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    await user.click(await within(dialog).findByRole('link', { name: 'View invoice POI/2026-27/000119' }));
    expect(router.state.location.pathname).toBe('/commerce/invoices');
    expect(router.state.location.search).toBe('?open=inv1');
  });

  it('Reject checks 10–250 characters and sends the trimmed reason; a 409 offers Reload', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByText('ORD-20261209-0001'));
    const dialog = await screen.findByRole('dialog', { name: /ORD-20261209-0001/ });
    await user.click(await within(dialog).findByRole('button', { name: 'Reject' }));
    const box = within(dialog).getByLabelText('Reason for rejection');
    expect(box).toHaveAttribute('maxLength', '250');
    await user.type(box, ' too short ');
    expect(within(dialog).getByText(/11\/250 characters/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reject' }));
    expect(within(dialog).getByText('Reason: at least 10 characters')).toBeInTheDocument();
    expect(reject).not.toHaveBeenCalled();

    await user.clear(box);
    await user.type(box, '  Stock not available this month  ');
    reject.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The order was changed by someone else. Reload and try again.'));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() =>
      expect(reject).toHaveBeenCalledWith('o1', {
        reason: 'Stock not available this month',
        expectedUpdatedAt: '2026-12-09T05:00:00.000Z',
      }),
    );
    expect(await within(dialog).findByText('The order was changed by someone else. Reload and try again.')).toBeInTheDocument();
    get.mockClear();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('o1'));
    expect(within(dialog).queryByLabelText('Reason for rejection')).not.toBeInTheDocument();

    await user.click(await within(dialog).findByRole('button', { name: 'Reject' }));
    await user.type(within(dialog).getByLabelText('Reason for rejection'), 'Stock not available this month');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reject' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Order ORD-20261209-0001 rejected'));
  }, 15_000);

  it('an upstream order without the override is view only', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open order ORD-20261208-0004' }));
    const dialog = await screen.findByRole('dialog', { name: /ORD-20261208-0004/ });
    expect(await within(dialog).findByText('Placed with an upstream Distributor – view only.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });

  it('?open=<orderId> opens the order and is removed on close; without orders:view a toast says so', async () => {
    const user = userEvent.setup();
    const router = renderAt('/commerce/orders?open=o1');
    const dialog = await screen.findByRole('dialog', { name: /ORD-20261209-0001/ });
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(lastQuery()).not.toHaveProperty('open');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('?open= without orders:view: no dialog, a toast, the parameter is removed', async () => {
    perms = ['orders:list'];
    const router = renderAt('/commerce/orders?open=o1');
    await screen.findByText('ORD-20261209-0001');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this order'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('a 403 on load closes the dialog with a toast', async () => {
    const user = userEvent.setup();
    get.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open order ORD-20261209-0001' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this order'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
