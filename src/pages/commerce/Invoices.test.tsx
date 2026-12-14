import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminInvoice, AdminInvoiceDetail, InvoiceDocument } from '@/api/commerce.api';
import type { Tier } from '@/api/tiers.api';
import { chooseValue, optionLabels } from '@/test/select';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
const buyer = {
  id: 'd2',
  code: 'DST-000002',
  businessName: 'Haveli Agro',
  ownerName: 'Sunil Jadhav',
  tier: { id: 't2', name: 'Jr. FSC' },
  mobile: '9876500021',
};
const supplier = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Wagholi Krushi',
  ownerName: 'Ramesh Patil',
  tier: { id: 't1', name: 'Sr. FSC' },
  mobile: '9876500020',
};

const poiDoc: InvoiceDocument = {
  type: 'POI',
  title: 'PRODUCT ORDER INVOICE – Distributor Purchase Invoice',
  billNo: 'POI/2026-27/000118',
  billDateTime: '2026-12-10T05:00:00.000Z',
  orderNo: 'ORD-20261210-0007',
  farmerSaleNo: null,
  company: {
    name: 'SCT Vedic Main Company',
    address: 'Pune',
    gstin: null,
    supportPhone: '1800000000',
    helplineHours: '9–6',
    logoUrl: null,
  },
  seller: {
    type: 'DISTRIBUTOR',
    firmName: 'Wagholi Krushi',
    name: 'Ramesh Patil',
    role: 'Sr. FSC',
    mobile: '9876500020',
    licenseNumber: 'LIC-1',
    gstNumber: '27ABCDE1234F1Z5',
  },
  buyer: {
    type: 'DISTRIBUTOR',
    firmName: 'Haveli Agro',
    name: 'Sunil Jadhav',
    role: 'Jr. FSC',
    mobile: '9876500021',
    licenseNumber: 'LIC-2',
  },
  soldTo: null,
  lines: [{ productName: 'Vedic Grow', quantity: 4, unitPackSize: '1 L', rate: 2350, amount: 9400 }],
  totalAmount: 9400,
  deliveryLocations: [
    {
      seq: 1,
      locationName: 'Main godown',
      village: 'Wagholi',
      address: 'Gat 12',
      contactPerson: 'Sunil',
      contactNumber: '9876500021',
      deliveryNote: 'Call before',
    },
  ],
  payment: { mode: 'ONLINE', onlineType: 'UPI', amountPaid: 9400, transactionReference: 'UPIREF12345', status: 'PAID' },
  footer: { signatory: 'Accounts', terms: 'Goods once sold are not returned.', contact: '1800000000 (9–6)' },
  reissueOf: null,
};

const poiRow: AdminInvoice = {
  id: 'i1',
  type: 'POI',
  billNo: 'POI/2026-27/000118',
  billDate: '2026-12-10T05:00:00.000Z',
  state: 'ACTIVE',
  seller: { type: 'DISTRIBUTOR', distributor: supplier, name: 'Wagholi Krushi' },
  buyer,
  farmer: null,
  orderId: 'o1',
  orderNo: 'ORD-20261210-0007',
  saleId: null,
  saleNo: null,
  totalAmount: 9400,
  payment: { id: 'p1', mode: 'ONLINE', onlineType: 'UPI', amount: 9400, status: 'PAID' },
  areaResult: null,
  reissuedFrom: null,
  reissuedTo: null,
};
const fsiRow: AdminInvoice = {
  ...poiRow,
  id: 'i5',
  type: 'FSI',
  billNo: 'FSI/2026-27/000003',
  seller: { type: 'DISTRIBUTOR', distributor: buyer, name: 'Haveli Agro' },
  buyer: null,
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', village: 'Wagholi' },
  orderId: null,
  orderNo: null,
  saleId: 's1',
  saleNo: 'FS-20261210-0001',
  totalAmount: 1200,
  payment: { id: 'p5', mode: 'CASH', onlineType: null, amount: 1200, status: 'REVERSED' },
  areaResult: 'OUTSIDE_AREA',
};
const poiDetail: AdminInvoiceDetail = {
  ...poiRow,
  document: poiDoc,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  createdAt: '2026-12-10T05:00:00.000Z',
  canCancelReissue: true,
};
const reissuedDetail: AdminInvoiceDetail = {
  ...poiDetail,
  id: 'i2',
  billNo: 'POI/2026-27/000119',
  document: { ...poiDoc, billNo: 'POI/2026-27/000119', reissueOf: 'POI/2026-27/000118' },
  reissuedFrom: { id: 'i1', billNo: 'POI/2026-27/000118' },
};
const cancelledDetail: AdminInvoiceDetail = {
  ...poiDetail,
  state: 'CANCELLED',
  cancelledAt: '2026-12-10T06:00:00.000Z',
  cancelledBy: { id: 'u1', name: 'Super Admin' },
  cancelReason: 'Wrong buyer licence number',
  reissuedTo: { id: 'i2', billNo: 'POI/2026-27/000119' },
  canCancelReissue: false,
};
const tiers = [
  { id: 't1', name: 'Sr. FSC', isActive: true },
  { id: 't2', name: 'Jr. FSC', isActive: true },
] as Tier[];

