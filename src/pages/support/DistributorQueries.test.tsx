import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import { chooseValue, optionLabels } from '@/test/select';
import type { DistributorQuery, DistributorQueryDetail } from '@/api/support.api';
import type { MasterValue } from '@/api/masters.api';
import type { Distributor } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const openQuery: DistributorQuery = {
  id: 'q1',
  queryNo: 'QRY-20261210-0001',
  distributor: { id: 'd1', code: 'DST-000001', businessName: 'Wagholi Krushi', tier: 'Sr. FSC', mobile: '9876500020' },
  category: { id: 'cat1', name: 'Orders & Supply' },
  subject: 'Stock not delivered',
  status: 'OPEN',
  messageCount: 1,
  lastMessageAt: '2026-12-10T05:00:00.000Z',
  lastMessageBy: 'DISTRIBUTOR',
  createdAt: '2026-12-09T05:00:00.000Z',
  closedAt: null,
};
const repliedQuery: DistributorQuery = {
  ...openQuery,
  id: 'q2',
  queryNo: 'QRY-20261209-0003',
  distributor: { id: 'd2', code: 'DST-000002', businessName: 'Haveli Agro', tier: null, mobile: '9876500021' },
  subject: 'Price list for Rabi season',
  status: 'REPLIED',
  lastMessageBy: 'ADMIN',
};
const openDetail: DistributorQueryDetail = {
  ...openQuery,
  description: 'The order placed on 2 December has not arrived yet.',
  attachment: { key: 'uploads/qa/bill.pdf', fileName: 'bill.pdf' },
  messages: [
    {
      id: 'm1',
      senderKind: 'DISTRIBUTOR',
      author: null,
      body: 'Any update on this?',
      attachment: { key: 'uploads/qa/photo.jpg', fileName: 'photo.jpg' },
      createdAt: '2026-12-10T05:00:00.000Z',
    },
  ],
  closedBy: null,
  closeReason: null,
  updatedAt: '2026-12-10T05:00:00.000Z',
};
const closedDetail: DistributorQueryDetail = {
  ...openDetail,
  id: 'q3',
  queryNo: 'QRY-20261201-0002',
  status: 'CLOSED',
  closedAt: '2026-12-05T05:00:00.000Z',
  closedBy: { id: 'u1', name: 'Super Admin' },
  closeReason: 'Answered on the phone.',
  messages: [
    {
      id: 'm2',
      senderKind: 'ADMIN',
      author: { id: 'u1', name: 'Super Admin' },
      body: 'Delivered today.',
      attachment: null,
      createdAt: '2026-12-04T05:00:00.000Z',
    },
  ],
};
const categories = [
  { id: 'cat1', name: 'Orders & Supply', isActive: true },
  { id: 'cat2', name: 'Old category', isActive: false },
] as MasterValue[];
const distributors = [
  { id: 'd1', code: 'DST-000001', businessName: 'Wagholi Krushi', accountStatus: 'ACTIVE' },
  { id: 'd5', code: 'DST-000005', businessName: 'New Farm Supplies', accountStatus: 'PENDING_ACTIVATION' },
  { id: 'd6', code: 'DST-000006', businessName: 'Old Agro', accountStatus: 'SUSPENDED' },
] as unknown as Distributor[];

const list = vi.fn();
const counts = vi.fn();
const get = vi.fn();
const reply = vi.fn();
const close = vi.fn();
vi.mock('@/api/support.api', async (orig) => ({
  ...(await orig<typeof import('@/api/support.api')>()),
  distributorQueriesApi: {
    list: (...a: unknown[]) => list(...a),
    counts: () => counts(),
    get: (...a: unknown[]) => get(...a),
    reply: (...a: unknown[]) => reply(...a),
    close: (...a: unknown[]) => close(...a),
  },
}));
const masterList = vi.fn();
vi.mock('@/api/masters.api', async (orig) => ({
  ...(await orig<typeof import('@/api/masters.api')>()),
  mastersApi: { list: (...a: unknown[]) => masterList(...a) },
}));
const distributorList = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { list: (...a: unknown[]) => distributorList(...a) },
}));
const uploadFile = vi.fn();
const openFile = vi.fn();
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: (...a: unknown[]) => uploadFile(...a),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: (...a: unknown[]) => openFile(...a) },
}));
/** Permissions of the signed-in admin; 'all' = Super Admin. */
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

