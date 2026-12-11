import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ReactElement } from 'react';
import { ApiError } from '@/api/errors';
import type { SupportTicket, SupportTicketDetail, TicketAssignee, TicketCounts, TicketTypeRule } from '@/api/support.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const farmer = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Jadhav', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const repeated: SupportTicket = {
  id: 't1',
  ticketNo: 'SCT-TKT-20261210-0003',
  requestType: 'COMPLAINT',
  type: { id: 'ct1', name: 'Product Quality' },
  subject: 'Fertiliser bag was damp',
  status: 'OPEN',
  route: 'CENTRAL',
  farmer,
  officer: null,
  assignee: null,
  crop: { id: 'c1', name: 'Sugarcane' },
  plantationId: 'p1',
  isRepeated: true,
  repeatCount: 3,
  messageCount: 1,
  lastMessageAt: '2026-12-10T05:00:00.000Z',
  createdAt: '2026-12-10T04:00:00.000Z',
  resolvedAt: null,
  closedAt: null,
};
const query: SupportTicket = {
  ...repeated,
  id: 't2',
  ticketNo: 'SCT-TKT-20261209-0001',
  requestType: 'QUERY',
  type: { id: 'qt1', name: 'Schedule Query' },
  subject: 'When to spray?',
  status: 'IN_PROGRESS',
  route: 'OFFICER',
  officer: { id: 'o1', code: 'OFF-000001', name: 'Asha Kale' },
  assignee: { id: 'u2', name: 'Priya Support' },
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Ravi Patil' },
  isRepeated: false,
  repeatCount: null,
};
const detail: SupportTicketDetail = {
  ...repeated,
  description: 'The bag bought last week was damp and lumpy.',
  photoKeys: ['uploads/ticket-1.jpg'],
  voiceKey: 'uploads/voice-1.m4a',
  plantation: { id: 'p1', farmName: 'River plot', plantationDate: '2026-10-20' },
  earlierTickets: [
    { id: 'e1', ticketNo: 'SCT-TKT-20261101-0002', status: 'CLOSED', createdAt: '2026-11-01T05:00:00.000Z' },
    { id: 'e2', ticketNo: 'SCT-TKT-20261120-0005', status: 'RESOLVED', createdAt: '2026-11-20T05:00:00.000Z' },
  ],
  messages: [
    {
      id: 'm1',
      authorKind: 'ADMIN',
      author: { id: 'u2', name: 'Priya Support' },
      body: 'Check with the distributor first.',
      internal: true,
      photoKeys: [],
      createdAt: '2026-12-10T04:30:00.000Z',
    },
    {
      id: 'm2',
      authorKind: 'FARMER',
      author: null,
      body: 'Here is another photo.',
      internal: false,
      photoKeys: ['uploads/reply-1.jpg'],
      createdAt: '2026-12-10T05:00:00.000Z',
    },
  ],
  history: [
    { id: 'h1', event: 'CREATED', from: null, to: 'OPEN', by: null, note: null, at: '2026-12-10T04:00:00.000Z' },
    {
      id: 'h2',
      event: 'STATUS_CHANGED',
      from: 'RESOLVED',
      to: 'IN_PROGRESS',
      by: { id: 'u1', name: 'Super Admin' },
      note: null,
      at: '2026-12-10T04:10:00.000Z',
    },
  ],
  updatedAt: '2026-12-10T05:00:00.000Z',
};
const counts: TicketCounts = { open: 7, inProgress: 4, resolved: 2, repeatedOpen: 1, unassigned: 5 };
const rules: TicketTypeRule[] = [
  { typeId: 'ct1', requestType: 'COMPLAINT', name: 'Product Quality', isActive: true, route: 'CENTRAL', photoRequired: false },
  { typeId: 'ct2', requestType: 'COMPLAINT', name: 'Old type', isActive: false, route: 'CENTRAL', photoRequired: false },
  { typeId: 'qt1', requestType: 'QUERY', name: 'Schedule Query', isActive: true, route: 'OFFICER', photoRequired: false },
  { typeId: 'qt2', requestType: 'QUERY', name: 'Crop Disease / Crop Problem', isActive: true, route: 'CROP_EXPERT', photoRequired: true },
];
const assigneeRows: TicketAssignee[] = [
  { id: 'u1', name: 'Super Admin', email: 'admin@example.test', openTickets: 0 },
  { id: 'u2', name: 'Priya Support', email: 'priya@example.test', openTickets: 3 },
];

