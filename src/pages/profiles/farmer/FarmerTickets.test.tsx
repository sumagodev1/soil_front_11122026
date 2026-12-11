import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerDetail } from '@/api/farmerManagement.api';
import type { SupportTicket, SupportTicketDetail } from '@/api/support.api';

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

const ticket: SupportTicket = {
  id: 't1',
  ticketNo: 'SCT-TKT-20261210-0003',
  requestType: 'COMPLAINT',
  type: { id: 'ct1', name: 'Product Quality' },
  subject: 'Fertiliser bag was damp',
  status: 'OPEN',
  route: 'CENTRAL',
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi' },
  officer: null,
  assignee: null,
  crop: null,
  plantationId: null,
  isRepeated: true,
  repeatCount: 4,
  messageCount: 0,
  lastMessageAt: '2026-12-10T05:00:00.000Z',
  createdAt: '2026-12-10T04:00:00.000Z',
  resolvedAt: null,
  closedAt: null,
};
const older: SupportTicket = {
  ...ticket,
  id: 't0',
  ticketNo: 'SCT-TKT-20261101-0002',
  requestType: 'QUERY',
  type: { id: 'qt1', name: 'Schedule Query' },
  subject: 'When to spray?',
  status: 'CLOSED',
  isRepeated: false,
  repeatCount: null,
};
const detail: SupportTicketDetail = {
  ...ticket,
  description: 'The bag bought last week was damp.',
  photoKeys: [],
  voiceKey: null,
  plantation: null,
  earlierTickets: [],
  messages: [],
  history: [],
  updatedAt: '2026-12-10T05:00:00.000Z',
};

const get = vi.fn();
const assignments = vi.fn();
const farmerTickets = vi.fn();
const ticketGet = vi.fn();
const addMessage = vi.fn();
const assignees = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
vi.mock('@/api/support.api', async (orig) => ({
  ...(await orig<typeof import('@/api/support.api')>()),
  farmerTicketsApi: { list: (...a: unknown[]) => farmerTickets(...a) },
  supportTicketsApi: {
    get: (...a: unknown[]) => ticketGet(...a),
    addMessage: (...a: unknown[]) => addMessage(...a),
    assignees: (...a: unknown[]) => assignees(...a),
  },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: vi.fn(async () => undefined) },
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

const { FarmerDetailPage } = await import('./FarmerDetailPage');

const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/profiles/farmers/:id', element: <FarmerDetailPage /> }], { initialEntries: [url] })}
    />,
  );

describe('Farmer record: Support tab (step 15)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    farmerTickets.mockReset().mockResolvedValue([ticket, older]);
    ticketGet.mockReset().mockResolvedValue(detail);
    addMessage.mockReset().mockResolvedValue({ id: 'm1' });
    assignees.mockReset().mockResolvedValue([]);
    toastSuccess.mockReset();
    toastError.mockReset();
  });

  it('shows the Support tab with farmers:view and support_tickets:list and no later-steps note', async () => {
    perms = ['farmers:view', 'support_tickets:list'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.getByRole('tab', { name: 'Support' })).toBeInTheDocument();
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
    expect(farmerTickets).not.toHaveBeenCalled();
  });

  it('hides the tab without support_tickets:list, without farmers:view, and for a deleted farmer', async () => {
    perms = ['farmers:view'];
    const { unmount } = renderAt('/profiles/farmers/f1?tab=support');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Support' })).not.toBeInTheDocument();
    unmount();

    perms = ['support_tickets:list', 'support_tickets:view'];
    const second = renderAt('/profiles/farmers/f1?tab=support');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Support' })).not.toBeInTheDocument();
    second.unmount();

    perms = 'all';
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=support');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Support' })).not.toBeInTheDocument();
    expect(farmerTickets).not.toHaveBeenCalled();
  });

  it('lists the farmer’s tickets with the Repeated badge; a ticket opens the dialog (without the farmer link) and a reply reloads the list', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=support');
    expect(await screen.findByText('Fertiliser bag was damp')).toBeInTheDocument();
    expect(farmerTickets).toHaveBeenCalledWith('f1');
    expect(screen.getByRole('tab', { name: 'Support', selected: true })).toBeInTheDocument();
    const row = screen.getByText('Fertiliser bag was damp').closest('tr')!;
    expect(within(row).getByText('Repeated ×4')).toBeInTheDocument();
    expect(within(row).getByText('Product Quality')).toBeInTheDocument();
    expect(within(row).getByText('Complaint')).toBeInTheDocument();
    expect(within(row).getByText('Open')).toBeInTheDocument();
    const closedRow = screen.getByText('When to spray?').closest('tr')!;
    expect(within(closedRow).getByText('Closed')).toBeInTheDocument();
    expect(within(closedRow).queryByText(/Repeated/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Open ticket SCT-TKT-20261210-0003' }));
    const dialog = await screen.findByRole('dialog', { name: /SCT-TKT-20261210-0003/ });
    expect(ticketGet).toHaveBeenCalledWith('t1');
    await within(dialog).findByText('The bag bought last week was damp.');
    expect(within(dialog).queryByRole('link', { name: 'Open farmer record' })).not.toBeInTheDocument();
    // The Assign list is the people who can open this ticket.
    await waitFor(() => expect(assignees).toHaveBeenCalledWith('t1'));

    await user.type(within(dialog).getByLabelText('Reply'), 'We are checking the batch.');
    await user.click(within(dialog).getByRole('button', { name: 'Send reply' }));
    await waitFor(() => expect(addMessage).toHaveBeenCalledWith('t1', { body: 'We are checking the batch.' }));
    await waitFor(() => expect(farmerTickets).toHaveBeenCalledTimes(2));
  });

  it('without support_tickets:view the ticket ID is plain text and rows do not open', async () => {
    const user = userEvent.setup();
    perms = ['farmers:view', 'support_tickets:list'];
    renderAt('/profiles/farmers/f1?tab=support');
    await user.click(await screen.findByText('SCT-TKT-20261210-0003'));
    expect(screen.queryByRole('button', { name: /Open ticket/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ticketGet).not.toHaveBeenCalled();
  });

  it('a 403 from the ticket load closes the dialog with a toast instead of an error dialog', async () => {
    const user = userEvent.setup();
    ticketGet.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission: support_tickets:view'));
    renderAt('/profiles/farmers/f1?tab=support');
    await user.click(await screen.findByRole('button', { name: 'Open ticket SCT-TKT-20261210-0003' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this ticket'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('Missing permission: support_tickets:view')).not.toBeInTheDocument();
    // It can be opened again (no earlier state is kept).
    await user.click(screen.getByRole('button', { name: 'Open ticket SCT-TKT-20261210-0003' }));
    expect(await screen.findByRole('dialog', { name: /SCT-TKT-20261210-0003/ })).toBeInTheDocument();
  });

  it('shows the empty state and a load error with Retry', async () => {
    const user = userEvent.setup();
    farmerTickets.mockResolvedValueOnce([]);
    const { unmount } = renderAt('/profiles/farmers/f1?tab=support');
    expect(await screen.findByText('No support tickets')).toBeInTheDocument();
    unmount();

    farmerTickets.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'You do not have access to this farmer'));
    renderAt('/profiles/farmers/f1?tab=support');
    expect(await screen.findByText('You do not have access to this farmer')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByText('Fertiliser bag was damp')).toBeInTheDocument();
  });
});
