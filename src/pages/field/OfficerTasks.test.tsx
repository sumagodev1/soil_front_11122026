import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminOfficerTask, AdminOfficerTaskDetail, OfficerCandidate, OfficerTaskOptions } from '@/api/tasks.api';
import { isoToLocalInput } from './taskParts';
import { chooseValue, optionLabels } from '@/test/select';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const adminTask: AdminOfficerTask = {
  id: 't1',
  batchId: 'b1',
  officer: officerRef,
  source: 'ADMIN_ASSIGNED',
  title: 'Visit Wagholi farmers',
  priority: { id: 'p1', name: 'High' },
  category: { id: 'c1', name: 'Field Work' },
  startAt: '2026-12-10T04:30:00.000Z',
  endAt: '2026-12-11T12:30:00.000Z',
  status: 'IN_PROGRESS',
  isLate: false,
  startedAt: '2026-12-10T05:00:00.000Z',
  completedAt: null,
  cancelledAt: null,
  reviewStatus: null,
  attachmentCount: 1,
  createdBy: { id: 'u1', name: 'Super Admin', kind: 'ADMIN' },
  createdAt: '2026-12-09T05:00:00.000Z',
  updatedAt: '2026-12-10T05:00:00.000Z',
};
const officerTask: AdminOfficerTask = {
  ...adminTask,
  id: 't2',
  batchId: null,
  source: 'OFFICER_CREATED',
  title: 'Prepare weekly plan',
  status: 'OVERDUE',
  isLate: true,
  priority: { id: 'p2', name: 'Low' },
  category: { id: 'c2', name: 'Office Work' },
  createdBy: { id: 'u9', name: 'Asha Patil', kind: 'OFFICER' },
};
const detail: AdminOfficerTaskDetail = {
  ...adminTask,
  description: 'Meet the farmers of Wagholi and check the soil samples.',
  attachments: [{ fileKey: 'ta/brief.pdf', fileName: 'brief.pdf', mimeType: 'application/pdf', sizeBytes: 20480 }],
  history: [
    {
      id: 'e1',
      event: 'CREATED',
      status: 'PENDING',
      by: { name: 'Super Admin', kind: 'ADMIN' },
      note: null,
      at: '2026-12-09T05:00:00.000Z',
    },
    {
      id: 'e2',
      event: 'STARTED',
      status: 'IN_PROGRESS',
      by: { name: 'Asha Patil', kind: 'OFFICER' },
      note: null,
      at: '2026-12-10T05:00:00.000Z',
    },
  ],
  completion: null,
  cancelReason: null,
  lastRemindedAt: null,
  batchSize: 3,
};
const officerDetail: AdminOfficerTaskDetail = {
  ...officerTask,
  description: 'Plan the visits of next week.',
  attachments: [],
  history: [],
  completion: null,
  cancelReason: null,
  lastRemindedAt: null,
  batchSize: 1,
};
const completedDetail: AdminOfficerTaskDetail = {
  ...detail,
  id: 't3',
  status: 'COMPLETED_LATE',
  isLate: true,
  completedAt: '2026-12-11T13:00:00.000Z',
  reviewStatus: 'NOT_REVIEWED',
  completion: {
    completionRemarks: 'Met 12 farmers and collected samples.',
    photos: [{ fileKey: 'tp/1.jpg', latitude: 18.58, longitude: 73.98, accuracyM: 12, capturedAt: '2026-12-11T12:50:00.000Z' }],
    documents: [],
    location: null,
    completedAt: '2026-12-11T13:00:00.000Z',
    isLate: true,
    review: { status: 'NOT_REVIEWED', remarks: null, by: null, at: null },
  },
};
const options: OfficerTaskOptions = {
  priorities: [
    { id: 'p1', name: 'High' },
    { id: 'p2', name: 'Low' },
  ],
  categories: [
    { id: 'c1', name: 'Field Work' },
    { id: 'c2', name: 'Office Work' },
  ],
  designations: [{ id: 'des1', name: 'Field Officer' }],
  districts: [{ id: 'dist1', name: 'Pune', path: 'Pune, Pune Division, Maharashtra' }],
};
const candidates: OfficerCandidate[] = [
  {
    id: 'of1',
    code: 'OFF-000001',
    name: 'Asha Patil',
    mobile: '9876500001',
    designation: { id: 'des1', name: 'Field Officer' },
    districts: [{ id: 'dist1', name: 'Pune' }],
    openTasks: 2,
  },
  {
    id: 'of2',
    code: 'OFF-000002',
    name: 'Vikas Shinde',
    mobile: '9876500002',
    designation: { id: 'des1', name: 'Field Officer' },
    districts: [{ id: 'dist1', name: 'Pune' }],
    openTasks: 0,
  },
];