const list = vi.fn();
const repeatedList = vi.fn();
const countsFn = vi.fn();
const exportCsv = vi.fn();
const get = vi.fn();
const addMessage = vi.fn();
const assign = vi.fn();
const setStatus = vi.fn();
const assignees = vi.fn();
const typeRules = vi.fn();
const saveTypeRules = vi.fn();
vi.mock('@/api/support.api', async (orig) => ({
  ...(await orig<typeof import('@/api/support.api')>()),
  supportTicketsApi: {
    list: (...a: unknown[]) => list(...a),
    repeated: (...a: unknown[]) => repeatedList(...a),
    counts: () => countsFn(),
    exportCsv: (...a: unknown[]) => exportCsv(...a),
    get: (...a: unknown[]) => get(...a),
    addMessage: (...a: unknown[]) => addMessage(...a),
    assign: (...a: unknown[]) => assign(...a),
    setStatus: (...a: unknown[]) => setStatus(...a),
    assignees: (...a: unknown[]) => assignees(...a),
    typeRules: () => typeRules(),
    saveTypeRules: (...a: unknown[]) => saveTypeRules(...a),
  },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    options: vi.fn(async (parentId: string) =>
      parentId === 'root' ? [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }] : [],
    ),
  },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async (k: string) => `blob:${k}`), open: vi.fn(async () => undefined) },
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

const { SupportTicketsPage } = await import('./SupportTicketsPage');
const { RepeatedComplaintsPage } = await import('./RepeatedComplaintsPage');

