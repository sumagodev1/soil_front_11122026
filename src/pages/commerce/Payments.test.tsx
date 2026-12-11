import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminPayment, AdminPaymentDetail, DistributorRef, PaymentModeSetting, PaymentSummary } from '@/api/commerce.api';
import type { Distributor } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const dist: DistributorRef = {
  id: 'd2',
  code: 'DST-000002',
  businessName: 'Haveli Agro',
  ownerName: 'Ravi Patil',
  tier: { id: 't2', name: 'Jr. FSC' },
  mobile: '9876500021',
};
const orderPayment: AdminPayment = {
  id: 'p1',
  kind: 'PRODUCT_ORDER',
  invoiceType: 'POI',
  invoiceId: 'inv1',
  billNo: 'POI/2026-27/000119',
  orderId: 'o1',
  orderNo: 'ORD-20261209-0001',
  saleId: null,
  saleNo: null,
  distributor: dist,
  payer: { type: 'DISTRIBUTOR', id: 'd2', code: 'DST-000002', name: 'Haveli Agro' },
  payee: { type: 'COMPANY', id: null, name: 'SCT Vedic Main Company' },
  mode: 'ONLINE',
  onlineType: 'UPI',
  transactionReference: 'UPI-REF-778',
  amount: 9400,
  status: 'PAID',
  recordedAt: '2026-12-09T05:00:00.000Z',
  recordedBy: { id: 'u5', name: 'Ravi Patil' },
  reversal: null,
};
const salePayment: AdminPayment = {
  ...orderPayment,
  id: 'p2',
  kind: 'FARMER_SALE',
  invoiceType: 'FSI',
  invoiceId: 'inv9',
  billNo: 'FSI/2026-27/000031',
  orderId: null,
  orderNo: null,
  saleId: 's1',
  saleNo: 'FS-20261208-0002',
  payer: { type: 'FARMER', id: 'f1', code: 'FRM-000010', name: 'Sita More' },
  payee: { type: 'DISTRIBUTOR', id: 'd2', name: 'Haveli Agro' },
  mode: 'CASH',
  onlineType: null,
  transactionReference: null,
  amount: 640,
  status: 'REVERSED',
  reversal: { reason: 'Farmer returned the goods', amount: 640, at: '2026-12-09T08:00:00.000Z', by: { id: 'u1', name: 'Super Admin' } },
};
const detail: AdminPaymentDetail = { ...orderPayment, orderStatus: 'INVOICED', invoiceState: 'ACTIVE', canReverse: true };
const reversedDetail: AdminPaymentDetail = { ...salePayment, orderStatus: null, invoiceState: 'ACTIVE', canReverse: false };
const summary: PaymentSummary = {
  count: 12,
  amount: 52000,
  byMode: { CASH: { count: 5, amount: 12000 }, UPI: { count: 6, amount: 30000 }, CARD: { count: 1, amount: 10000 } },
  reversed: { count: 1, amount: 640 },
};
const modes: PaymentModeSetting[] = [
  { mode: 'CASH', label: 'Cash', enabled: true, updatedAt: null, updatedBy: null },
  {
    mode: 'UPI',
    label: 'Online – UPI',
    enabled: true,
    updatedAt: '2026-12-01T05:00:00.000Z',
    updatedBy: { id: 'u1', name: 'Super Admin' },
  },
  { mode: 'CARD', label: 'Online – Card', enabled: false, updatedAt: null, updatedBy: null },
];
const distributors = [{ id: 'd2', code: 'DST-000002', businessName: 'Haveli Agro', accountStatus: 'ACTIVE' }] as unknown as Distributor[];