const list = vi.fn();
const counts = vi.fn();
const optionsFn = vi.fn();
const officers = vi.fn();
const exportTasks = vi.fn();
const previewAudience = vi.fn();
const create = vi.fn();
const get = vi.fn();
const update = vi.fn();
const cancel = vi.fn();
const remind = vi.fn();
vi.mock('@/api/tasks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tasks.api')>()),
  officerTasksApi: {
    options: () => optionsFn(),
    officers: (...a: unknown[]) => officers(...a),
    list: (...a: unknown[]) => list(...a),
    counts: () => counts(),
    export: (...a: unknown[]) => exportTasks(...a),
    previewAudience: (...a: unknown[]) => previewAudience(...a),
    create: (...a: unknown[]) => create(...a),
    get: (...a: unknown[]) => get(...a),
    update: (...a: unknown[]) => update(...a),
    cancel: (...a: unknown[]) => cancel(...a),
    remind: (...a: unknown[]) => remind(...a),
  },
}));
const uploadFile = vi.fn();
const fileUrl = vi.fn();
const fileOpen = vi.fn();
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: (...a: unknown[]) => uploadFile(...a),
  filesApi: { url: (...a: unknown[]) => fileUrl(...a), open: (...a: unknown[]) => fileOpen(...a) },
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

const { OfficerTasksPage } = await import('./OfficerTasksPage');