const list = vi.fn();
const get = vi.fn();
const documentFn = vi.fn();
const exportFn = vi.fn();
const cancelReissue = vi.fn();
vi.mock('@/api/commerce.api', async (orig) => ({
  ...(await orig<typeof import('@/api/commerce.api')>()),
  invoicesApi: {
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    document: (...a: unknown[]) => documentFn(...a),
    export: (...a: unknown[]) => exportFn(...a),
    cancelReissue: (...a: unknown[]) => cancelReissue(...a),
  },
}));
const tierList = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (...a: unknown[]) => tierList(...a) },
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

const { InvoicesPage } = await import('./InvoicesPage');

function renderAt(url = '/commerce/invoices') {
  const router = createMemoryRouter(
    [
      { path: '/commerce/invoices', element: <InvoicesPage /> },
      { path: '/commerce/orders', element: <p>Orders page</p> },
      { path: '/commerce/payments', element: <p>Payments page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

const printWin = { focus: vi.fn(), print: vi.fn(), addEventListener: vi.fn(), document: { readyState: 'loading' }, location: { href: '' } };
const openSpy = vi.fn();
const createUrl = vi.fn(() => 'blob:invoice');
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;
const realShare = navigator.share;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockImplementation(async (q: Record<string, unknown>) => ({ data: q.type === 'FSI' ? [fsiRow] : [poiRow], meta }));
  get.mockReset().mockImplementation(async (id: string) => (id === 'i2' ? reissuedDetail : poiDetail));
  documentFn.mockReset().mockResolvedValue('<!DOCTYPE html><html><body>POI</body></html>');
  exportFn.mockReset().mockResolvedValue(undefined);
  cancelReissue.mockReset().mockResolvedValue({ cancelled: cancelledDetail, reissued: reissuedDetail });
  tierList.mockReset().mockResolvedValue(tiers);
  distributorList.mockReset().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  toastSuccess.mockReset();
  toastError.mockReset();
  printWin.addEventListener.mockReset();
  printWin.print.mockReset();
  openSpy.mockReset().mockReturnValue(printWin);
  createUrl.mockClear();
  window.open = openSpy as unknown as typeof window.open;
  URL.createObjectURL = createUrl;
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(navigator, 'share', { value: undefined, configurable: true, writable: true });
});
afterEach(() => {
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
  Object.defineProperty(navigator, 'share', { value: realShare, configurable: true, writable: true });
});

describe('<InvoicesPage>', () => {
  it('lists Product Order Invoices first (newest bill first) with seller, buyer, total, payment and state', async () => {
    renderAt();
    const row = (await screen.findByText('POI/2026-27/000118')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'POI', sortBy: 'billDate', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(screen.getByRole('tab', { name: 'Product Order Invoices', selected: true })).toBeInTheDocument();
    expect(within(row).getByText('ORD-20261210-0007')).toBeInTheDocument();
    expect(within(row).getByText('Wagholi Krushi')).toBeInTheDocument();
    expect(within(row).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(row).getByText('₹9,400.00')).toBeInTheDocument();
    expect(within(row).getByText('Paid')).toBeInTheDocument();
    expect(within(row).getByText('Online – UPI')).toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open invoice POI/2026-27/000118' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Area result' })).not.toBeInTheDocument();
  });

  it('switches to Farmer Sales Invoices (farmer and area result columns) and clears the POI-only filters', async () => {
    const user = userEvent.setup();
    const router = renderAt('/commerce/invoices?supplierType=COMPANY');
    await screen.findByText('POI/2026-27/000118');
    expect(lastQuery()).toMatchObject({ type: 'POI', supplierType: 'COMPANY' });
    await user.click(screen.getByRole('tab', { name: 'Farmer Sales Invoices' }));
    const row = (await screen.findByText('FSI/2026-27/000003')).closest('tr')!;
    expect(lastQuery()).toMatchObject({ type: 'FSI' });
    expect(lastQuery()).not.toHaveProperty('supplierType');
    expect(router.state.location.search).toBe('?type=FSI');
    expect(within(row).getByText('Ganesh Pawar')).toBeInTheDocument();
    expect(within(row).getByText('Outside Area')).toBeInTheDocument();
    expect(within(row).getByText('Reversed')).toBeInTheDocument();
    expect(within(row).getByText('Cash')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Area result' })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Supplier' })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: 'Area result' }), 'AREA_NOT_VERIFIED');
    expect(lastQuery()).toMatchObject({ type: 'FSI', areaResult: 'AREA_NOT_VERIFIED' });
  });

  it('sends the filters, refuses an inverted date range, and exports CSV / Excel with the same filters', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('POI/2026-27/000118');
    await user.selectOptions(screen.getByRole('combobox', { name: 'Payment mode' }), 'CARD');
    expect(lastQuery()).toMatchObject({ paymentMode: 'CARD' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'State' }), 'CANCELLED');
    expect(lastQuery()).toMatchObject({ paymentMode: 'CARD', state: 'CANCELLED' });
    await waitFor(() => expect(optionLabels(screen.getByRole('combobox', { name: "Buyer's tier" }))).toContain('Jr. FSC'));
    chooseValue(screen.getByRole('combobox', { name: "Buyer's tier" }), 't2');
    expect(lastQuery()).toMatchObject({ tierId: 't2' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Supplier' }), 'COMPANY');
    expect(lastQuery()).toMatchObject({ supplierType: 'COMPANY' });

    await user.click(screen.getByRole('button', { name: 'Export Excel' }));
    expect(exportFn).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'POI', paymentMode: 'CARD', state: 'CANCELLED', tierId: 't2', supplierType: 'COMPANY' }),
      'xlsx',
    );
    await user.click(screen.getByRole('button', { name: 'Export CSV' }));
    expect(exportFn).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'POI' }), 'csv');

    const calls = list.mock.calls.length;
    const range = screen.getByRole('group', { name: 'Bill date' });
    const [from, to] = within(range).getAllByDisplayValue('') as HTMLInputElement[];
    await user.type(from!, '2026-12-10');
    await user.type(to!, '2026-12-01');
    expect(await screen.findByText('Bill date: from must be on or before to')).toBeInTheDocument();
    expect(screen.getByText('Check the dates')).toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThanOrEqual(calls);
    expect(lastQuery()).not.toMatchObject({ from: '2026-12-10', to: '2026-12-01' });
    expect(screen.getByRole('button', { name: 'Export CSV' })).toBeDisabled();
  });

  it('hides Export without invoices:export and Open without invoices:view; ?open= without :view is refused', async () => {
    perms = ['invoices:list'];
    const router = renderAt('/commerce/invoices?open=i1');
    await screen.findByText('POI/2026-27/000118');
    expect(screen.queryByRole('button', { name: 'Export CSV' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open invoice/ })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this invoice'));
    expect(get).not.toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('<InvoiceDetailModal>', () => {
  it('opens from ?open= and shows the snapshot: parties (GST only when entered), lines, total, delivery, payment, footer and links', async () => {
    const user = userEvent.setup();
    const router = renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: 'Product Order Invoice POI/2026-27/000118' });
    expect(get).toHaveBeenCalledWith('i1');
    const preview = await within(dialog).findByRole('article', { name: 'Invoice POI/2026-27/000118' });
    expect(within(preview).getByText(poiDoc.title)).toBeInTheDocument();
    const seller = within(preview).getByRole('region', { name: 'Seller' });
    expect(within(seller).getByText('27ABCDE1234F1Z5')).toBeInTheDocument();
    const buyerBlock = within(preview).getByRole('region', { name: 'Buyer' });
    expect(within(buyerBlock).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(buyerBlock).queryByText('GST No.')).not.toBeInTheDocument();
    expect(within(preview).getByText('Vedic Grow')).toBeInTheDocument();
    expect(within(preview).getByTestId('invoice-total')).toHaveTextContent('₹9,400.00');
    expect(within(preview).getByRole('region', { name: 'Delivery locations' })).toHaveTextContent('Main godown');
    expect(within(preview).getByRole('region', { name: 'Payment' })).toHaveTextContent('Online – UPI');
    expect(within(preview).getByText('UPIREF12345')).toBeInTheDocument();
    expect(within(preview).getByText('Goods once sold are not returned.')).toBeInTheDocument();
    expect(within(preview).queryByText(/tax/i)).not.toBeInTheDocument();

    const related = within(dialog).getByRole('navigation', { name: 'Related records' });
    expect(within(related).getByRole('link', { name: 'View payment' })).toHaveAttribute('href', '/commerce/payments?open=p1');
    await user.click(within(related).getByRole('link', { name: 'View order ORD-20261210-0007' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/commerce/orders'));
    expect(router.state.location.search).toBe('?open=o1');
  });

  it('hides the order / payment links without their :list and :view', async () => {
    perms = ['invoices:list', 'invoices:view', 'orders:list'];
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: 'Product Order Invoice POI/2026-27/000118' });
    await within(dialog).findByRole('article');
    expect(within(dialog).queryByRole('link', { name: /View order/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'View payment' })).not.toBeInTheDocument();
    // canCancelReissue comes from the server.
    expect(within(dialog).getByRole('button', { name: 'Cancel & Reissue' })).toBeInTheDocument();
  });

  it('prints the server document in a new window; a failure shows the error and Retry; Download saves <billNo>.html', async () => {
    const user = userEvent.setup();
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000118/ });
    await within(dialog).findByRole('article');

    documentFn.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Server down'));
    await user.click(within(dialog).getByRole('button', { name: 'Print / Save as PDF' }));
    expect(await within(dialog).findByText('Server down')).toBeInTheDocument();
    expect(openSpy).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('blob:invoice', '_blank'));
    expect(documentFn).toHaveBeenCalledWith('i1');
    expect(printWin.addEventListener).toHaveBeenCalledWith('load', expect.any(Function), { once: true });
    (printWin.addEventListener.mock.calls[0]![1] as () => void)();
    expect(printWin.print).toHaveBeenCalled();
    expect(within(dialog).queryByText('Server down')).not.toBeInTheDocument();

    // A blocked pop-up is reported.
    openSpy.mockReturnValueOnce(null);
    await user.click(within(dialog).getByRole('button', { name: 'Print / Save as PDF' }));
    expect(await within(dialog).findByText(/blocked the print window/)).toBeInTheDocument();

    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    let downloaded = '';
    click.mockImplementation(function (this: HTMLAnchorElement) {
      downloaded = this.download;
    });
    await user.click(within(dialog).getByRole('button', { name: 'Download' }));
    await waitFor(() => expect(downloaded).toBe('POI-2026-27-000118.html'));
    click.mockRestore();
  });

  it('shares a short text (no payment reference) through WhatsApp Web / email, or the system share sheet', async () => {
    const user = userEvent.setup();
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000118/ });
    await within(dialog).findByRole('article');
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    const group = within(dialog).getByRole('group', { name: 'Share invoice' });
    const wa = within(group).getByRole('link', { name: 'WhatsApp Web' }).getAttribute('href')!;
    expect(wa.startsWith('https://web.whatsapp.com/send?text=')).toBe(true);
    const text = decodeURIComponent(wa.split('text=')[1]!);
    expect(text).toMatch(
      /^PRODUCT ORDER INVOICE – Distributor Purchase Invoice POI\/2026-27\/000118 dated .+, Wagholi Krushi, total ₹9,400\.00$/,
    );
    expect(text).not.toContain('UPIREF12345');
    const mail = within(group).getByRole('link', { name: 'Email' }).getAttribute('href')!;
    expect(mail.startsWith('mailto:?subject=')).toBe(true);
    expect(decodeURIComponent(mail)).not.toContain('UPIREF12345');

    const share = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'share', { value: share, configurable: true, writable: true });
    await user.click(within(dialog).getByRole('button', { name: 'Share' }));
    expect(share).toHaveBeenCalledWith({ title: 'PRODUCT ORDER INVOICE – Distributor Purchase Invoice POI/2026-27/000118', text });
  });

  it('Cancel & Reissue: checks the reason, confirms, toasts the new bill number, reloads the list and shows the reissue', async () => {
    const user = userEvent.setup();
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000118/ });
    await within(dialog).findByRole('article');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel & Reissue' }));
    const form = within(dialog).getByRole('form', { name: 'Cancel and reissue' });
    expect(
      within(form).getByText(/The original invoice is kept as Cancelled and a new invoice with a new Bill Number is issued\./),
    ).toBeInTheDocument();
    await user.type(within(form).getByLabelText('Reason for cancelling'), 'Too short');
    await user.click(within(form).getByRole('button', { name: 'Confirm cancel & reissue' }));
    expect(within(form).getByText('Enter a reason of 10 to 250 characters.')).toBeInTheDocument();
    expect(cancelReissue).not.toHaveBeenCalled();

    const listCalls = list.mock.calls.length;
    await user.type(within(form).getByLabelText('Reason for cancelling'), ' – wrong licence');
    await user.click(within(form).getByRole('button', { name: 'Confirm cancel & reissue' }));
    await waitFor(() => expect(cancelReissue).toHaveBeenCalledWith('i1', { reason: 'Too short – wrong licence' }));
    expect(toastSuccess).toHaveBeenCalledWith('Invoice POI/2026-27/000118 cancelled and reissued as POI/2026-27/000119');
    await waitFor(() => expect(list.mock.calls.length).toBeGreaterThan(listCalls));
    expect(await screen.findByRole('dialog', { name: 'Product Order Invoice POI/2026-27/000119' })).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('i2');
    expect(await screen.findByRole('button', { name: 'Reissue of POI/2026-27/000118' })).toBeInTheDocument();
  });

  it('a 409 on Cancel & Reissue shows the message with Reload', async () => {
    const user = userEvent.setup();
    cancelReissue.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This invoice is already cancelled.'));
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000118/ });
    await within(dialog).findByRole('article');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel & Reissue' }));
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'Wrong buyer licence number');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel & reissue' }));
    expect(await within(dialog).findByText('This invoice is already cancelled.')).toBeInTheDocument();
    get.mockResolvedValue(cancelledDetail);
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(await within(dialog).findByText(/Reason: Wrong buyer licence number/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Cancel & Reissue' })).not.toBeInTheDocument();
  });

  it('a cancelled invoice shows the banner and "Reissued as" switches the dialog to the new invoice', async () => {
    const user = userEvent.setup();
    get.mockImplementation(async (id: string) => (id === 'i2' ? reissuedDetail : cancelledDetail));
    renderAt('/commerce/invoices?open=i1');
    const dialog = await screen.findByRole('dialog', { name: /POI\/2026-27\/000118/ });
    expect(await within(dialog).findByText('CANCELLED')).toBeInTheDocument();
    expect(within(dialog).getByText(/by Super Admin\. Reason: Wrong buyer licence number/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Cancel & Reissue' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reissued as POI/2026-27/000119' }));
    expect(await screen.findByRole('dialog', { name: 'Product Order Invoice POI/2026-27/000119' })).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith('i2');
    await user.click(await screen.findByRole('button', { name: 'Reissue of POI/2026-27/000118' }));
    expect(await screen.findByRole('dialog', { name: 'Product Order Invoice POI/2026-27/000118' })).toBeInTheDocument();
  });

  it('a 403 closes the dialog with a "no access" toast', async () => {
    get.mockRejectedValue(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderAt('/commerce/invoices?open=i1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this invoice'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
