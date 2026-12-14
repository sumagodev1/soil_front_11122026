import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type {
  AdminDistributorTask,
  AdminDistributorTaskDetail,
  DistributorTaskAssignee,
  DistributorTaskAssigneeDetail,
} from '@/api/tasks.api';
import type { Distributor } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const counts = { total: 3, pending: 1, overdue: 1, completed: 0, completedLate: 1, cancelled: 0, toReview: 1 };
const openTask: AdminDistributorTask = {
  id: 'b1',
  title: 'Visit Wagholi farmers',
  taskType: { id: 'tt1', name: 'Farmer Visit' },
  village: { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune' },
  dueAt: '2026-12-12T06:30:00.000Z',
  photoRequired: true,
  state: 'OPEN',
  counts,
  createdBy: { id: 'u1', name: 'Super Admin' },
  createdAt: '2026-12-09T05:00:00.000Z',
  updatedAt: '2026-12-09T05:00:00.000Z',
  lastRemindedAt: null,
};
const closedTask: AdminDistributorTask = {
  ...openTask,
  id: 'b2',
  title: 'Product follow-up for Rabi',
  taskType: { id: 'tt3', name: 'Product Follow-up' },
  village: null,
  photoRequired: false,
  state: 'CLOSED',
  counts: { total: 1, pending: 0, overdue: 0, completed: 1, completedLate: 0, cancelled: 0, toReview: 0 },
};
const openDetail: AdminDistributorTaskDetail = {
  ...openTask,
  instructions: 'Meet the farmers of Wagholi and explain the new soil charger dose.',
  audience: { mode: 'SELECTED', distributorIds: ['d1', 'd2', 'd3'] },
  audienceLabel: 'Selected: 3 distributors',
  updatedBy: null,
};
const dist = (id: string, name: string, code: string) => ({
  id,
  code,
  businessName: name,
  ownerName: `${name} owner`,
  tier: { id: 't1', name: 'Sr. FSC' },
  mobile: '9876500020',
  accountStatus: 'ACTIVE' as const,
});
const pendingRow: DistributorTaskAssignee = {
  taskId: 'c1',
  distributor: dist('d1', 'Wagholi Krushi', 'DST-000001'),
  status: 'PENDING',
  dueAt: openTask.dueAt,
  completedAt: null,
  reviewStatus: null,
  reviewedAt: null,
  hasPhoto: false,
  remarksPreview: null,
  cancelledAt: null,
  cancelReason: null,
};
const lateRow: DistributorTaskAssignee = {
  ...pendingRow,
  taskId: 'c2',
  distributor: dist('d2', 'Haveli Agro', 'DST-000002'),
  status: 'COMPLETED_LATE',
  completedAt: '2026-12-12T08:00:00.000Z',
  reviewStatus: 'NOT_REVIEWED',
  hasPhoto: true,
  remarksPreview: 'Met 12 farmers',
};
const lateReport: DistributorTaskAssigneeDetail = {
  ...lateRow,
  title: openTask.title,
  taskType: openTask.taskType,
  instructions: openDetail.instructions,
  village: openTask.village,
  photoRequired: true,
  report: {
    completionRemarks: 'Met 12 farmers and explained the dose.',
    photo: { fileKey: 'uploads/tr/p1.jpg', latitude: 18.5793, longitude: 73.9089, accuracyM: 12.4, capturedAt: '2026-12-12T07:55:00.000Z' },
    farmVisitId: null,
    submittedAt: '2026-12-12T08:00:00.000Z',
    isLate: true,
  },
  review: { status: 'NOT_REVIEWED', remarks: null, by: null, at: null },
  parentTaskId: 'b1',
};
const activeDistributors = [
  { id: 'd1', code: 'DST-000001', businessName: 'Wagholi Krushi', tier: { name: 'Sr. FSC' }, accountStatus: 'ACTIVE' },
  { id: 'd5', code: 'DST-000005', businessName: 'Lonikand Seeds', tier: { name: 'FSC' }, accountStatus: 'ACTIVE' },
] as unknown as Distributor[];

const api = {
  options: vi.fn(),
  list: vi.fn(),
  counts: vi.fn(),
  export: vi.fn(),
  previewAudience: vi.fn(),
  create: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  cancel: vi.fn(),
  remind: vi.fn(),
  assignees: vi.fn(),
  exportAssignees: vi.fn(),
  assignee: vi.fn(),
  review: vi.fn(),
};
vi.mock('@/api/tasks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tasks.api')>()),
  distributorTasksApi: Object.fromEntries(
    [
      'options',
      'list',
      'counts',
      'export',
      'previewAudience',
      'create',
      'get',
      'update',
      'cancel',
      'remind',
      'assignees',
      'exportAssignees',
      'assignee',
      'review',
    ].map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
const distributorList = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { list: (...a: unknown[]) => distributorList(...a) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:photo'), open: vi.fn(async () => undefined) },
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

const { DistributorTasksPage } = await import('./DistributorTasksPage');

function renderAt(url = '/field/distributor-tasks') {
  const router = createMemoryRouter([{ path: '/field/distributor-tasks', element: <DistributorTasksPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;
const dialog = () => screen.getByRole('dialog');

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.options.mockResolvedValue({
    taskTypes: [
      { id: 'tt1', name: 'Farmer Visit' },
      { id: 'tt2', name: 'Village Visit' },
    ],
    tiers: [
      { id: 't1', name: 'Sr. FSC' },
      { id: 't2', name: 'FSC' },
    ],
  });
  api.list.mockResolvedValue({ data: [openTask, closedTask], meta });
  api.counts.mockResolvedValue({ openTasks: 4, overdueCopies: 7, reportsToReview: 2 });
  api.export.mockResolvedValue(undefined);
  api.exportAssignees.mockResolvedValue(undefined);
  api.get.mockResolvedValue(openDetail);
  api.assignees.mockResolvedValue({ data: [pendingRow, lateRow], meta });
  api.assignee.mockResolvedValue(lateReport);
  api.review.mockResolvedValue({
    ...lateReport,
    reviewStatus: 'REVIEWED',
    reviewedAt: '2026-12-12T09:00:00.000Z',
    review: { status: 'REVIEWED', remarks: 'Good work', by: { id: 'u1', name: 'Super Admin' }, at: '2026-12-12T09:00:00.000Z' },
  });
  api.cancel.mockResolvedValue({ affected: 2 });
  api.remind.mockResolvedValue({ affected: 2 });
  api.previewAudience.mockResolvedValue({ matched: 2, reachable: 1, withoutLogin: 1, max: 2000 });
  api.create.mockResolvedValue({ taskId: 'b9', created: 2, notified: 1 });
  api.update.mockResolvedValue(openDetail);
  distributorList.mockReset().mockResolvedValue({ data: activeDistributors, meta: { page: 1, limit: 20, total: 2, totalPages: 1 } });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<DistributorTasksPage>', () => {
  it('lists the tasks with their copy counts; count chips are quick filters', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('Visit Wagholi farmers')).closest('tr')!;
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('Farmer Visit')).toBeInTheDocument();
    expect(within(row).getByText('Wagholi')).toHaveAttribute('title', 'Wagholi, Haveli, Pune');
    expect(within(row).getByLabelText('Photo required')).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
    // Pending / Completed (on time + late) / Overdue, with the breakdown in the tooltip.
    const progress = within(row).getByTitle(/^Pending 1 · Overdue 1 · Completed 0 · Completed Late 1 · Cancelled 0 · To review 1$/);
    expect(progress).toHaveTextContent('1 / 1 / 1');
    expect(within(row).getByText('1 to review')).toBeInTheDocument();
    expect(within(row).getByText('Open', { selector: 'span' })).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open task Visit Wagholi farmers' })).toBeInTheDocument();
    const closed = screen.getByText('Product follow-up for Rabi').closest('tr')!;
    expect(within(closed).getByText('Closed')).toBeInTheDocument();
    expect(within(closed).queryByLabelText('Photo required')).not.toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Task counts' });
    await user.click(await within(chips).findByRole('button', { name: /Open tasks\s*4/ }));
    expect(lastQuery()).toMatchObject({ state: 'OPEN' });
    await user.click(within(chips).getByRole('button', { name: /Overdue copies\s*7/ }));
    expect(lastQuery()).toMatchObject({ hasOverdue: 'true' });
    expect(lastQuery()).not.toHaveProperty('state');
    expect(within(chips).getByRole('button', { name: /Overdue copies/, pressed: true })).toBeInTheDocument();
    await user.click(within(chips).getByRole('button', { name: /Reports to review\s*2/ }));
    expect(lastQuery()).toMatchObject({ toReview: 'true' });
    expect(lastQuery()).not.toHaveProperty('hasOverdue');
    // A second click clears it.
    await user.click(within(chips).getByRole('button', { name: /Reports to review/ }));
    expect(lastQuery()).not.toHaveProperty('toReview');
  });

  it('sends the filters; an inverted due range sends nothing; Export uses the filters', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await waitFor(() =>
      expect(within(screen.getByLabelText('Task type')).getByRole('option', { name: 'Village Visit' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Task type'), 'tt2');
    expect(lastQuery()).toMatchObject({ taskTypeId: 'tt2' });
    await user.selectOptions(screen.getByLabelText('State'), 'CANCELLED');
    expect(lastQuery()).toMatchObject({ state: 'CANCELLED', taskTypeId: 'tt2' });
    await user.click(screen.getByRole('combobox', { name: 'Distributor' }));
    distributorList.mockResolvedValueOnce({ data: activeDistributors, meta });
    await user.click(await screen.findByRole('option', { name: /Wagholi Krushi/ }));
    expect(lastQuery()).toMatchObject({ distributorId: 'd1' });
    await user.type(screen.getByLabelText('Search task title'), 'Wagholi{Enter}');
    expect(lastQuery()).toMatchObject({ search: 'Wagholi' });

    const due = screen.getByRole('group', { name: 'Due' });
    await user.type(within(due).getByLabelText('Due from'), '2026-12-01');
    await user.type(within(due).getByLabelText('Due to'), '2026-12-31');
    expect(lastQuery()).toMatchObject({ from: '2026-12-01', to: '2026-12-31' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(api.export).toHaveBeenCalledWith(
      expect.objectContaining({
        taskTypeId: 'tt2',
        state: 'CANCELLED',
        distributorId: 'd1',
        search: 'Wagholi',
        from: '2026-12-01',
        to: '2026-12-31',
      }),
      'xlsx',
    );
    expect(api.export.mock.calls[0]![0]).not.toHaveProperty('page');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));

    const calls = api.list.mock.calls.length;
    fireEvent.change(within(due).getByLabelText('Due from'), { target: { value: '2027-01-05' } });
    expect(await screen.findByText('Due: from must be on or before to')).toBeInTheDocument();
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(api.list.mock.calls.length).toBe(calls);
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['taskTypeId', 'state', 'distributorId', 'search', 'from', 'to']) expect(lastQuery()).not.toHaveProperty(k);
  });

  it('with distributor_tasks:list only: no Create, Export, distributor filter or Open; ?open= is refused', async () => {
    perms = ['distributor_tasks:list'];
    renderAt('/field/distributor-tasks?open=b1&distributor=d2');
    await screen.findByText('Visit Wagholi farmers');
    expect(screen.queryByRole('button', { name: /Create task/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Distributor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open task / })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this task'));
    expect(api.get).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('?open=&distributor= opens the task on that distributor report; Mark Reviewed; closing drops the link', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/distributor-tasks?open=b1&distributor=d2');
    expect(await within(await screen.findByRole('dialog')).findByText('Met 12 farmers and explained the dose.')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('b1');
    expect(api.assignee).toHaveBeenCalledWith('b1', 'd2');
    const d = dialog();
    expect(within(d).getByText('Haveli Agro')).toBeInTheDocument();
    expect(within(d).getByText(/Completed Late: the report was submitted after the due time/)).toBeInTheDocument();
    expect(within(d).getByText('No farm visit linked')).toBeInTheDocument();
    expect(within(d).getByText(/18\.5793, 73\.9089 · ±12 m ·/)).toBeInTheDocument();
    expect(within(d).getByRole('link', { name: /Open in Google Maps/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=18.5793,73.9089',
    );
    expect(within(d).getByRole('button', { name: /Open Photo by Haveli Agro full size/ })).toBeInTheDocument();
    // Never a farmer on a distributor task.
    expect(within(d).queryByText(/farmer:/i)).not.toBeInTheDocument();

    await user.type(within(d).getByLabelText('Review remarks (optional)'), '  Good work ');
    expect(within(d).getByText(/12\/500 characters/)).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Mark reviewed' }));
    expect(api.review).toHaveBeenCalledWith('b1', 'd2', { remarks: 'Good work' });
    expect(await within(d).findByText('Good work')).toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Mark reviewed' })).not.toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalledWith('Report marked as reviewed. The distributor is notified.');
    // The list and counts reload after the review.
    await waitFor(() => expect(api.counts).toHaveBeenCalledTimes(2));

    await user.click(within(d).getByRole('button', { name: /Back to distributors/ }));
    expect(await within(d).findByText('Wagholi Krushi')).toBeInTheDocument();
    expect(api.assignees).toHaveBeenCalledWith('b1', expect.objectContaining({ sortBy: 'distributor', page: 1 }), expect.anything());

    await user.click(within(d).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('a review without approve permission is read only; a 409 review shows the message', async () => {
    const user = userEvent.setup();
    perms = ['distributor_tasks:list', 'distributor_tasks:view'];
    renderAt('/field/distributor-tasks?open=b1&distributor=d2');
    const d = await screen.findByRole('dialog');
    await within(d).findByText('Met 12 farmers and explained the dose.');
    expect(within(d).queryByRole('button', { name: 'Mark reviewed' })).not.toBeInTheDocument();
    expect(within(d).getByText('Not reviewed yet.')).toBeInTheDocument();
    // No edit / cancel / reminder without distributor_tasks:edit.
    await user.click(within(d).getByRole('button', { name: /Back to distributors/ }));
    await within(d).findByText('Wagholi Krushi');
    expect(within(d).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: /Cancel for/ })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();

    perms = 'all';
    api.review.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This report is already reviewed.'));
    await user.click(within(d).getByRole('button', { name: 'View report of Haveli Agro' }));
    await user.click(await within(d).findByRole('button', { name: 'Mark reviewed' }));
    expect(api.review).toHaveBeenCalledWith('b1', 'd2', {});
    expect(await within(d).findByText('This report is already reviewed.')).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('the detail: copy table filters, export, cancel all / one copy, send reminder', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Open task Visit Wagholi farmers' }));
    const d = await screen.findByRole('dialog');
    expect(await within(d).findByText('Selected: 3 distributors')).toBeInTheDocument();
    expect(within(d).getByText(/explain the new soil charger dose/)).toBeInTheDocument();
    const lateCopy = (await within(d).findByText('Haveli Agro')).closest('tr')!;
    expect(within(lateCopy).getByText('Completed Late')).toBeInTheDocument();
    expect(within(lateCopy).getByText('Late')).toBeInTheDocument();
    expect(within(lateCopy).getByText('Not Reviewed')).toBeInTheDocument();
    expect(within(lateCopy).getByLabelText('Photo attached')).toBeInTheDocument();
    expect(within(lateCopy).queryByRole('button', { name: /Cancel for/ })).not.toBeInTheDocument();

    const statuses = within(d).getByRole('group', { name: 'Copy status' });
    await user.click(within(statuses).getByRole('button', { name: 'Overdue' }));
    await waitFor(() => expect(api.assignees.mock.calls.at(-1)![1]).toMatchObject({ status: 'OVERDUE' }));
    await user.selectOptions(within(d).getByLabelText('Review status'), 'NOT_REVIEWED');
    await waitFor(() => expect(api.assignees.mock.calls.at(-1)![1]).toMatchObject({ status: 'OVERDUE', reviewStatus: 'NOT_REVIEWED' }));
    await user.click(within(d).getByRole('button', { name: /Export/ }));
    await user.click(within(d).getByRole('menuitem', { name: 'CSV' }));
    expect(api.exportAssignees).toHaveBeenCalledWith(
      'b1',
      expect.objectContaining({ status: 'OVERDUE', reviewStatus: 'NOT_REVIEWED' }),
      'csv',
    );

    // Send reminder; a 409 (within 10 minutes) is shown as a toast.
    await user.click(within(d).getByRole('button', { name: 'Send reminder' }));
    expect(api.remind).toHaveBeenCalledWith('b1');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Reminder sent to 2 distributors.'));
    api.remind.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'A reminder was sent less than 10 minutes ago.'));
    await user.click(within(d).getByRole('button', { name: 'Send reminder' }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('A reminder was sent less than 10 minutes ago.'));

    // Cancel every open copy, with a reason.
    await user.click(within(d).getByRole('button', { name: 'Cancel task' }));
    expect(within(d).getByText('Cancel this task for 2 distributors? They will be notified.')).toBeInTheDocument();
    await user.type(within(d).getByLabelText('Reason (optional)'), 'Plan changed');
    await user.click(within(d).getByRole('button', { name: 'Confirm cancel' }));
    expect(api.cancel).toHaveBeenCalledWith('b1', { reason: 'Plan changed' });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Task cancelled for 2 distributors. They are notified.'));

    // One distributor's copy.
    await user.click(within(screen.getByRole('group', { name: 'Copy status' })).getByRole('button', { name: 'All' }));
    await user.click(await within(d).findByRole('button', { name: 'Cancel for Wagholi Krushi' }));
    expect(within(d).getByText('Cancel this task for Wagholi Krushi (DST-000001)? They will be notified.')).toBeInTheDocument();
    api.cancel.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This task has no open copies to cancel.'));
    await user.click(within(d).getByRole('button', { name: 'Confirm cancel' }));
    expect(api.cancel).toHaveBeenLastCalledWith('b1', { distributorIds: ['d1'] });
    expect(await within(d).findByText('This task has no open copies to cancel.')).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Keep task' }));
    expect(within(d).queryByText(/Cancel this task for/)).not.toBeInTheDocument();
  });

  it('Create task: checks the fields, picks distributors with a live preview, sends no farmer', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Create task/ }));
    const d = await screen.findByRole('dialog', { name: 'Create distributor task' });
    // No farmer field anywhere (only the "Farmer Visit" task type mentions farmers).
    expect(within(d).queryByLabelText(/farmer/i)).not.toBeInTheDocument();
    expect(within(d).queryByRole('combobox', { name: /farmer/i })).not.toBeInTheDocument();

    await user.click(within(d).getByRole('button', { name: 'Create task' }));
    expect(within(d).getByText('Enter a title (5–120 characters).')).toBeInTheDocument();
    expect(within(d).getByText('Choose a task type.')).toBeInTheDocument();
    expect(within(d).getByText('Enter the instructions.')).toBeInTheDocument();
    expect(within(d).getByText('Choose the due date and time.')).toBeInTheDocument();
    expect(within(d).getByText('Choose at least one distributor.')).toBeInTheDocument();
    expect(api.create).not.toHaveBeenCalled();

    await user.type(within(d).getByLabelText('Title'), 'Village meeting');
    expect(within(d).getByText('15 / 120 (at least 5)')).toBeInTheDocument();
    await waitFor(() =>
      expect(within(within(d).getByLabelText('Task type')).getByRole('option', { name: 'Village Visit' })).toBeInTheDocument(),
    );
    await user.selectOptions(within(d).getByLabelText('Task type'), 'tt2');
    await user.type(within(d).getByLabelText('Instructions'), 'Hold a meeting with the sarpanch.');
    fireEvent.change(within(d).getByLabelText('Due date and time'), { target: { value: '2020-01-01T10:00' } });
    await user.click(within(d).getByRole('switch', { name: 'Photo required' }));

    await user.click(within(d).getByRole('combobox', { name: 'Search active distributors' }));
    await user.click(await within(d).findByRole('option', { name: /Wagholi Krushi/ }));
    await user.click(within(d).getByRole('option', { name: /Lonikand Seeds/ }));
    expect(distributorList).toHaveBeenCalledWith(expect.objectContaining({ status: 'ACTIVE' }), expect.anything());
    expect(within(d).getByRole('button', { name: 'Remove Lonikand Seeds' })).toBeInTheDocument();
    expect(await within(d).findByText('2 distributors')).toBeInTheDocument();
    expect(within(d).getByText(/1 with app login/)).toBeInTheDocument();
    expect(api.previewAudience).toHaveBeenLastCalledWith({ mode: 'SELECTED', distributorIds: ['d1', 'd5'] });

    await user.click(within(d).getByRole('button', { name: 'Create task' }));
    expect(within(d).getByText('Due date and time must be later than now.')).toBeInTheDocument();
    fireEvent.change(within(d).getByLabelText('Due date and time'), { target: { value: '2099-01-01T10:00' } });
    // A server 422 is shown on its field.
    api.create.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'body.audience.distributorIds.1', message: 'DST-000005 is not an active distributor.' },
      ]),
    );
    await user.click(within(d).getByRole('button', { name: 'Create task' }));
    expect(await within(d).findByText('DST-000005 is not an active distributor.')).toBeInTheDocument();

    await user.click(within(d).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(2));
    const body = api.create.mock.calls[1]![0] as Record<string, unknown>;
    expect(body).toEqual({
      title: 'Village meeting',
      taskTypeId: 'tt2',
      instructions: 'Hold a meeting with the sarpanch.',
      villageId: null,
      dueAt: new Date('2099-01-01T10:00').toISOString(),
      photoRequired: true,
      audience: { mode: 'SELECTED', distributorIds: ['d1', 'd5'] },
    });
    expect(toastSuccess).toHaveBeenCalledWith('Task assigned to 2 distributors.');
    // The new task opens.
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('b9'));
  });

  it('Create task by filters: a preview of 0 or over the limit blocks Save', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Create task/ }));
    const d = await screen.findByRole('dialog', { name: 'Create distributor task' });
    await user.click(within(d).getByRole('button', { name: 'By filters' }));
    api.previewAudience.mockResolvedValueOnce({ matched: 0, reachable: 0, withoutLogin: 0, max: 2000 });
    await user.click(await within(d).findByRole('checkbox', { name: 'FSC' }));
    expect(await within(d).findByText('No active distributors match this audience.')).toBeInTheDocument();
    expect(api.previewAudience).toHaveBeenLastCalledWith({ mode: 'FILTERED', tierIds: ['t2'], locationIds: [] });
    expect(within(d).getByRole('button', { name: 'Create task' })).toBeDisabled();

    api.previewAudience.mockResolvedValueOnce({ matched: 2400, reachable: 2000, withoutLogin: 400, max: 2000 });
    await user.click(within(d).getByRole('checkbox', { name: 'Sr. FSC' }));
    expect(await within(d).findByText('This audience has 2,400 distributors. Narrow it to 2,000 or fewer.')).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Create task' })).toBeDisabled();

    await user.click(within(d).getByRole('checkbox', { name: 'Sr. FSC' }));
    expect(await within(d).findByText('2 distributors')).toBeInTheDocument();
    expect(within(d).getByRole('button', { name: 'Create task' })).toBeEnabled();
  });

  it('Edit from the detail: sends the open-copy update with expectedUpdatedAt; a 409 offers Reload', async () => {
    const user = userEvent.setup();
    renderAt('/field/distributor-tasks?open=b1');
    const d = await screen.findByRole('dialog');
    await user.click(await within(d).findByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('dialog', { name: 'Edit distributor task' });
    expect(within(form).getByLabelText('Title')).toHaveValue('Visit Wagholi farmers');
    expect(within(form).getByText('Wagholi, Haveli, Pune')).toBeInTheDocument();
    expect(within(form).queryByRole('group', { name: 'Assign to' })).not.toBeInTheDocument();
    expect(within(form).getByText('Selected: 3 distributors')).toBeInTheDocument();

    await user.clear(within(form).getByLabelText('Title'));
    await user.type(within(form).getByLabelText('Title'), 'Visit Wagholi farmers again');
    api.update.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This task was changed by someone else. Reload it and try again.'));
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    // The due time was not changed: it is sent as stored, and not checked against now.
    expect(api.update).toHaveBeenCalledWith('b1', {
      title: 'Visit Wagholi farmers again',
      taskTypeId: 'tt1',
      instructions: openDetail.instructions,
      villageId: 'v1',
      dueAt: openDetail.dueAt,
      photoRequired: true,
      expectedUpdatedAt: openDetail.updatedAt,
    });
    expect(await within(form).findByText('This task was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    api.get.mockResolvedValueOnce({ ...openDetail, title: 'Changed elsewhere', updatedAt: '2026-12-10T01:00:00.000Z' });
    await user.click(within(form).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(within(form).getByLabelText('Title')).toHaveValue('Changed elsewhere'));

    await user.click(within(form).getByRole('button', { name: 'Remove village' }));
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    expect(api.update).toHaveBeenLastCalledWith(
      'b1',
      expect.objectContaining({ villageId: null, expectedUpdatedAt: '2026-12-10T01:00:00.000Z' }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit distributor task' })).not.toBeInTheDocument());
    expect(toastSuccess).toHaveBeenCalledWith('Task updated. Distributors with open copies are notified.');
    // Back on the detail, reloaded.
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await waitFor(() => expect(api.get.mock.calls.length).toBeGreaterThanOrEqual(3));
  });
});