const { DistributorQueriesPage } = await import('./DistributorQueriesPage');

function renderAt(url = '/support/distributor-queries') {
  const router = createMemoryRouter(
    [
      { path: '/support/distributor-queries', element: <DistributorQueriesPage /> },
      { path: '/profiles/distributors', element: <p>Distributors page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
const pdf = (name = 'reply.pdf', size = 1000) => new File([new Uint8Array(size)], name, { type: 'application/pdf' });

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [openQuery, repliedQuery], meta });
  counts.mockReset().mockResolvedValue({ open: 4, replied: 2, closed: 9 });
  get.mockReset().mockImplementation(async (id: string) => (id === 'q3' ? closedDetail : openDetail));
  reply.mockReset().mockResolvedValue({ id: 'm9' });
  close.mockReset().mockResolvedValue({ ...openDetail, status: 'CLOSED' });
  masterList.mockReset().mockResolvedValue(categories);
  distributorList.mockReset().mockResolvedValue({ data: distributors, meta: { page: 1, limit: 20, total: 3, totalPages: 1 } });
  uploadFile.mockReset().mockResolvedValue('uploads/qa/reply.pdf');
  openFile.mockReset().mockResolvedValue(undefined);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<DistributorQueriesPage>', () => {
  it('loads Open + Replied, newest first, and shows the columns and counts', async () => {
    renderAt();
    const row = (await screen.findByText('QRY-20261210-0001')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OPEN,REPLIED', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('Wagholi Krushi')).toBeInTheDocument();
    expect(within(row).getByText('DST-000001').parentElement).toHaveTextContent('DST-000001 · Sr. FSC');
    expect(within(row).getByText('Orders & Supply')).toBeInTheDocument();
    expect(within(row).getByText('Stock not delivered')).toBeInTheDocument();
    // The status badge, and the keyboard-reachable Open button.
    expect(within(row).getAllByText('Open')).toHaveLength(2);
    expect(within(row).getByRole('button', { name: 'Open query QRY-20261210-0001' })).toBeInTheDocument();
    expect(within(row).getByText('Distributor')).toBeInTheDocument();
    const replied = screen.getByText('QRY-20261209-0003').closest('tr')!;
    expect(within(replied).getByText('Replied')).toBeInTheDocument();
    expect(within(replied).getByText('Admin')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Query counts' });
    expect(await within(chips).findByRole('button', { name: /Open\s*4/ })).toBeInTheDocument();
    expect(within(chips).getByRole('button', { name: /Replied\s*2/ })).toBeInTheDocument();
    expect(within(chips).getByRole('button', { name: /Closed\s*9/ })).toBeInTheDocument();
    const status = screen.getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('button', { name: 'Open', pressed: true })).toBeInTheDocument();
    expect(within(status).getByRole('button', { name: 'Replied', pressed: true })).toBeInTheDocument();
    expect(within(status).getByRole('button', { name: 'Closed', pressed: false })).toBeInTheDocument();
  });

  it('sends every filter; count chips are quick filters; Clear filters goes back to the default', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('QRY-20261210-0001');

    const status = screen.getByRole('group', { name: 'Status' });
    await user.click(within(status).getByRole('button', { name: 'Closed' }));
    expect(lastQuery()).toMatchObject({ status: 'OPEN,REPLIED,CLOSED' });
    await user.click(within(status).getByRole('button', { name: 'Open' }));
    expect(lastQuery()).toMatchObject({ status: 'REPLIED,CLOSED' });
    await user.click(within(status).getByRole('button', { name: 'Replied' }));
    expect(lastQuery()).toMatchObject({ status: 'CLOSED' });
    // The last chosen status cannot be switched off.
    await user.click(within(status).getByRole('button', { name: 'Closed' }));
    expect(lastQuery()).toMatchObject({ status: 'CLOSED' });

    await user.click(within(screen.getByRole('group', { name: 'Query counts' })).getByRole('button', { name: /Replied/ }));
    expect(lastQuery()).toMatchObject({ status: 'REPLIED' });

    await waitFor(() => expect(optionLabels(screen.getByLabelText('Category'))).toContain('Old category (inactive)'));
    expect(masterList).toHaveBeenCalledWith('distributor_query_category');
    chooseValue(screen.getByLabelText('Category'), 'cat1');
    expect(lastQuery()).toMatchObject({ categoryId: 'cat1' });
    await user.click(screen.getByRole('combobox', { name: 'Distributor' }));
    await user.click(await screen.findByRole('option', { name: /Wagholi Krushi/ }));
    expect(lastQuery()).toMatchObject({ distributorId: 'd1', categoryId: 'cat1' });
    expect(screen.getByRole('combobox', { name: 'Distributor' })).toHaveValue('Wagholi Krushi (DST-000001)');

    const raised = screen.getByRole('group', { name: 'Raised' });
    await user.type(within(raised).getByLabelText('Raised from'), '2026-12-01');
    await user.type(within(raised).getByLabelText('Raised to'), '2026-12-09');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01', to: '2026-12-09' });

    await user.type(screen.getByLabelText('Search query no, subject or distributor'), 'Wagholi{Enter}');
    expect(lastQuery()).toMatchObject({ search: 'Wagholi', status: 'REPLIED' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastQuery();
    expect(cleared).toMatchObject({ status: 'OPEN,REPLIED' });
    for (const k of ['categoryId', 'distributorId', 'from', 'to', 'search']) expect(cleared).not.toHaveProperty(k);
  });

  it('an inverted date range shows an error and sends no request', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('QRY-20261210-0001');
    const raised = screen.getByRole('group', { name: 'Raised' });
    await user.type(within(raised).getByLabelText('Raised to'), '2026-12-01');
    const calls = list.mock.calls.length;
    await user.type(within(raised).getByLabelText('Raised from'), '2026-12-05');
    expect(await screen.findByText('Raised: from must be on or before to')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls);
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
  });

  it('without masters / distributors / view permissions: no option lists, no Open buttons, rows do not open', async () => {
    const user = userEvent.setup();
    perms = ['distributor_queries:list'];
    renderAt();
    await screen.findByText('QRY-20261210-0001');
    expect(screen.queryByLabelText('Category')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Distributor' })).not.toBeInTheDocument();
    expect(masterList).not.toHaveBeenCalled();
    expect(distributorList).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Open query/ })).not.toBeInTheDocument();
    await user.click(screen.getByText('Stock not delivered'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('the Open button (keyboard) opens the detail: distributor, description, attachments and thread', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('QRY-20261210-0001');
    screen.getByRole('button', { name: 'Open query QRY-20261210-0001' }).focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: 'QRY-20261210-0001 · Stock not delivered' });
    expect(get).toHaveBeenCalledWith('q1');
    expect(await within(dialog).findByText('The order placed on 2 December has not arrived yet.')).toBeInTheDocument();
    expect(within(dialog).getByText('9876500020')).toBeInTheDocument();
    expect(within(dialog).getByText('Sr. FSC')).toBeInTheDocument();
    const thread = within(dialog).getByRole('list', { name: 'Messages' });
    expect(within(thread).getByText('Any update on this?')).toBeInTheDocument();
    await user.click(within(thread).getByRole('button', { name: 'Open attachment photo.jpg' }));
    expect(openFile).toHaveBeenCalledWith('uploads/qa/photo.jpg');
    await user.click(within(dialog).getByRole('button', { name: 'Open attachment bill.pdf' }));
    expect(openFile).toHaveBeenCalledWith('uploads/qa/bill.pdf');

    await user.click(within(dialog).getByRole('link', { name: 'Open distributor' }));
    expect(router.state.location.pathname).toBe('/profiles/distributors');
    expect(router.state.location.search).toBe('?search=DST-000001');
  });

  it('?open=<queryId> opens the query on load and is removed when it closes', async () => {
    const user = userEvent.setup();
    const router = renderAt('/support/distributor-queries?open=q1');
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    expect(get).toHaveBeenCalledWith('q1');
    // `open` is not a list filter.
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(lastQuery()).not.toHaveProperty('open');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('Reply checks 10–1000 characters and the attachment, uploads it, sends and reloads', async () => {
    // Lets a file outside the input's accept list through, as a drag & drop would: the drop box refuses it.
    const user = userEvent.setup({ applyAccept: false });
    renderAt();
    await user.click(await screen.findByText('Stock not delivered'));
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    const box = await within(dialog).findByLabelText('Reply to the distributor');
    expect(box).toHaveAttribute('maxLength', '1000');
    await user.type(box, '  Too short ');
    expect(within(dialog).getByText(/12\/1000 characters/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(within(dialog).getByText('Reply: at least 10 characters')).toBeInTheDocument();
    expect(reply).not.toHaveBeenCalled();

    const input = within(dialog).getByLabelText('Attachment (JPG, PNG or PDF, optional)');
    // A file of another type is refused before any upload; the size is left to the server's setting.
    await user.upload(input, new File(['x'], 'notes.txt', { type: 'text/plain' }));
    expect(within(dialog).getByText('Only JPG, PNG, PDF files can be uploaded here.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(uploadFile).not.toHaveBeenCalled();
    await user.upload(input, pdf());
    expect(within(dialog).queryByText(/can be uploaded here/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/Attachment: /)).not.toBeInTheDocument();
    expect(within(dialog).getByText('reply.pdf')).toBeInTheDocument();

    await user.clear(box);
    await user.type(box, '  The stock was sent yesterday by truck.  ');
    get.mockClear();
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    await waitFor(() =>
      expect(reply).toHaveBeenCalledWith('q1', {
        body: 'The stock was sent yesterday by truck.',
        attachmentFileKey: 'uploads/qa/reply.pdf',
      }),
    );
    expect(uploadFile).toHaveBeenCalledWith('QUERY_ATTACHMENT', expect.any(File));
    expect(toastSuccess).toHaveBeenCalledWith('Reply sent to the distributor');
    await waitFor(() => expect(get).toHaveBeenCalledWith('q1'));
    expect(box).toHaveValue('');
    expect(within(dialog).queryByText('reply.pdf')).not.toBeInTheDocument();
    // The list and the counts reload.
    await waitFor(() => expect(counts).toHaveBeenCalledTimes(2));
  });

  it('a file over the server limit is refused by the server; its message is shown at the attachment field', async () => {
    const user = userEvent.setup();
    uploadFile.mockRejectedValueOnce(new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Query attachment: the file must be 2 MB or smaller'));
    renderAt();
    await user.click(await screen.findByText('Stock not delivered'));
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    await user.type(await within(dialog).findByLabelText('Reply to the distributor'), 'The stock was sent yesterday.');
    const input = within(dialog).getByLabelText('Attachment (JPG, PNG or PDF, optional)');
    // 6 MB: no client-side limit.
    await user.upload(input, pdf('big.pdf', 6 * 1024 * 1024));
    expect(within(dialog).queryByText(/Attachment: /)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    const msg = await within(dialog).findByText('Query attachment: the file must be 2 MB or smaller');
    expect(msg).toHaveAttribute('role', 'alert');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(reply).not.toHaveBeenCalled();
    expect(within(dialog).getByRole('button', { name: 'Send reply' })).toBeEnabled();
  });

  it('a reply without an attachment sends no key; a 409 shows the message with Reload', async () => {
    const user = userEvent.setup();
    reply.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This query is closed.'));
    renderAt();
    await user.click(await screen.findByText('Stock not delivered'));
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    await user.type(await within(dialog).findByLabelText('Reply to the distributor'), 'Please check the invoice number.');
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(await within(dialog).findByText('This query is closed.')).toBeInTheDocument();
    expect(reply).toHaveBeenCalledWith('q1', { body: 'Please check the invoice number.' });
    expect(uploadFile).not.toHaveBeenCalled();
    get.mockClear();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledWith('q1'));
  });

  it('Close asks for an optional reason, closes and reloads', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByText('Stock not delivered'));
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    await user.click(await within(dialog).findByRole('button', { name: 'Close query' }));
    const reason = within(dialog).getByLabelText('Reason for closing (optional)');
    expect(reason).toHaveAttribute('maxLength', '500');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm close' }));
    await waitFor(() => expect(close).toHaveBeenCalledWith('q1', undefined));
    expect(toastSuccess).toHaveBeenCalledWith('Query closed');

    await user.click(await within(dialog).findByRole('button', { name: 'Close query' }));
    await user.type(within(dialog).getByLabelText('Reason for closing (optional)'), ' Answered on call ');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm close' }));
    await waitFor(() => expect(close).toHaveBeenLastCalledWith('q1', 'Answered on call'));
  });

  it('a closed query is read-only and shows who closed it', async () => {
    renderAt('/support/distributor-queries?open=q3');
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261201-0002/ });
    expect(await within(dialog).findByText('A closed query cannot receive new messages.')).toBeInTheDocument();
    expect(within(dialog).getByText(/by Super Admin · Answered on the phone\./)).toBeInTheDocument();
    expect(within(dialog).getByText('Admin · Super Admin')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Reply to the distributor')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close query' })).not.toBeInTheDocument();
  });

  it('reply needs distributor_queries:create and close needs :edit', async () => {
    perms = ['distributor_queries:list', 'distributor_queries:view'];
    renderAt('/support/distributor-queries?open=q1');
    const dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    expect(await within(dialog).findByText('Any update on this?')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Reply to the distributor')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close query' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Open distributor' })).not.toBeInTheDocument();
  });

  it('the Distributor filter searches every distributor (any account status) and says when there are more', async () => {
    const user = userEvent.setup();
    distributorList.mockResolvedValue({ data: distributors, meta: { page: 1, limit: 20, total: 640, totalPages: 32 } });
    renderAt();
    await screen.findByText('QRY-20261210-0001');
    const box = screen.getByRole('combobox', { name: 'Distributor' });
    await user.click(box);
    expect(await screen.findByRole('option', { name: 'New Farm Supplies (DST-000005) · Pending Activation' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Old Agro (DST-000006) · Suspended' })).toBeInTheDocument();
    expect(screen.getByText('Showing 3 of 640. Type a name, code or mobile to narrow the list.')).toBeInTheDocument();
    expect(distributorList).toHaveBeenLastCalledWith({ page: 1, limit: 20, sortBy: 'businessName', sortOrder: 'asc' }, expect.anything());
    expect(distributorList.mock.calls.at(-1)![0]).not.toHaveProperty('status');

    await user.type(box, 'Old');
    await waitFor(() =>
      expect(distributorList).toHaveBeenLastCalledWith(
        { page: 1, limit: 20, sortBy: 'businessName', sortOrder: 'asc', search: 'Old' },
        expect.anything(),
      ),
    );
    // Keyboard: ArrowDown moves through the results, Enter picks.
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    expect(box).toHaveAttribute('aria-activedescendant', screen.getByRole('option', { name: /Old Agro/ }).id);
    await user.keyboard('{Enter}');
    expect(lastQuery()).toMatchObject({ distributorId: 'd6' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(box).toHaveValue('Old Agro (DST-000006)');

    await user.click(screen.getByRole('button', { name: 'Clear distributor' }));
    expect(lastQuery()).not.toHaveProperty('distributorId');
  });

  it('a distributor from the URL is named from the filtered rows; Escape closes the list', async () => {
    const user = userEvent.setup();
    list.mockResolvedValue({ data: [repliedQuery], meta: { ...meta, total: 1 } });
    renderAt('/support/distributor-queries?distributorId=d2');
    const box = screen.getByRole('combobox', { name: 'Distributor' });
    await waitFor(() => expect(box).toHaveValue('Haveli Agro (DST-000002)'));
    await user.click(box);
    expect(await screen.findByRole('listbox', { name: 'Distributors' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });
});

describe('?open= without access, 403 and reopening', () => {
  it('without distributor_queries:view: a toast, no dialog, and ?open= is removed (replace)', async () => {
    perms = ['distributor_queries:list'];
    const router = renderAt('/support/distributor-queries?open=q1&status=CLOSED');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this query'));
    await waitFor(() => expect(router.state.location.search).toBe('?status=CLOSED'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    // Later filter changes do not carry `open` along.
    await screen.findByText('QRY-20261210-0001');
    expect(lastQuery()).not.toHaveProperty('open');
  });

  it('a 403 from the query load closes the dialog with the same toast instead of an error dialog', async () => {
    get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission: distributor_queries:view'));
    const router = renderAt('/support/distributor-queries?open=q1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this query'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Missing permission: distributor_queries:view')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('opening the same query again shows no earlier copy; a failed reload shows the error with Retry', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open query QRY-20261210-0001' }));
    let dialog = await screen.findByRole('dialog', { name: /QRY-20261210-0001/ });
    await within(dialog).findByText('Any update on this?');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Query not found'));
    await user.click(screen.getByRole('button', { name: 'Open query QRY-20261210-0001' }));
    dialog = await screen.findByRole('dialog', { name: 'Distributor query' });
    expect(await within(dialog).findByText('Query not found')).toBeInTheDocument();
    expect(within(dialog).queryByText('Any update on this?')).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Reply to the distributor')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('dialog', { name: /QRY-20261210-0001/ })).toBeInTheDocument();
  });
});
