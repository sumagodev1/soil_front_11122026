import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { CriticalFarmer, CriticalFarmerDetail, PriorityFarmerOption, PriorityTicketRef } from '@/api/officerOps.api';
import type { OfficerVisitDetailModalProps } from './OfficerVisitDetailModal';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const officer = {
  id: 'o1',
  code: 'OFF-000001',
  name: 'Sachin Patil',
  designation: { id: 'ds1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const farmer = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const ticket: PriorityTicketRef = {
  id: 'tk1',
  ticketNo: 'TKT-000012',
  requestType: 'COMPLAINT',
  type: { id: 'ty1', name: 'Crop disease' },
  subject: 'Leaves turning yellow',
  status: 'OPEN',
};
const critical: CriticalFarmer = {
  farmerId: 'f1',
  farmer,
  officer,
  priority: 'CRITICAL',
  reason: 'Crop failing after the last spray',
  ticket,
  followUpStatus: 'FOLLOW_UP_DONE',
  lastActivityAt: '2026-12-09T08:00:00.000Z',
  markedAt: '2026-12-05T05:00:00.000Z',
  markedBy: { id: 'u1', name: 'Super Admin' },
  adminRemarks: 'Visit this week',
  followUpCount: 2,
  updatedAt: '2026-12-09T08:00:00.000Z',
};
const high: CriticalFarmer = {
  ...critical,
  farmerId: 'f2',
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Sunita More' },
  officer: null,
  priority: 'HIGH',
  reason: 'Repeated pest attack on cotton',
  ticket: null,
  followUpStatus: 'PENDING',
  followUpCount: 0,
  adminRemarks: null,
};
const detail: CriticalFarmerDetail = {
  ...critical,
  followUps: [
    { id: 'fu2', type: 'VISIT', details: null, officer, visitId: 'ov1', adminRemarks: null, at: '2026-12-09T08:00:00.000Z' },
    {
      id: 'fu1',
      type: 'CALL',
      details: 'Called the farmer about the spray',
      officer,
      visitId: null,
      adminRemarks: 'Good call',
      at: '2026-12-07T08:00:00.000Z',
    },
  ],
  history: [
    {
      id: 'e1',
      event: 'MARKED',
      fromPriority: null,
      toPriority: 'CRITICAL',
      fromStatus: null,
      toStatus: 'PENDING',
      note: 'Crop failing after the last spray',
      by: { name: 'Super Admin', kind: 'ADMIN' },
      at: '2026-12-05T05:00:00.000Z',
    },
    {
      id: 'e2',
      event: 'FOLLOW_UP',
      fromPriority: 'CRITICAL',
      toPriority: 'CRITICAL',
      fromStatus: 'PENDING',
      toStatus: 'FOLLOW_UP_DONE',
      note: 'Called the farmer about the spray',
      by: { name: 'Sachin Patil', kind: 'OFFICER' },
      at: '2026-12-07T08:00:00.000Z',
    },
  ],
};
const options: PriorityFarmerOption[] = [
  {
    id: 'f3',
    code: 'FRM-000003',
    name: 'Ganpat Shinde',
    mobile: '9876500003',
    villagePath: 'Lonikand, Haveli, Pune',
    officer,
    priority: 'NORMAL',
  },
  { ...high.farmer, officer: null, priority: 'HIGH' },
];

const api = {
  counts: vi.fn(),
  list: vi.fn(),
  export: vi.fn(),
  farmerOptions: vi.fn(),
  ticketOptions: vi.fn(),
  mark: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  resolve: vi.fn(),
  returnToPending: vi.fn(),
};
vi.mock('@/api/officerOps.api', async (orig) => ({
  ...(await orig<typeof import('@/api/officerOps.api')>()),
  criticalFarmersApi: Object.fromEntries(
    Object.keys(api).map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
const officerOptions = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: { options: (...a: unknown[]) => officerOptions(...a) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
}));
// The Officer visit dialog belongs to the other engineer: a stand-in with the fixed props.
vi.mock('./OfficerVisitDetailModal', () => ({
  OfficerVisitDetailModal: ({ visitId, onClose }: OfficerVisitDetailModalProps) =>
    visitId ? (
      <div role="dialog" aria-label="Officer visit">
        Officer visit {visitId}
        <button type="button" onClick={onClose}>
          Close visit
        </button>
      </div>
    ) : null,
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

const { CriticalFarmersPage } = await import('./CriticalFarmersPage');

function renderAt(url = '/field/critical-farmers') {
  const router = createMemoryRouter([{ path: '/field/critical-farmers', element: <CriticalFarmersPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.counts.mockResolvedValue({ critical: 3, high: 5, pending: 4, followUpDone: 2, resolved: 7, noOfficer: 1 });
  api.list.mockResolvedValue({ data: [critical, high], meta });
  api.export.mockResolvedValue(undefined);
  api.get.mockResolvedValue(detail);
  api.farmerOptions.mockResolvedValue(options);
  api.ticketOptions.mockResolvedValue([ticket]);
  officerOptions
    .mockReset()
    .mockResolvedValue([{ id: 'o1', code: 'OFF-000001', name: 'Sachin Patil', mobile: '9876500010', designation: null }]);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<CriticalFarmersPage>', () => {
  it('lists the farmers; chips, filters, Export and Clear use the query', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('Ganesh Pawar')).closest('tr')!;
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'lastActivityAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(lastQuery()).not.toHaveProperty('priority');
    expect(within(row).getByText('Critical')).toBeInTheDocument();
    expect(within(row).getByText('Crop failing after the last spray')).toBeInTheDocument();
    expect(within(row).getByText('Sachin Patil')).toBeInTheDocument();
    expect(within(row).getByText('Follow-up Done')).toBeInTheDocument();
    expect(within(row).getByText('2 follow-ups')).toBeInTheDocument();
    expect(within(row).getByText('TKT-000012')).toBeInTheDocument();
    const other = screen.getByText('Sunita More').closest('tr')!;
    expect(within(other).getByText('High Priority')).toBeInTheDocument();
    expect(within(other).getByText('No Officer assigned')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Priority counts' });
    await user.click(await within(chips).findByRole('button', { name: /Critical\s*3/ }));
    expect(lastQuery()).toMatchObject({ priority: 'CRITICAL' });
    await user.click(within(chips).getByRole('button', { name: /Critical\s*3/, pressed: true }));
    expect(lastQuery()).not.toHaveProperty('priority');
    await user.click(within(chips).getByRole('button', { name: /No Officer assigned\s*1/ }));
    expect(lastQuery()).toMatchObject({ officerId: 'none' });

    await user.click(within(screen.getByRole('group', { name: 'Priority' })).getByRole('button', { name: 'Normal' }));
    expect(lastQuery()).toMatchObject({ priority: 'NORMAL' });
    await user.click(within(screen.getByRole('group', { name: 'Follow-up status' })).getByRole('button', { name: 'Resolved' }));
    expect(lastQuery()).toMatchObject({ followUpStatus: 'RESOLVED' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: 'Sachin Patil (OFF-000001)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Officer'), 'o1');
    expect(lastQuery()).toMatchObject({ officerId: 'o1' });
    const marked = screen.getByRole('group', { name: 'Marked' });
    await user.type(within(marked).getByLabelText('Marked from'), '2026-12-01');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(api.export).toHaveBeenCalledWith(
      expect.objectContaining({
        priority: 'NORMAL',
        followUpStatus: 'RESOLVED',
        officerId: 'o1',
        from: '2026-12-01',
        sortBy: 'lastActivityAt',
      }),
      'csv',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['priority', 'followUpStatus', 'officerId', 'from']) expect(lastQuery()).not.toHaveProperty(k);
  });

  it('Mark Priority: validates, looks the farmer up, sends the record and opens it', async () => {
    const user = userEvent.setup();
    api.mark.mockResolvedValue({ ...detail, farmerId: 'f3', farmer: { ...farmer, id: 'f3', name: 'Ganpat Shinde' } });
    renderAt();
    await screen.findByText('Ganesh Pawar');
    await user.click(screen.getByRole('button', { name: /Mark priority/ }));
    const d = await screen.findByRole('dialog', { name: 'Mark priority' });
    await user.click(within(d).getByRole('button', { name: 'Mark priority' }));
    expect(within(d).getByText('Choose a farmer')).toBeInTheDocument();
    expect(within(d).getByText('Choose High Priority or Critical')).toBeInTheDocument();
    expect(within(d).getByText('Reason: at least 10 characters')).toBeInTheDocument();
    expect(api.mark).not.toHaveBeenCalled();

    await user.type(within(d).getByLabelText('Farmer'), 'G');
    expect(within(d).getByText('Type at least 2 characters.')).toBeInTheDocument();
    await user.type(within(d).getByLabelText('Farmer'), 'an');
    const results = await within(d).findByRole('list', { name: 'Matching farmers' });
    expect(api.farmerOptions).toHaveBeenLastCalledWith({ search: 'Gan' });
    // Already High / Critical: change it instead.
    expect(within(results).getByRole('button', { name: /Sunita More.*already marked/ })).toBeDisabled();
    await user.click(within(results).getByRole('button', { name: /Ganpat Shinde/ }));
    expect(within(d).getByText('Officer: Sachin Patil (OFF-000001)')).toBeInTheDocument();
    await waitFor(() => expect(api.ticketOptions).toHaveBeenCalledWith({ farmerId: 'f3' }));

    await user.selectOptions(within(d).getByLabelText('Priority'), 'CRITICAL');
    await user.type(within(d).getByLabelText('Reason'), '  Crop failing badly  ');
    await waitFor(() =>
      expect(within(d).getByRole('option', { name: 'Complaint TKT-000012 · Crop disease · Leaves turning yellow' })).toBeInTheDocument(),
    );
    await user.selectOptions(within(d).getByLabelText('Complaint / query reference (optional)'), 'tk1');
    await user.type(within(d).getByLabelText('Admin remarks (optional)'), 'Call first');
    await user.click(within(d).getByRole('button', { name: 'Mark priority' }));
    expect(api.mark).toHaveBeenCalledWith({
      farmerId: 'f3',
      priority: 'CRITICAL',
      reason: 'Crop failing badly',
      ticketId: 'tk1',
      adminRemarks: 'Call first',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Priority marked. The Officer is notified.');
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('f3'));
    await waitFor(() => expect(api.counts).toHaveBeenCalledTimes(2));
  });

  it('a 409 on Mark Priority shows the message', async () => {
    const user = userEvent.setup();
    api.mark.mockRejectedValue(new ApiError(409, 'CONFLICT', 'This farmer already has a priority. Change it instead.'));
    renderAt();
    await screen.findByText('Ganesh Pawar');
    await user.click(screen.getByRole('button', { name: /Mark priority/ }));
    const d = await screen.findByRole('dialog', { name: 'Mark priority' });
    await user.type(within(d).getByLabelText('Farmer'), 'Gan');
    await user.click(await within(d).findByRole('button', { name: /Ganpat Shinde/ }));
    await user.selectOptions(within(d).getByLabelText('Priority'), 'HIGH');
    await user.type(within(d).getByLabelText('Reason'), 'Repeated crop losses');
    await user.click(within(d).getByRole('button', { name: 'Mark priority' }));
    expect(await within(d).findByText('This farmer already has a priority. Change it instead.')).toBeInTheDocument();
    expect(api.mark).toHaveBeenCalledWith(expect.objectContaining({ ticketId: null, adminRemarks: null }));
  });

  it('?open= shows the record: ticket link, follow-ups (visit opens the Officer visit), history; Change Priority', async () => {
    const user = userEvent.setup();
    const normal: CriticalFarmerDetail = {
      ...detail,
      priority: 'NORMAL',
      followUpStatus: 'RESOLVED',
      updatedAt: '2026-12-10T05:00:00.000Z',
    };
    api.update.mockImplementation(async () => {
      api.get.mockResolvedValue(normal);
      return normal;
    });
    const router = renderAt('/field/critical-farmers?open=f1');
    const d = await screen.findByRole('dialog', { name: 'Ganesh Pawar' });
    expect(await within(d).findByText('Visit this week')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('f1');
    expect(within(d).getByRole('link', { name: 'Complaint TKT-000012' })).toHaveAttribute('href', '/support/tickets?open=tk1');
    expect(within(d).getByText('Crop disease · Leaves turning yellow')).toBeInTheDocument();
    const followUps = within(d).getByRole('list', { name: 'Follow-ups' });
    expect(within(followUps).getByText('Called the farmer about the spray')).toBeInTheDocument();
    expect(within(followUps).getByText('Admin remarks: Good call')).toBeInTheDocument();

    expect(within(d).queryByRole('list', { name: 'Priority history' })).not.toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'View history (2)' }));
    const history = within(d).getByRole('list', { name: 'Priority history' });
    expect(within(history).getByText('Marked')).toBeInTheDocument();
    expect(within(history).getByText(/· — → Critical · — → Pending/)).toBeInTheDocument();
    expect(within(history).getByText(/Sachin Patil \(Officer\)/)).toBeInTheDocument();

    await user.click(within(followUps).getByRole('button', { name: 'View visit' }));
    const visit = await screen.findByRole('dialog', { name: 'Officer visit' });
    expect(visit).toHaveTextContent('Officer visit ov1');
    expect(screen.queryByRole('dialog', { name: 'Ganesh Pawar' })).not.toBeInTheDocument();
    await user.click(within(visit).getByRole('button', { name: 'Close visit' }));
    const again = await screen.findByRole('dialog', { name: 'Ganesh Pawar' });

    await user.click(within(again).getByRole('button', { name: 'Change priority' }));
    const form = await screen.findByRole('dialog', { name: 'Change priority' });
    expect(within(form).getByLabelText('Reason')).toHaveValue('Crop failing after the last spray');
    expect(within(form).getByLabelText('Admin remarks (optional)')).toHaveValue('Visit this week');
    await waitFor(() => expect(within(form).getByLabelText('Complaint / query reference (optional)')).toHaveValue('tk1'));
    await user.selectOptions(within(form).getByLabelText('Priority'), 'NORMAL');
    expect(within(form).getByText('Changing to Normal marks the follow-up Resolved.')).toBeInTheDocument();
    expect(within(form).getByLabelText('Reason (optional)')).toBeInTheDocument();
    await user.clear(within(form).getByLabelText('Reason (optional)'));
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(api.update).toHaveBeenCalledWith('f1', {
      priority: 'NORMAL',
      reason: null,
      ticketId: 'tk1',
      adminRemarks: 'Visit this week',
      expectedUpdatedAt: '2026-12-09T08:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Priority updated.');
    const after = await screen.findByRole('dialog', { name: 'Ganesh Pawar' });
    expect(await within(after).findByText('Normal')).toBeInTheDocument();
    await waitFor(() => expect(api.counts).toHaveBeenCalledTimes(2));

    await user.click(within(after).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('Return to Pending needs 10–500 characters; Mark Resolved sends optional remarks; a 409 offers Reload', async () => {
    const user = userEvent.setup();
    api.returnToPending.mockResolvedValue({ ...detail, followUpStatus: 'PENDING', updatedAt: '2026-12-10T05:00:00.000Z' });
    renderAt('/field/critical-farmers?open=f1');
    const d = await screen.findByRole('dialog', { name: 'Ganesh Pawar' });
    await within(d).findByText('Visit this week');
    await user.click(within(d).getByRole('button', { name: 'Return to pending' }));
    await user.type(within(d).getByLabelText('Remarks'), 'Too short');
    await user.click(within(d).getByRole('button', { name: 'Return to pending' }));
    expect(within(d).getByText('Remarks: at least 10 characters')).toBeInTheDocument();
    expect(api.returnToPending).not.toHaveBeenCalled();
    await user.type(within(d).getByLabelText('Remarks'), ', call the farmer again');
    await user.click(within(d).getByRole('button', { name: 'Return to pending' }));
    expect(api.returnToPending).toHaveBeenCalledWith('f1', {
      remarks: 'Too short, call the farmer again',
      expectedUpdatedAt: '2026-12-09T08:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Returned to pending. The Officer is notified.');
    expect(await within(d).findByText('Pending')).toBeInTheDocument();
    // PENDING: Resolve is offered, Return to Pending is not.
    expect(within(d).queryByRole('button', { name: 'Return to pending' })).not.toBeInTheDocument();

    api.resolve.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This record was changed by someone else. Reload it and try again.'));
    await user.click(within(d).getByRole('button', { name: 'Mark resolved' }));
    await user.click(within(d).getByRole('button', { name: 'Mark resolved' }));
    expect(api.resolve).toHaveBeenCalledWith('f1', { expectedUpdatedAt: '2026-12-10T05:00:00.000Z' });
    expect(await within(d).findByText('This record was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it('with critical_farmers:list only: no Mark, Export or Open; ?open= is refused', async () => {
    perms = ['critical_farmers:list'];
    renderAt('/field/critical-farmers?open=f1');
    await screen.findByText('Ganesh Pawar');
    expect(screen.queryByRole('button', { name: /Mark priority/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open / })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this farmer'));
    expect(api.get).not.toHaveBeenCalled();
    // Without officers:list the Officer filter still offers "No Officer assigned".
    expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: 'No Officer assigned' })).toBeInTheDocument();
    expect(officerOptions).not.toHaveBeenCalled();
  });

  it('with view only the record is read-only (no ticket link without support_tickets:view)', async () => {
    perms = ['critical_farmers:list', 'critical_farmers:view'];
    renderAt('/field/critical-farmers?open=f1');
    const d = await screen.findByRole('dialog', { name: 'Ganesh Pawar' });
    await within(d).findByText('Visit this week');
    for (const name of ['Change priority', 'Mark resolved', 'Return to pending', 'View visit'])
      expect(within(d).queryByRole('button', { name })).not.toBeInTheDocument();
    expect(within(d).queryByRole('link', { name: /TKT-000012/ })).not.toBeInTheDocument();
    expect(within(d).getByText('Complaint TKT-000012')).toBeInTheDocument();
    expect(within(d).getByText('Recorded as an Officer visit.')).toBeInTheDocument();
  });
});