const list = vi.fn();
const summaryFn = vi.fn();
const get = vi.fn();
const reverse = vi.fn();
const exportPayments = vi.fn();
const modesList = vi.fn();
const modesSave = vi.fn();
vi.mock('@/api/commerce.api', async (orig) => ({
  ...(await orig<typeof import('@/api/commerce.api')>()),
  paymentsApi: {
    list: (...a: unknown[]) => list(...a),
    summary: (...a: unknown[]) => summaryFn(...a),
    get: (...a: unknown[]) => get(...a),
    reverse: (...a: unknown[]) => reverse(...a),
    export: (...a: unknown[]) => exportPayments(...a),
  },
  paymentModesApi: { list: () => modesList(), save: (...a: unknown[]) => modesSave(...a) },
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

const { PaymentsPage } = await import('./PaymentsPage');

function renderAt(url = '/commerce/payments') {
  const router = createMemoryRouter(
    [
      { path: '/commerce/payments', element: <PaymentsPage /> },
      { path: '/commerce/orders', element: <p>Orders page</p> },
      { path: '/commerce/invoices', element: <p>Invoices page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
const lastSummary = () => summaryFn.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [orderPayment, salePayment], meta });
  summaryFn.mockReset().mockResolvedValue(summary);
  get.mockReset().mockImplementation(async (id: string) => (id === 'p2' ? reversedDetail : detail));
  reverse.mockReset().mockResolvedValue({ ...detail, status: 'REVERSED', canReverse: false });
  exportPayments.mockReset().mockResolvedValue(undefined);
  modesList.mockReset().mockResolvedValue(modes);
  modesSave
    .mockReset()
    .mockImplementation(async (m: { mode: string; enabled: boolean }[]) =>
      modes.map((x) => ({ ...x, enabled: m.find((y) => y.mode === x.mode)!.enabled })),
    );
  distributorList.mockReset().mockResolvedValue({ data: distributors, meta: { page: 1, limit: 20, total: 1, totalPages: 1 } });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<PaymentsPage>', () => {
  it('shows the summary cards and the payment rows, newest first', async () => {
    renderAt();
    const row = (await screen.findByText('POI/2026-27/000119')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'recordedAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('POI')).toBeInTheDocument();
    expect(within(row).getByText('ORD-20261209-0001')).toBeInTheDocument();
    expect(within(row).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(row).getByText('Online – UPI')).toBeInTheDocument();
    expect(within(row).getByText('₹9,400.00')).toBeInTheDocument();
    expect(within(row).getByText('UPI-REF-778')).toBeInTheDocument();
    expect(within(row).getByText('Ravi Patil')).toBeInTheDocument();
    expect(within(row).getByText('Paid')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open payment POI/2026-27/000119' })).toBeInTheDocument();
    const sale = screen.getByText('FSI/2026-27/000031').closest('tr')!;
    expect(within(sale).getByText('FS-20261208-0002')).toBeInTheDocument();
    expect(within(sale).getByText('Cash')).toBeInTheDocument();
    expect(within(sale).getByText('Reversed')).toBeInTheDocument();

    const cards = screen.getByRole('region', { name: 'Payment summary' });
    const all = await within(cards).findByRole('group', { name: 'All payments' });
    await waitFor(() => expect(all).toHaveTextContent('₹52,000.00'));
    expect(all).toHaveTextContent('12 payments');
    expect(within(cards).getByRole('group', { name: 'Cash' })).toHaveTextContent('₹12,000.00');
    expect(within(cards).getByRole('group', { name: 'Online – UPI' })).toHaveTextContent('₹30,000.00');
    expect(within(cards).getByRole('group', { name: 'Online – Card' })).toHaveTextContent('1 payment');
    expect(within(cards).getByRole('group', { name: 'Reversed' })).toHaveTextContent('₹640.00');
    // No pending / due / outstanding figures.
    expect(screen.queryByText(/pending|outstanding|due/i)).not.toBeInTheDocument();
  });

  it('sends every filter to the list and the summary; Clear filters resets them', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('POI/2026-27/000119');
    await user.selectOptions(screen.getByLabelText('Invoice type'), 'FSI');
    await user.selectOptions(screen.getByLabelText('Payment mode'), 'UPI');
    await user.selectOptions(screen.getByLabelText('Status'), 'REVERSED');
    await user.click(screen.getByRole('combobox', { name: 'Distributor' }));
    await user.click(await screen.findByRole('option', { name: /Haveli Agro/ }));
    const dates = screen.getByRole('group', { name: 'Date' });
    await user.type(within(dates).getByLabelText('Date from'), '2026-12-01');
    await user.type(within(dates).getByLabelText('Date to'), '2026-12-09');
    await user.type(screen.getByLabelText('Search bill / order no, reference, distributor or farmer'), 'UPI-REF{Enter}');
    const expected = {
      invoiceType: 'FSI',
      mode: 'UPI',
      status: 'REVERSED',
      distributorId: 'd2',
      from: '2026-12-01',
      to: '2026-12-09',
      search: 'UPI-REF',
    };
    expect(lastQuery()).toMatchObject(expected);
    await waitFor(() => expect(lastSummary()).toEqual(expected));

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of Object.keys(expected)) expect(lastQuery()).not.toHaveProperty(k);
    await waitFor(() => expect(lastSummary()).toEqual({}));
  }, 15_000);

  it('an inverted date range: no list or summary request, Export disabled', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('POI/2026-27/000119');
    const dates = screen.getByRole('group', { name: 'Date' });
    await user.type(within(dates).getByLabelText('Date to'), '2026-12-01');
    const calls = list.mock.calls.length;
    const sCalls = summaryFn.mock.calls.length;
    await user.type(within(dates).getByLabelText('Date from'), '2026-12-05');
    expect(await screen.findByText('Date: from must be on or before to')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls);
    expect(summaryFn.mock.calls.length).toBe(sCalls);
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();
  });

  it('Export CSV / Excel with the filters (payments:export only)', async () => {
    const user = userEvent.setup();
    renderAt('/commerce/payments?mode=CASH');
    await screen.findByText('POI/2026-27/000119');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    await waitFor(() => expect(exportPayments).toHaveBeenCalledWith(expect.objectContaining({ mode: 'CASH' }), 'csv'));
    expect(toastSuccess).toHaveBeenCalledWith('Export downloaded');
  });

  it('with payments:list only: no Export, no distributor filter, no Open buttons; payment modes are read only', async () => {
    const user = userEvent.setup();
    perms = ['payments:list'];
    renderAt();
    await screen.findByText('POI/2026-27/000119');
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Distributor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open payment/ })).not.toBeInTheDocument();
    await user.click(screen.getByText('UPI-REF-778'));
    expect(get).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Payment modes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Payment modes' });
    const cash = await within(dialog).findByRole('switch', { name: 'Cash' });
    expect(cash).toBeDisabled();
    expect(cash).toHaveAttribute('aria-checked', 'true');
    expect(within(dialog).getByRole('switch', { name: 'Online – Card' })).toHaveAttribute('aria-checked', 'false');
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Changed .* by Super Admin/)).toBeInTheDocument();
  });

  it('Payment modes: at least one stays enabled; Save sends all three', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('POI/2026-27/000119');
    await user.click(screen.getByRole('button', { name: 'Payment modes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Payment modes' });
    const save = within(dialog).getByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    await user.click(await within(dialog).findByRole('switch', { name: 'Cash' }));
    await user.click(within(dialog).getByRole('switch', { name: 'Online – UPI' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('At least one payment mode must stay enabled.');
    expect(save).toBeDisabled();
    await user.click(within(dialog).getByRole('switch', { name: 'Online – Card' }));
    expect(within(dialog).queryByText('At least one payment mode must stay enabled.')).not.toBeInTheDocument();
    await user.click(save);
    await waitFor(() =>
      expect(modesSave).toHaveBeenCalledWith([
        { mode: 'CASH', enabled: false },
        { mode: 'UPI', enabled: false },
        { mode: 'CARD', enabled: true },
      ]),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Payment modes saved');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Payment modes: the server 422 message for modes is shown', async () => {
    const user = userEvent.setup();
    modesSave.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'body.modes', message: 'At least one payment mode must stay enabled.' },
      ]),
    );
    renderAt();
    await screen.findByText('POI/2026-27/000119');
    await user.click(screen.getByRole('button', { name: 'Payment modes' }));
    const dialog = await screen.findByRole('dialog', { name: 'Payment modes' });
    await user.click(await within(dialog).findByRole('switch', { name: 'Online – Card' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('At least one payment mode must stay enabled.')).toBeInTheDocument();
    expect(toastSuccess).not.toHaveBeenCalled();
  });

  it('the detail shows every field and links; Reverse Payment checks the reason and records it', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('POI/2026-27/000119');
    screen.getByRole('button', { name: 'Open payment POI/2026-27/000119' }).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'Payment · POI/2026-27/000119' });
    expect(get).toHaveBeenCalledWith('p1');
    expect(await within(dialog).findByText('Distributor order')).toBeInTheDocument();
    expect(within(dialog).getByText('Product Order Invoice (POI)')).toBeInTheDocument();
    expect(within(dialog).getByText('SCT Vedic Main Company')).toBeInTheDocument();
    expect(within(dialog).getByText('UPI-REF-778')).toBeInTheDocument();
    expect(within(dialog).getByText('₹9,400.00')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Reverse Payment' }));
    expect(
      within(dialog).getByText('Refunds are made outside the app. This records the reversal; the original payment is kept.'),
    ).toBeInTheDocument();
    const box = within(dialog).getByLabelText('Reason for reversal');
    await user.type(box, 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reversal' }));
    expect(within(dialog).getByText('Reason: at least 10 characters')).toBeInTheDocument();
    expect(reverse).not.toHaveBeenCalled();
    await user.clear(box);
    await user.type(box, '  Order rejected, refunded by bank  ');
    get.mockResolvedValue({
      ...detail,
      status: 'REVERSED',
      canReverse: false,
      reversal: {
        reason: 'Order rejected, refunded by bank',
        amount: 9400,
        at: '2026-12-10T05:00:00.000Z',
        by: { id: 'u1', name: 'Super Admin' },
      },
    });
    const listCalls = list.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reversal' }));
    await waitFor(() => expect(reverse).toHaveBeenCalledWith('p1', { reason: 'Order rejected, refunded by bank' }));
    expect(toastSuccess).toHaveBeenCalledWith('Payment reversal recorded');
    expect(await within(dialog).findByRole('region', { name: 'Reversal' })).toHaveTextContent('Order rejected, refunded by bank');
    expect(within(dialog).queryByRole('button', { name: 'Reverse Payment' })).not.toBeInTheDocument();
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(listCalls));

    await user.click(within(dialog).getByRole('link', { name: 'View order' }));
    expect(router.state.location.pathname).toBe('/commerce/orders');
    expect(router.state.location.search).toBe('?open=o1');
  }, 15_000);

  it('a second reversal (409) shows the message with Reload; a reversed payment shows its reversal', async () => {
    const user = userEvent.setup();
    reverse.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This payment is already reversed.'));
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open payment POI/2026-27/000119' }));
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000119/ });
    await user.click(await within(dialog).findByRole('button', { name: 'Reverse Payment' }));
    await user.type(within(dialog).getByLabelText('Reason for reversal'), 'Order rejected by supplier');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm reversal' }));
    expect(await within(dialog).findByText('This payment is already reversed.')).toBeInTheDocument();
    get.mockClear();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('p1'));
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    await user.click(screen.getByRole('button', { name: 'Open payment FSI/2026-27/000031' }));
    const sale = await screen.findByRole('dialog', { name: /FSI\/2026-27\/000031/ });
    const reversal = await within(sale).findByRole('region', { name: 'Reversal' });
    expect(reversal).toHaveTextContent('Farmer returned the goods');
    expect(reversal).toHaveTextContent('Super Admin');
    expect(within(sale).getByText('FS-20261208-0002')).toBeInTheDocument();
    expect(within(sale).queryByRole('button', { name: 'Reverse Payment' })).not.toBeInTheDocument();
    expect(within(sale).queryByRole('link', { name: 'View order' })).not.toBeInTheDocument();
    await user.click(within(sale).getByRole('link', { name: 'View invoice' }));
    expect(screen.getByText('Invoices page')).toBeInTheDocument();
  });

  it('without payments:approve or the invoice / order permissions: no Reverse and no links', async () => {
    const user = userEvent.setup();
    perms = ['payments:list', 'payments:view'];
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open payment POI/2026-27/000119' }));
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000119/ });
    await within(dialog).findByText('UPI-REF-778');
    expect(within(dialog).queryByRole('button', { name: 'Reverse Payment' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
  });

  it('?open=<paymentId> opens the payment and is removed on close', async () => {
    const user = userEvent.setup();
    const router = renderAt('/commerce/payments?open=p1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000119/ });
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(lastQuery()).not.toHaveProperty('open');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('');
  });
});