function renderAt(url = '/field/officer-tasks') {
  const router = createMemoryRouter(
    [
      { path: '/field/officer-tasks', element: <OfficerTasksPage /> },
      { path: '/field/officer-task-reports', element: <p>Reports page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
const inHours = (h: number) => isoToLocalInput(new Date(Date.now() + h * 3_600_000).toISOString());

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [adminTask, officerTask], meta });
  counts.mockReset().mockResolvedValue({ pending: 4, inProgress: 2, overdue: 1, completedToday: 3, completedLateToday: 1, notReviewed: 5 });
  optionsFn.mockReset().mockResolvedValue(options);
  officers.mockReset().mockResolvedValue(candidates);
  exportTasks.mockReset().mockResolvedValue(undefined);
  previewAudience.mockReset().mockResolvedValue({ matched: 2, reachable: 1, withoutLogin: 1, max: 500 });
  create.mockReset().mockResolvedValue({ batchId: 'b9', created: 2, notified: 1, taskIds: ['t8', 't9'] });
  get.mockReset().mockImplementation(async (id: string) => (id === 't2' ? officerDetail : id === 't3' ? completedDetail : detail));
  update.mockReset().mockResolvedValue(detail);
  cancel
    .mockReset()
    .mockResolvedValue({ ...detail, status: 'CANCELLED', cancelledAt: '2026-12-10T06:00:00.000Z', cancelReason: 'Not needed' });
  remind.mockReset().mockResolvedValue({ ...detail, lastRemindedAt: new Date().toISOString() });
  uploadFile.mockReset().mockImplementation(async (_p: string, f: File) => `ta/${f.name}`);
  fileUrl.mockReset().mockResolvedValue('https://files.test/x');
  fileOpen.mockReset().mockResolvedValue(undefined);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<OfficerTasksPage>', () => {
  it('lists both sources with the columns, the count chips and the default sort', async () => {
    renderAt();
    const row = (await screen.findByText('Visit Wagholi farmers')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('Asha Patil')).toBeInTheDocument();
    expect(within(row).getByText('OFF-000001').parentElement).toHaveTextContent('OFF-000001 · Field Officer');
    expect(within(row).getByText('Admin Assigned')).toBeInTheDocument();
    expect(within(row).getByText('High')).toBeInTheDocument();
    expect(within(row).getByText('Field Work')).toBeInTheDocument();
    expect(within(row).getByText('In Progress')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open task Visit Wagholi farmers' })).toBeInTheDocument();
    const other = screen.getByText('Prepare weekly plan').closest('tr')!;
    expect(within(other).getByText('Officer Created')).toBeInTheDocument();
    expect(within(other).getByText('Overdue')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Task counts' });
    await waitFor(() => expect(within(chips).getByRole('button', { name: /Pending/ })).toHaveTextContent('Pending4'));
    expect(within(chips).getByText('Completed today').parentElement).toHaveTextContent('Completed today4');
    expect(within(chips).getByRole('link', { name: /Not reviewed/ })).toHaveAttribute(
      'href',
      '/field/officer-task-reports?reviewStatus=NOT_REVIEWED',
    );
  });

  it('chips and filters go to the server; an inverted period sends no request', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(within(screen.getByRole('group', { name: 'Task counts' })).getByRole('button', { name: /Overdue/ }));
    expect(lastQuery()).toMatchObject({ status: 'OVERDUE' });
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'In Progress' }));
    expect(lastQuery()).toMatchObject({ status: 'IN_PROGRESS,OVERDUE' });

    await user.selectOptions(screen.getByLabelText('Source'), 'OFFICER_CREATED');
    await waitFor(() => expect(within(screen.getByLabelText('Priority')).getByRole('option', { name: 'High' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Priority'), 'p1');
    chooseValue(screen.getByLabelText('Category'), 'c2');
    chooseValue(screen.getByLabelText('Position'), 'des1');
    await waitFor(() =>
      expect(optionLabels(screen.getByLabelText('Officer'))).toEqual(expect.arrayContaining([expect.stringMatching(/Vikas Shinde/)])),
    );
    chooseValue(screen.getByLabelText('Officer'), 'of2');
    await user.selectOptions(screen.getByLabelText('Late'), 'true');
    expect(lastQuery()).toMatchObject({
      source: 'OFFICER_CREATED',
      priorityId: 'p1',
      categoryId: 'c2',
      designationId: 'des1',
      officerId: 'of2',
      late: 'true',
    });
    expect(router.state.location.search).toContain('late=true');

    fireEvent.change(screen.getByLabelText('Period to'), { target: { value: '2026-12-01' } });
    await waitFor(() => expect(lastQuery()).toMatchObject({ to: '2026-12-01' }));
    const calls = list.mock.calls.length;
    fireEvent.change(screen.getByLabelText(/Period from/), { target: { value: '2026-12-05' } });
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Period: from must be on or before to');
    expect(list.mock.calls.length).toBe(calls);
  });

  it('Export sends the filters and the chosen format; hidden without officer_tasks:export', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-tasks?source=ADMIN_ASSIGNED');
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(exportTasks).toHaveBeenCalledWith(expect.objectContaining({ source: 'ADMIN_ASSIGNED', sortBy: 'createdAt' }), 'xlsx');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));
  });

  it('without view / create / export: no Open buttons, no Create Task, no Export', async () => {
    perms = ['officer_tasks:list'];
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    expect(screen.queryByRole('button', { name: /Open task/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Create Task/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    // No report permission: the Not reviewed chip is a figure only.
    expect(screen.queryByRole('link', { name: /Not reviewed/ })).not.toBeInTheDocument();
  });

  it("?batchId= lists one assignment's copies with a way back", async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-tasks?batchId=b1');
    await screen.findByText('Visit Wagholi farmers');
    expect(lastQuery()).toMatchObject({ batchId: 'b1' });
    await user.click(screen.getByRole('button', { name: 'Show all tasks' }));
    expect(router.state.location.search).toBe('');
  });
});

describe('?open= deep links', () => {
  it('opens the task on load; closing removes the parameter', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-tasks?open=t1&source=ADMIN_ASSIGNED');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(get).toHaveBeenCalledWith('t1');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(router.state.location.search).toBe('?source=ADMIN_ASSIGNED');
  });

  it('without officer_tasks:view: a toast, no dialog, and ?open= is removed', async () => {
    perms = ['officer_tasks:list'];
    const router = renderAt('/field/officer-tasks?open=t1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this task'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('a 403 from the load closes the dialog with the same toast', async () => {
    get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission'));
    renderAt('/field/officer-tasks?open=t1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this task'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('<OfficerTaskDetailModal>', () => {
  it('shows the task, attachments, history and the actions of an open admin task', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-tasks?open=t1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(within(dialog).getByText('Meet the farmers of Wagholi and check the soil samples.')).toBeInTheDocument();
    expect(within(dialog).getByText('Super Admin (Admin)')).toBeInTheDocument();
    expect(within(dialog).getByText(/3 officers/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Show all copies' })).toHaveAttribute('href', '/field/officer-tasks?batchId=b1');
    const history = within(dialog).getByRole('list', { name: 'History' });
    expect(within(history).getByText('Created')).toBeInTheDocument();
    expect(within(history).getByText(/Asha Patil \(Officer\)/)).toBeInTheDocument();
    expect(within(dialog).getByText('The officer has not completed this task yet.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Open brief.pdf' }));
    expect(fileOpen).toHaveBeenCalledWith('ta/brief.pdf');

    await user.click(within(dialog).getByRole('button', { name: 'Send Reminder' }));
    expect(remind).toHaveBeenCalledWith('t1');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Reminder sent to the officer.'));
    expect(within(dialog).getByText(/Last reminder/)).toBeInTheDocument();
  });

  it('a reminder within 10 minutes shows the server message', async () => {
    const user = userEvent.setup();
    remind.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'A reminder was sent less than 10 minutes ago.'));
    renderAt('/field/officer-tasks?open=t1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.click(within(dialog).getByRole('button', { name: 'Send Reminder' }));
    expect(await within(dialog).findByText('A reminder was sent less than 10 minutes ago.')).toBeInTheDocument();
  });

  it('Cancel asks for an optional reason and cancels this copy', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-tasks?open=t1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel task' }));
    await user.type(within(dialog).getByLabelText('Reason (optional)'), '  Not needed  ');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    expect(cancel).toHaveBeenCalledWith('t1', { reason: 'Not needed' });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Task cancelled. The officer is notified.'));
    expect(within(dialog).getAllByText('Cancelled').length).toBeGreaterThan(0);
    expect(within(dialog).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(list.mock.calls.length).toBeGreaterThan(1);
  });

  it('officer-created tasks are view-only (Send Reminder only)', async () => {
    renderAt('/field/officer-tasks?open=t2');
    const dialog = await screen.findByRole('dialog', { name: 'Prepare weekly plan' });
    expect(within(dialog).getByText('Officer-created tasks are view-only.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Cancel task' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Send Reminder' })).toBeInTheDocument();
  });

  it('a completed task shows its report summary and links to the review', async () => {
    renderAt('/field/officer-tasks?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(await within(dialog).findByText('Met 12 farmers and collected samples.')).toBeInTheDocument();
    expect(within(dialog).getAllByText('Completed Late').length).toBeGreaterThan(0);
    expect(within(dialog).getByText('Not Reviewed')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Open report' })).toHaveAttribute('href', '/field/officer-task-reports?open=t3');
    expect(within(dialog).queryByRole('button', { name: 'Send Reminder' })).not.toBeInTheDocument();
  });

  it('without report access the completion is shown inline (photos with location) and no link', async () => {
    perms = ['officer_tasks:list', 'officer_tasks:view'];
    renderAt('/field/officer-tasks?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(await within(dialog).findByRole('button', { name: 'Open Photo 1 full size' })).toBeInTheDocument();
    expect(within(dialog).getByText(/18.58, 73.98 · ±12 m/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('link', { name: 'Open report' })).not.toBeInTheDocument();
  });

  it('Edit opens the form with the task; a stale save offers Reload', async () => {
    const user = userEvent.setup();
    update.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This task was changed by someone else. Reload it and try again.'));
    renderAt('/field/officer-tasks?open=t1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.click(within(dialog).getByRole('button', { name: 'Edit' }));
    const form = await screen.findByRole('dialog', { name: 'Edit officer task' });
    expect(within(form).getByLabelText('Title')).toHaveValue('Visit Wagholi farmers');
    expect(within(form).getByText('brief.pdf')).toBeInTheDocument();
    expect(within(form).queryByRole('group', { name: 'Assign to' })).not.toBeInTheDocument();
    await user.clear(within(form).getByLabelText('Title'));
    await user.type(within(form).getByLabelText('Title'), 'Visit Wagholi and Lonikand');
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    expect(update).toHaveBeenCalledWith(
      't1',
      expect.objectContaining({
        title: 'Visit Wagholi and Lonikand',
        // Unchanged times are sent as stored (the past start is not re-checked).
        startAt: detail.startAt,
        endAt: detail.endAt,
        attachmentFileKeys: ['ta/brief.pdf'],
        expectedUpdatedAt: detail.updatedAt,
      }),
    );
    expect(await within(form).findByText('This task was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(within(form).getByLabelText('Title')).toHaveValue('Visit Wagholi farmers'));
    expect(get).toHaveBeenCalledTimes(2);

    update.mockResolvedValueOnce(detail);
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Task updated.'));
    // Back to the detail, reloaded.
    expect(await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' })).toBeInTheDocument();
  });
});

describe('<OfficerTaskFormModal> (create)', () => {
  it('checks the fields before saving', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Create Task/ }));
    const form = await screen.findByRole('dialog', { name: 'Create officer task' });
    await user.type(within(form).getByLabelText('Title'), 'abc');
    fireEvent.change(within(form).getByLabelText('Start date and time'), { target: { value: inHours(5) } });
    fireEvent.change(within(form).getByLabelText('End date and time'), { target: { value: inHours(2) } });
    await user.click(within(form).getByRole('button', { name: 'Create task' }));
    expect(within(form).getByText('Enter a title (5–120 characters).')).toBeInTheDocument();
    expect(within(form).getByText('Enter a description.')).toBeInTheDocument();
    expect(within(form).getByText('End date and time must be later than start date and time.')).toBeInTheDocument();
    expect(within(form).getByText('Choose a priority.')).toBeInTheDocument();
    expect(within(form).getByText('Choose a category.')).toBeInTheDocument();
    expect(within(form).getByText('Choose at least one officer.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('assigns to selected officers with a live count, attachments and the 422 field messages', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Create Task/ }));
    const form = await screen.findByRole('dialog', { name: 'Create officer task' });
    await user.type(within(form).getByLabelText('Title'), 'Collect soil samples');
    await user.type(within(form).getByLabelText('Description'), 'Collect 5 samples per village.');
    const start = inHours(1);
    const end = inHours(26);
    fireEvent.change(within(form).getByLabelText('Start date and time'), { target: { value: start } });
    fireEvent.change(within(form).getByLabelText('End date and time'), { target: { value: end } });
    await waitFor(() => expect(within(within(form).getByLabelText('Priority')).getByRole('option', { name: 'High' })).toBeInTheDocument());
    await user.selectOptions(within(form).getByLabelText('Priority'), 'p1');
    chooseValue(within(form).getByLabelText('Category'), 'c1');

    // Attachments: type (by the drop box) and count checked before upload.
    const input = within(form).getByLabelText('Attachment files') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'virus.exe')] } });
    expect(await within(form).findByText('Only PDF, JPG, PNG, DOC, DOCX, XLS, XLSX files can be uploaded here.')).toBeInTheDocument();
    expect(uploadFile).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [new File(['x'], 'plan.pdf', { type: 'application/pdf' })] } });
    expect(await within(form).findByText('plan.pdf')).toBeInTheDocument();
    expect(uploadFile).toHaveBeenCalledWith('TASK_ATTACHMENT', expect.any(File));
    const six = Array.from({ length: 5 }, (_, i) => new File(['x'], `f${i}.pdf`));
    fireEvent.change(input, { target: { files: six } });
    expect(await within(form).findByText('Attach up to 5 files.')).toBeInTheDocument();

    await waitFor(() => expect(within(form).getByRole('checkbox', { name: /Vikas Shinde/ })).toBeInTheDocument());
    await user.click(within(form).getByRole('checkbox', { name: /Asha Patil/ }));
    await user.click(within(form).getByRole('checkbox', { name: /Vikas Shinde/ }));
    expect(within(form).getByRole('list', { name: 'Selected officers' })).toHaveTextContent('Asha Patil (OFF-000001)');
    expect(await within(form).findByText('2 officers')).toBeInTheDocument();
    expect(previewAudience).toHaveBeenLastCalledWith({ mode: 'SELECTED', officerIds: ['of1', 'of2'] });

    create.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'body.audience.officerIds.1', message: 'OFF-000002 is not an active officer.' },
      ]),
    );
    await user.click(within(form).getByRole('button', { name: 'Create task' }));
    expect(await within(form).findByText('OFF-000002 is not an active officer.')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith({
      title: 'Collect soil samples',
      description: 'Collect 5 samples per village.',
      startAt: new Date(start).toISOString(),
      endAt: new Date(end).toISOString(),
      priorityId: 'p1',
      categoryId: 'c1',
      attachmentFileKeys: ['ta/plan.pdf'],
      audience: { mode: 'SELECTED', officerIds: ['of1', 'of2'] },
    });

    await user.click(within(form).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Task assigned to 2 officers.'));
    expect(screen.queryByRole('dialog', { name: 'Create officer task' })).not.toBeInTheDocument();
  });

  it('after Create Task the list goes back to page 1, newest first, so the new task is the top row', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-tasks?page=2&sortBy=endAt&sortOrder=asc');
    await screen.findByText('Visit Wagholi farmers');
    expect(lastQuery()).toMatchObject({ page: 2, sortBy: 'endAt', sortOrder: 'asc' });

    await user.click(screen.getByRole('button', { name: /Create Task/ }));
    const form = await screen.findByRole('dialog', { name: 'Create officer task' });
    await user.type(within(form).getByLabelText('Title'), 'Collect soil samples');
    await user.type(within(form).getByLabelText('Description'), 'Collect 5 samples per village.');
    fireEvent.change(within(form).getByLabelText('Start date and time'), { target: { value: inHours(1) } });
    fireEvent.change(within(form).getByLabelText('End date and time'), { target: { value: inHours(26) } });
    await waitFor(() => expect(within(within(form).getByLabelText('Priority')).getByRole('option', { name: 'High' })).toBeInTheDocument());
    await user.selectOptions(within(form).getByLabelText('Priority'), 'p1');
    chooseValue(within(form).getByLabelText('Category'), 'c1');
    await waitFor(() => expect(within(form).getByRole('checkbox', { name: /Asha Patil/ })).toBeInTheDocument());
    await user.click(within(form).getByRole('checkbox', { name: /Asha Patil/ }));
    await user.click(within(form).getByRole('button', { name: 'Create task' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Create officer task' })).not.toBeInTheDocument());

    await waitFor(() => expect(lastQuery()).toMatchObject({ page: 1, sortBy: 'createdAt', sortOrder: 'desc' }));
    expect(router.state.location.search).toBe('');
  });

  it('By Position / District: 0 matching officers blocks Save', async () => {
    const user = userEvent.setup();
    previewAudience.mockResolvedValue({ matched: 0, reachable: 0, withoutLogin: 0, max: 500 });
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.click(screen.getByRole('button', { name: /Create Task/ }));
    const form = await screen.findByRole('dialog', { name: 'Create officer task' });
    await user.click(within(form).getByRole('button', { name: 'By Position / District' }));
    await user.click(await within(form).findByRole('checkbox', { name: 'Pune, Pune Division, Maharashtra' }));
    expect(await within(form).findByText('No active officers match this audience.')).toBeInTheDocument();
    expect(previewAudience).toHaveBeenLastCalledWith({ mode: 'FILTERED', designationIds: [], districtIds: ['dist1'] });
    expect(within(form).getByRole('button', { name: 'Create task' })).toBeDisabled();
  });
});