function renderAt(element: ReactElement, url = '/') {
  const router = createMemoryRouter(
    [
      { path: '/', element },
      { path: '/profiles/farmers/:id', element: <p>Farmer record page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
const openTicket = async (user: ReturnType<typeof userEvent.setup>, no = repeated.ticketNo) => {
  await user.click(await screen.findByRole('button', { name: `Open ticket ${no}` }));
  return screen.findByRole('dialog', { name: new RegExp(no) });
};

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [repeated, query], meta });
  repeatedList.mockReset().mockResolvedValue({ data: [repeated], meta: { ...meta, total: 1 } });
  countsFn.mockReset().mockResolvedValue(counts);
  exportCsv.mockReset().mockResolvedValue('Ticket ID,Repeated\n');
  get.mockReset().mockResolvedValue(detail);
  addMessage.mockReset().mockResolvedValue({ id: 'm3' });
  assign.mockReset().mockResolvedValue({ ...detail, assignee: { id: 'u2', name: 'Priya Support' }, updatedAt: '2026-12-10T06:00:00.000Z' });
  setStatus.mockReset().mockResolvedValue({ ...detail, status: 'RESOLVED' });
  assignees.mockReset().mockResolvedValue(assigneeRows);
  typeRules.mockReset().mockResolvedValue(rules);
  saveTypeRules.mockReset().mockResolvedValue(rules);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<SupportTicketsPage>', () => {
  it('loads by last update, shows the count chips and the rows with the Repeated badge', async () => {
    renderAt(<SupportTicketsPage />);
    expect(await screen.findByText(repeated.ticketNo)).toBeInTheDocument();
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'lastMessageAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(lastQuery()).not.toHaveProperty('status');
    const chips = screen.getByRole('group', { name: 'Ticket counts' });
    await waitFor(() => expect(within(chips).getByRole('button', { name: /Open\s*7/ })).toBeInTheDocument());
    expect(within(chips).getByRole('button', { name: /Unassigned\s*5/ })).toBeInTheDocument();

    const row = screen.getByText(repeated.ticketNo).closest('tr')!;
    expect(within(row).getByText('Repeated ×3')).toBeInTheDocument();
    expect(within(row).getByText('Ganesh Jadhav')).toBeInTheDocument();
    expect(within(row).getByText('Central support')).toBeInTheDocument();
    expect(within(row).getByText('Unassigned')).toBeInTheDocument();
    expect(within(row).getAllByText('Open')).toHaveLength(2); // the status badge and the Open button
    const other = screen.getByText(query.ticketNo).closest('tr')!;
    expect(within(other).queryByText(/Repeated/)).not.toBeInTheDocument();
    expect(within(other).getByText('Officer')).toBeInTheDocument();
    expect(within(other).getByText('Asha Kale')).toBeInTheDocument();
    expect(within(other).getByText('In progress')).toBeInTheDocument();
    expect(within(other).getByText('Priya Support')).toBeInTheDocument();
  });

  it('sends every filter and clears them', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    await screen.findByText(repeated.ticketNo);

    const status = screen.getByRole('group', { name: 'Status' });
    await user.click(within(status).getByRole('button', { name: 'Resolved' }));
    expect(lastQuery()).toMatchObject({ status: 'RESOLVED' });
    await user.click(within(status).getByRole('button', { name: 'Open' }));
    expect(lastQuery()).toMatchObject({ status: 'OPEN,RESOLVED' });

    await user.click(screen.getByRole('checkbox', { name: 'Repeated complaints only' }));
    expect(lastQuery()).toMatchObject({ repeated: 'true' });

    await waitFor(() =>
      expect(within(screen.getByLabelText('Type')).getByRole('option', { name: 'Query: Schedule Query' })).toBeInTheDocument(),
    );
    expect(within(screen.getByLabelText('Type')).getByRole('option', { name: 'Complaint: Old type (inactive)' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Type'), 'qt1');
    expect(lastQuery()).toMatchObject({ typeId: 'qt1' });
    // Choosing the other request type drops a type that cannot match.
    await user.selectOptions(screen.getByLabelText('Request type'), 'COMPLAINT');
    expect(lastQuery()).toMatchObject({ requestType: 'COMPLAINT' });
    expect(lastQuery()).not.toHaveProperty('typeId');
    expect(within(screen.getByLabelText('Type')).queryByRole('option', { name: /Schedule Query/ })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Route'), 'CROP_EXPERT');
    expect(lastQuery()).toMatchObject({ route: 'CROP_EXPERT' });
    await user.selectOptions(screen.getByLabelText('Assignee'), 'me');
    expect(lastQuery()).toMatchObject({ assigneeId: 'me' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Assignee')).getByRole('option', { name: 'Priya Support' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Assignee'), 'u2');
    expect(lastQuery()).toMatchObject({ assigneeId: 'u2' });

    await user.selectOptions(await screen.findByLabelText('State'), 's1');
    expect(lastQuery()).toMatchObject({ locationId: 's1' });

    const raised = screen.getByRole('group', { name: 'Raised' });
    await user.type(within(raised).getByLabelText('Raised from'), '2026-12-01');
    await user.type(within(raised).getByLabelText('Raised to'), '2026-12-10');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01', to: '2026-12-10' });

    await user.type(screen.getByLabelText('Search ticket ID, subject, farmer, mobile or Farmer ID'), 'Ganesh{Enter}');
    expect(lastQuery()).toMatchObject({ search: 'Ganesh', route: 'CROP_EXPERT', locationId: 's1', status: 'OPEN,RESOLVED' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastQuery();
    for (const k of ['status', 'requestType', 'typeId', 'route', 'assigneeId', 'repeated', 'locationId', 'from', 'to', 'search'])
      expect(cleared).not.toHaveProperty(k);
  });

  it('count chips are quick filters and toggle off', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const chips = screen.getByRole('group', { name: 'Ticket counts' });
    await waitFor(() => expect(countsFn).toHaveBeenCalled());
    await user.click(within(chips).getByRole('button', { name: /Unassigned/ }));
    expect(lastQuery()).toMatchObject({ assigneeId: 'none', status: 'OPEN,IN_PROGRESS' });
    expect(within(chips).getByRole('button', { name: /Unassigned/, pressed: true })).toBeInTheDocument();
    await user.click(within(chips).getByRole('button', { name: /Repeated/ }));
    expect(lastQuery()).toMatchObject({ repeated: 'true', status: 'OPEN,IN_PROGRESS' });
    expect(lastQuery()).not.toHaveProperty('assigneeId');
    await user.click(within(chips).getByRole('button', { name: /In progress/ }));
    expect(lastQuery()).toMatchObject({ status: 'IN_PROGRESS' });
    await user.click(within(chips).getByRole('button', { name: /In progress/, pressed: true }));
    expect(lastQuery()).not.toHaveProperty('status');
  });

  it('an inverted date range shows a field error and sends neither the list nor the export', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    await screen.findByText(repeated.ticketNo);
    const calls = list.mock.calls.length;
    const raised = screen.getByRole('group', { name: 'Raised' });
    await user.type(within(raised).getByLabelText('Raised to'), '2026-12-01');
    await user.type(within(raised).getByLabelText('Raised from'), '2026-12-05');
    expect(await screen.findByRole('alert')).toHaveTextContent('Raised: from must be on or before to');
    expect(list.mock.calls.length).toBe(calls + 1); // only the "to" change
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeDisabled();
  });

  it('exports with the filters and shows the server error', async () => {
    const user = userEvent.setup();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:csv'), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderAt(<SupportTicketsPage />);
    await screen.findByText(repeated.ticketNo);
    await user.selectOptions(screen.getByLabelText('Route'), 'OFFICER');
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));
    expect(exportCsv).toHaveBeenCalledWith({ route: 'OFFICER', sortBy: 'lastMessageAt', sortOrder: 'desc' });
    expect(click).toHaveBeenCalledTimes(1);
    expect(click.mock.contexts[0]).toHaveProperty('download', expect.stringMatching(/^support-tickets-\d{8}\.csv$/));

    exportCsv.mockRejectedValueOnce(new ApiError(422, 'VALIDATION_ERROR', 'Too many rows'));
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Export failed: Too many rows'));
    click.mockRestore();
  });

  it('with support_tickets:list only: no Export, no types button, no Open buttons and rows do not open', async () => {
    const user = userEvent.setup();
    perms = ['support_tickets:list'];
    renderAt(<SupportTicketsPage />);
    await user.click(await screen.findByText(repeated.ticketNo));
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Ticket types/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open ticket/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    expect(assignees).not.toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    // The assignee filter still offers Unassigned and Me.
    expect(
      within(screen.getByLabelText('Assignee'))
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Any assignee', 'Unassigned', 'Assigned to me']);
  });

  it('?open=<ticketId> opens the ticket on load; closing removes the parameter', async () => {
    const user = userEvent.setup();
    const router = renderAt(<SupportTicketsPage />, '/?open=t1&status=OPEN');
    const dialog = await screen.findByRole('dialog', { name: new RegExp(repeated.ticketNo) });
    expect(get).toHaveBeenCalledWith('t1');
    expect(lastQuery()).toMatchObject({ status: 'OPEN' });
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?status=OPEN');
  });
});

describe('?open= deep links without access', () => {
  it('without support_tickets:view: no dialog, a toast, and ?open= is removed (replace)', async () => {
    perms = ['support_tickets:list'];
    const router = renderAt(<SupportTicketsPage />, '/?open=t1&status=OPEN');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this ticket'));
    await waitFor(() => expect(router.state.location.search).toBe('?status=OPEN'));
    expect(router.state.historyAction).toBe('REPLACE');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(1);
    // The list is not carrying `open` along.
    await screen.findByText(repeated.ticketNo);
    expect(lastQuery()).not.toHaveProperty('open');
  });

  it('a 403 from the ticket load closes the dialog with the same toast instead of an error dialog', async () => {
    get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission: support_tickets:view'));
    const router = renderAt(<SupportTicketsPage />, '/?open=t1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this ticket'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Missing permission: support_tickets:view')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('');
  });

  it('Repeated Complaints: without support_tickets:view the link opens nothing and is removed', async () => {
    perms = ['support_tickets:list'];
    const router = renderAt(<RepeatedComplaintsPage />, '/?open=t1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this ticket'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('<TicketDetailModal> (through the tickets page)', () => {
  it('shows the header, farmer, problem with photos and voice note, earlier tickets, thread and history', async () => {
    const user = userEvent.setup();
    const router = renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await within(dialog).findByText('The bag bought last week was damp and lumpy.');
    expect(within(dialog).getAllByText('Repeated ×3').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Complaint · Product Quality')).toBeInTheDocument();
    expect(within(dialog).getByText('Sugarcane')).toBeInTheDocument();
    expect(within(dialog).getByText(/River plot · planted/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Open Ticket photo 1 full size' })).toBeInTheDocument();
    expect(await within(dialog).findByLabelText('Voice note')).toHaveAttribute('src', 'blob:uploads/voice-1.m4a');

    const earlier = within(dialog).getByRole('list', { name: 'Earlier tickets' });
    expect(within(earlier).getByText('SCT-TKT-20261101-0002')).toBeInTheDocument();
    expect(within(earlier).getByText('Closed')).toBeInTheDocument();

    const thread = within(dialog).getByRole('list', { name: 'Messages' });
    const note = within(thread).getByText('Check with the distributor first.').closest('li')!;
    expect(within(note).getByText('Internal note – not shown to the farmer')).toBeInTheDocument();
    expect(within(note).getByText(/Team · Priya Support/)).toBeInTheDocument();
    const reply = within(thread).getByText('Here is another photo.').closest('li')!;
    expect(within(reply).queryByText(/Internal note/)).not.toBeInTheDocument();
    expect(within(reply).getByRole('button', { name: 'Open Message photo 1 full size' })).toBeInTheDocument();

    const history = within(dialog).getByRole('list', { name: 'History' });
    expect(within(history).getByText('Raised')).toBeInTheDocument();
    expect(within(history).getByText(/Resolved → In progress/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('link', { name: 'Open farmer record' }));
    expect(router.state.location.pathname).toBe('/profiles/farmers/f1');
  });

  it('Reply checks 2–1000 characters, sends the trimmed text and reloads the ticket, list and counts', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    const box = await within(dialog).findByLabelText('Reply');
    expect(within(dialog).getByText(/the ticket moves to In progress/)).toBeInTheDocument();
    await user.type(box, ' x ');
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(within(dialog).getByText('Message: at least 2 characters')).toBeInTheDocument();
    expect(addMessage).not.toHaveBeenCalled();

    await user.clear(box);
    await user.type(box, '  Please send the batch number.  ');
    const listCalls = list.mock.calls.length;
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(addMessage).toHaveBeenCalledWith('t1', { body: 'Please send the batch number.' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Reply sent'));
    expect(get).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(list.mock.calls.length).toBe(listCalls + 1));
    expect(countsFn).toHaveBeenCalledTimes(2);
    expect(box).toHaveValue('');
  });

  it('Internal note is sent with internal: true', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Internal note' }));
    expect(within(dialog).getByRole('button', { name: 'Internal note', pressed: true })).toBeInTheDocument();
    await user.type(within(dialog).getByRole('textbox', { name: 'Internal note' }), 'Called the distributor.');
    await user.click(within(dialog).getByRole('button', { name: 'Add note' }));
    await waitFor(() => expect(addMessage).toHaveBeenCalledWith('t1', { body: 'Called the distributor.', internal: true }));
    expect(toastSuccess).toHaveBeenCalledWith('Internal note added');
  });

  it('a RESOLVED ticket takes internal notes only; a CLOSED ticket nothing, and cannot be reassigned', async () => {
    const user = userEvent.setup();
    get.mockResolvedValue({ ...detail, status: 'RESOLVED', resolvedAt: '2026-12-10T05:30:00.000Z' });
    renderAt(<SupportTicketsPage />);
    let dialog = await openTicket(user);
    expect(await within(dialog).findByText('Move the ticket back to In Progress to reply.')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Reply')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Internal note' }));
    expect(within(dialog).getByRole('textbox', { name: 'Internal note' })).toBeInTheDocument();
    const actions = within(dialog).getByRole('group', { name: 'Change status' });
    expect(
      within(actions)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['Mark in progress', 'Close ticket']);
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    get.mockResolvedValue({ ...detail, status: 'CLOSED', closedAt: '2026-12-10T06:00:00.000Z' });
    dialog = await openTicket(user);
    expect(await within(dialog).findByText('A closed ticket cannot receive new messages.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Internal note' }));
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('group', { name: 'Change status' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Assigned to')).toBeDisabled();
  });

  it('assigns with expectedUpdatedAt; a 409 offers Reload', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    const select = await within(dialog).findByLabelText('Assigned to');
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Priya Support (3 open)' })).toBeInTheDocument());
    await user.selectOptions(select, 'u2');
    await waitFor(() => expect(assign).toHaveBeenCalledWith('t1', { assigneeId: 'u2', expectedUpdatedAt: detail.updatedAt }));
    expect(toastSuccess).toHaveBeenCalledWith('Ticket assigned');
    expect(within(dialog).getByLabelText('Assigned to')).toHaveValue('u2');

    // The Assign list is the people who can open this ticket; the page's filter list is everyone eligible.
    expect(assignees).toHaveBeenCalledWith('t1');
    expect(assignees.mock.calls[0]).toEqual([]);

    assign.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This ticket was changed by someone else. Reload it and try again.'));
    await user.selectOptions(within(dialog).getByLabelText('Assigned to'), '');
    expect(assign).toHaveBeenLastCalledWith('t1', { assigneeId: null, expectedUpdatedAt: '2026-12-10T06:00:00.000Z' });
    expect(await within(dialog).findByText('This ticket was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('an assign 422 shows the server reason at the field and refreshes the people list', async () => {
    const user = userEvent.setup();
    assign.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'body.assigneeId', message: 'This person cannot open this ticket' },
      ]),
    );
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    const select = await within(dialog).findByLabelText('Assigned to');
    await waitFor(() => expect(within(select).getByRole('option', { name: 'Priya Support (3 open)' })).toBeInTheDocument());
    const before = assignees.mock.calls.filter((c) => c[0] === 't1').length;
    assignees.mockResolvedValue([assigneeRows[0]]);
    await user.selectOptions(select, 'u2');
    expect(await within(dialog).findByText('This person cannot open this ticket')).toBeInTheDocument();
    expect(within(dialog).queryByText('Validation failed')).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Assigned to')).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(assignees.mock.calls.filter((c) => c[0] === 't1').length).toBe(before + 1));
    await waitFor(() =>
      expect(within(within(dialog).getByLabelText('Assigned to')).queryByRole('option', { name: /Priya Support/ })).not.toBeInTheDocument(),
    );
    expect(within(dialog).getByLabelText('Assigned to')).toHaveValue('');
  });

  it('opening the same ticket again shows no earlier copy; a failed reload shows the error with Retry', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    let dialog = await openTicket(user);
    await within(dialog).findByText('The bag bought last week was damp and lumpy.');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    let fail!: (e: unknown) => void;
    get.mockImplementationOnce(() => new Promise((_, reject) => (fail = reject)));
    await user.click(screen.getByRole('button', { name: `Open ticket ${repeated.ticketNo}` }));
    dialog = await screen.findByRole('dialog', { name: 'Ticket' });
    // Loading: the earlier copy (thread, actions) is not shown.
    expect(within(dialog).getByText('Loading ticket…')).toBeInTheDocument();
    expect(within(dialog).queryByText('The bag bought last week was damp and lumpy.')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Resolve' })).not.toBeInTheDocument();
    fail(new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Check your connection and try again.'));
    expect(await within(dialog).findByText('Cannot reach the server. Check your connection and try again.')).toBeInTheDocument();
    expect(within(dialog).queryByText('The bag bought last week was damp and lumpy.')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('dialog', { name: new RegExp(repeated.ticketNo) })).toBeInTheDocument();
  });

  it('a reload that fails while the ticket is shown says so, with Retry', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await user.type(await within(dialog).findByLabelText('Reply'), 'Please send the batch number.');
    get.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Something went wrong'));
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    expect(await within(dialog).findByText(/Could not refresh the ticket: Something went wrong/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(within(dialog).queryByText(/Could not refresh the ticket/)).not.toBeInTheDocument());
  });

  it('Resolve needs a 10–500 character note; Mark in progress goes straight away; a note error from the server is shown', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Resolve' }));
    const note = within(dialog).getByLabelText('Resolution note');
    await user.type(note, 'Too short');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm resolve' }));
    expect(within(dialog).getByText('Note: at least 10 characters')).toBeInTheDocument();
    expect(setStatus).not.toHaveBeenCalled();

    setStatus.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Check the fields', [{ field: 'body.note', message: 'Note is not allowed here' }]),
    );
    await user.type(note, ' – replacement bag sent.');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm resolve' }));
    expect(await within(dialog).findByText('Note is not allowed here')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Confirm resolve' }));
    await waitFor(() =>
      expect(setStatus).toHaveBeenLastCalledWith('t1', {
        status: 'RESOLVED',
        note: 'Too short – replacement bag sent.',
        expectedUpdatedAt: detail.updatedAt,
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Ticket resolved');
    // Now RESOLVED: In progress needs no note.
    setStatus.mockResolvedValueOnce({ ...detail, status: 'IN_PROGRESS' });
    await user.click(await within(dialog).findByRole('button', { name: 'Mark in progress' }));
    await waitFor(() => expect(setStatus).toHaveBeenLastCalledWith('t1', { status: 'IN_PROGRESS', expectedUpdatedAt: detail.updatedAt }));
  });

  it('Close asks for a reason; a 409 transition error is shown with Reload', async () => {
    const user = userEvent.setup();
    setStatus.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'A ticket that is Closed cannot be moved to Closed.'));
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await user.click(await within(dialog).findByRole('button', { name: 'Close ticket' }));
    await user.type(within(dialog).getByLabelText('Reason for closing'), 'Farmer confirmed on the phone.');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm close' }));
    expect(await within(dialog).findByText('A ticket that is Closed cannot be moved to Closed.')).toBeInTheDocument();
    expect(setStatus).toHaveBeenCalledWith('t1', {
      status: 'CLOSED',
      note: 'Farmer confirmed on the phone.',
      expectedUpdatedAt: detail.updatedAt,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('without support_tickets:create there is no composer; without :edit no assignment or status; without farmers:view no link', async () => {
    const user = userEvent.setup();
    perms = ['support_tickets:list', 'support_tickets:view'];
    renderAt(<SupportTicketsPage />);
    const dialog = await openTicket(user);
    await within(dialog).findByText('The bag bought last week was damp and lumpy.');
    expect(within(dialog).queryByRole('group', { name: 'Message type' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Assigned to')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('group', { name: 'Change status' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Open farmer record' })).not.toBeInTheDocument();
    expect(assignees).not.toHaveBeenCalled();
  });

  it('shows a load error with Retry', async () => {
    const user = userEvent.setup();
    get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Ticket not found'));
    renderAt(<SupportTicketsPage />);
    await user.click(await screen.findByRole('button', { name: `Open ticket ${repeated.ticketNo}` }));
    const dialog = await screen.findByRole('dialog', { name: 'Ticket' });
    expect(await within(dialog).findByText('Ticket not found')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('dialog', { name: new RegExp(repeated.ticketNo) })).toBeInTheDocument();
  });
});

describe('<TicketTypeRulesModal> (through the tickets page)', () => {
  it('lists the types by request type and saves the changed ones only', async () => {
    const user = userEvent.setup();
    renderAt(<SupportTicketsPage />);
    await user.click(await screen.findByRole('button', { name: /Ticket types & routing/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ticket types & routing' });
    const complaints = await within(dialog).findByRole('table', { name: 'Complaint types' });
    expect(within(complaints).getByText('Inactive')).toBeInTheDocument();
    const queries = within(dialog).getByRole('table', { name: 'Query types' });
    expect(within(queries).getByLabelText('Route for Crop Disease / Crop Problem')).toHaveValue('CROP_EXPERT');
    expect(within(queries).getByLabelText('Photo required for Crop Disease / Crop Problem')).toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();

    await user.selectOptions(within(dialog).getByLabelText('Route for Product Quality'), 'OFFICER');
    await user.click(within(dialog).getByLabelText('Photo required for Product Quality'));
    // Changed and changed back: not sent.
    await user.click(within(dialog).getByLabelText('Photo required for Schedule Query'));
    await user.click(within(dialog).getByLabelText('Photo required for Schedule Query'));
    await user.click(within(dialog).getByRole('button', { name: 'Save (1)' }));
    await waitFor(() => expect(saveTypeRules).toHaveBeenCalledWith([{ typeId: 'ct1', route: 'OFFICER', photoRequired: true }]));
    expect(toastSuccess).toHaveBeenCalledWith('Ticket types saved');
    expect(typeRules).toHaveBeenCalledTimes(3); // page filter, dialog, reload after save
  });

  it('names the type of a 422 rule error', async () => {
    const user = userEvent.setup();
    saveTypeRules.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Check the fields', [{ field: 'body.rules.0.typeId', message: 'Not a support type' }]),
    );
    renderAt(<SupportTicketsPage />);
    await user.click(await screen.findByRole('button', { name: /Ticket types & routing/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Ticket types & routing' });
    await user.selectOptions(await within(dialog).findByLabelText('Route for Old type'), 'CROP_EXPERT');
    await user.click(within(dialog).getByRole('button', { name: 'Save (1)' }));
    expect(await within(dialog).findByText('Old type: Not a support type')).toBeInTheDocument();
  });
});

describe('<RepeatedComplaintsPage>', () => {
  it('loads the repeated queue with the repeat and earlier ticket counts; no request type or repeated filter', async () => {
    renderAt(<RepeatedComplaintsPage />);
    expect(await screen.findByText(repeated.ticketNo)).toBeInTheDocument();
    expect(repeatedList).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'lastMessageAt', sortOrder: 'desc' }), expect.anything());
    expect(repeatedList.mock.calls[0]![0]).not.toHaveProperty('status');
    expect(list).not.toHaveBeenCalled();
    expect(screen.getByRole('columnheader', { name: 'Times raised' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Earlier tickets' })).toBeInTheDocument();
    const row = screen.getByText(repeated.ticketNo).closest('tr')!;
    expect(within(row).getByText('3')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(screen.queryByLabelText('Request type')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Repeated complaints only' })).not.toBeInTheDocument();
    await waitFor(() => expect(within(screen.getByLabelText('Type')).getByRole('option', { name: 'Product Quality' })).toBeInTheDocument());
    expect(within(screen.getByLabelText('Type')).queryByRole('option', { name: /Schedule Query/ })).not.toBeInTheDocument();
  });

  it('filters, opens a ticket from the keyboard and exports the repeated tickets', async () => {
    const user = userEvent.setup();
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:csv'), revokeObjectURL: vi.fn() });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderAt(<RepeatedComplaintsPage />);
    await screen.findByText(repeated.ticketNo);
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Closed' }));
    expect(repeatedList.mock.calls.at(-1)![0]).toMatchObject({ status: 'CLOSED' });

    const open = screen.getByRole('button', { name: `Open ticket ${repeated.ticketNo}` });
    open.focus();
    await user.keyboard('{Enter}');
    const dialog = await screen.findByRole('dialog', { name: new RegExp(repeated.ticketNo) });
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() =>
      expect(exportCsv).toHaveBeenCalledWith({ status: 'CLOSED', repeated: true, sortBy: 'lastMessageAt', sortOrder: 'desc' }),
    );
    click.mockRestore();
  });
});
