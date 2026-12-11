import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminOfficerTaskDetail, DailyWorkOfficer, OfficerTaskReport } from '@/api/tasks.api';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const report: OfficerTaskReport = {
  taskId: 't3',
  title: 'Visit Wagholi farmers',
  officer: officerRef,
  source: 'ADMIN_ASSIGNED',
  priority: { id: 'p1', name: 'High' },
  category: { id: 'c1', name: 'Field Work' },
  endAt: '2026-12-11T12:30:00.000Z',
  completedAt: '2026-12-11T13:00:00.000Z',
  status: 'COMPLETED_LATE',
  isLate: true,
  reviewStatus: 'NOT_REVIEWED',
  reviewedAt: null,
  photoCount: 1,
  documentCount: 1,
};
const detail: AdminOfficerTaskDetail = {
  id: 't3',
  batchId: 'b1',
  officer: officerRef,
  source: 'ADMIN_ASSIGNED',
  title: 'Visit Wagholi farmers',
  priority: { id: 'p1', name: 'High' },
  category: { id: 'c1', name: 'Field Work' },
  startAt: '2026-12-10T04:30:00.000Z',
  endAt: '2026-12-11T12:30:00.000Z',
  status: 'COMPLETED_LATE',
  isLate: true,
  startedAt: '2026-12-10T05:00:00.000Z',
  completedAt: '2026-12-11T13:00:00.000Z',
  cancelledAt: null,
  reviewStatus: 'NOT_REVIEWED',
  attachmentCount: 0,
  createdBy: { id: 'u1', name: 'Super Admin', kind: 'ADMIN' },
  createdAt: '2026-12-09T05:00:00.000Z',
  updatedAt: '2026-12-11T13:00:00.000Z',
  description: 'Meet the farmers of Wagholi.',
  attachments: [],
  history: [],
  completion: {
    completionRemarks: 'Met 12 farmers and collected samples.',
    photos: [{ fileKey: 'tp/1.jpg', latitude: 18.58, longitude: 73.98, accuracyM: 12.4, capturedAt: '2026-12-11T12:50:00.000Z' }],
    documents: [{ fileKey: 'td/list.pdf', fileName: 'farmer-list.pdf', mimeType: 'application/pdf', sizeBytes: 2048 }],
    location: { latitude: 18.58, longitude: 73.98, address: 'Wagholi, Pune' },
    completedAt: '2026-12-11T13:00:00.000Z',
    isLate: true,
    review: { status: 'NOT_REVIEWED', remarks: null, by: null, at: null },
  },
  cancelReason: null,
  lastRemindedAt: null,
  batchSize: 1,
};
const reviewed: AdminOfficerTaskDetail = {
  ...detail,
  reviewStatus: 'REVIEWED',
  completion: {
    ...detail.completion!,
    review: { status: 'REVIEWED', remarks: 'Good work', by: { id: 'u1', name: 'Super Admin' }, at: '2026-12-12T05:00:00.000Z' },
  },
};
const dailyOfficers: DailyWorkOfficer[] = [
  { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', status: 'ACTIVE', designation: { id: 'des1', name: 'Field Officer' } },
  { id: 'of5', code: 'OFF-000005', name: 'Ramesh Kale', status: 'DEACTIVATED', designation: null },
];

const list = vi.fn();
const exportReports = vi.fn();
const get = vi.fn();
const review = vi.fn();
const evidence = vi.fn();
const options = vi.fn();
const taskOfficers = vi.fn();
const officersDaily = vi.fn();
vi.mock('@/api/tasks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tasks.api')>()),
  officerTaskReportsApi: {
    list: (...a: unknown[]) => list(...a),
    export: (...a: unknown[]) => exportReports(...a),
    get: (...a: unknown[]) => get(...a),
    review: (...a: unknown[]) => review(...a),
    evidence: (...a: unknown[]) => evidence(...a),
  },
  officerTasksApi: { options: () => options(), officers: (...a: unknown[]) => taskOfficers(...a) },
  dailyWorkReportsApi: { officers: () => officersDaily() },
}));
const fileUrl = vi.fn();
const fileOpen = vi.fn();
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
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

const { OfficerTaskReportsPage } = await import('./OfficerTaskReportsPage');

function renderAt(url = '/field/officer-task-reports') {
  const router = createMemoryRouter([{ path: '/field/officer-task-reports', element: <OfficerTaskReportsPage /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [report], meta });
  exportReports.mockReset().mockResolvedValue(undefined);
  get.mockReset().mockResolvedValue(detail);
  review.mockReset().mockResolvedValue(reviewed);
  evidence.mockReset().mockResolvedValue({
    files: [
      {
        fileKey: 'tp/1.jpg',
        fileName: 'photo-1.jpg',
        kind: 'PHOTO',
        mimeType: 'image/jpeg',
        sizeBytes: 204800,
        url: 'https://files.test/photo-1.jpg?t=1',
        latitude: 18.58,
        longitude: 73.98,
        capturedAt: '2026-12-11T12:50:00.000Z',
      },
      {
        fileKey: 'td/list.pdf',
        fileName: 'farmer-list.pdf',
        kind: 'DOCUMENT',
        mimeType: 'application/pdf',
        sizeBytes: 2048,
        url: 'https://files.test/list.pdf?t=1',
        latitude: null,
        longitude: null,
        capturedAt: null,
      },
    ],
  });
  options.mockReset().mockResolvedValue({
    priorities: [{ id: 'p1', name: 'High' }],
    categories: [{ id: 'c1', name: 'Field Work' }],
    designations: [{ id: 'des1', name: 'Field Officer' }],
    districts: [],
  });
  taskOfficers.mockReset().mockResolvedValue([]);
  officersDaily.mockReset().mockResolvedValue(dailyOfficers);
  fileUrl.mockReset().mockResolvedValue('https://files.test/x');
  fileOpen.mockReset().mockResolvedValue(undefined);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<OfficerTaskReportsPage>', () => {
  it('lists Not Reviewed reports by default with the columns', async () => {
    renderAt();
    const row = (await screen.findByText('Visit Wagholi farmers')).closest('tr')!;
    expect(lastQuery()).toMatchObject({ reviewStatus: 'NOT_REVIEWED', sortBy: 'completedAt', sortOrder: 'desc' });
    expect(within(row).getByText('High · Field Work')).toBeInTheDocument();
    expect(within(row).getByText('Asha Patil')).toBeInTheDocument();
    expect(within(row).getByText('Admin Assigned')).toBeInTheDocument();
    expect(within(row).getByText('Late')).toBeInTheDocument();
    expect(within(row).getByText('Not Reviewed')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open report Visit Wagholi farmers' })).toBeInTheDocument();
    // Deactivated officers keep their reports.
    await waitFor(() =>
      expect(
        within(screen.getByLabelText('Officer')).getByRole('option', { name: 'Ramesh Kale (OFF-000005) · deactivated' }),
      ).toBeInTheDocument(),
    );
    expect(taskOfficers).not.toHaveBeenCalled();
  });

  it('review status All drops the filter; the other filters and the export follow', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    await user.selectOptions(screen.getByLabelText('Review status'), 'ALL');
    expect(lastQuery()).not.toHaveProperty('reviewStatus');
    await user.selectOptions(screen.getByLabelText('Review status'), 'REVIEWED');
    expect(lastQuery()).toMatchObject({ reviewStatus: 'REVIEWED' });
    await user.selectOptions(screen.getByLabelText('Source'), 'OFFICER_CREATED');
    await user.selectOptions(screen.getByLabelText('Late'), 'false');
    await waitFor(() => expect(within(screen.getByLabelText('Priority')).getByRole('option', { name: 'High' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Priority'), 'p1');
    expect(lastQuery()).toMatchObject({ source: 'OFFICER_CREATED', late: 'false', priorityId: 'p1' });

    await user.selectOptions(screen.getByLabelText('Review status'), '');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(exportReports).toHaveBeenCalledWith(
      expect.objectContaining({ reviewStatus: 'NOT_REVIEWED', source: 'OFFICER_CREATED', priorityId: 'p1' }),
      'csv',
    );
  });

  it('without officer task lists: the officer, position, priority and category filters need their lists', async () => {
    perms = ['officer_task_reports:list'];
    renderAt();
    await screen.findByText('Visit Wagholi farmers');
    expect(screen.queryByLabelText('Officer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Priority')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open report/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(options).not.toHaveBeenCalled();
    expect(officersDaily).not.toHaveBeenCalled();
  });
});

describe('<OfficerTaskReportModal>', () => {
  it('?open= shows the report: remarks, photo with location, document, location and the Completed Late note', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(get).toHaveBeenCalledWith('t3');
    expect(within(dialog).getByText('Met 12 farmers and collected samples.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Open Photo 1 full size' })).toBeInTheDocument();
    expect(within(dialog).getByText(/18.58, 73.98 · ±12 m/)).toBeInTheDocument();
    expect(within(dialog).getAllByRole('link', { name: /Open in Google Maps/ })[0]).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=18.58,73.98',
    );
    expect(within(dialog).getByText(/Wagholi, Pune/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Completed after the end time/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Open farmer-list.pdf' }));
    expect(fileOpen).toHaveBeenCalledWith('td/list.pdf');
    expect(within(dialog).getByText(/Review never changes the officer's report or the task status./)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('');
  });

  it('Download Evidence lists short-lived links', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.click(within(dialog).getByRole('button', { name: 'Download Evidence' }));
    expect(evidence).toHaveBeenCalledWith('t3');
    const files = await within(dialog).findByRole('list', { name: 'Evidence files' });
    expect(within(files).getByRole('link', { name: /photo-1.jpg/ })).toHaveAttribute('href', 'https://files.test/photo-1.jpg?t=1');
    expect(within(files).getByRole('link', { name: /farmer-list.pdf/ })).toHaveAttribute('href', 'https://files.test/list.pdf?t=1');
    expect(within(files).getByText(/Photo · 200 KB/)).toBeInTheDocument();
  });

  it('Mark Reviewed sends the trimmed remarks and shows the review', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.type(within(dialog).getByLabelText('Review remarks (optional)'), '  Good work  ');
    expect(within(dialog).getByText(/^9 \/ 500/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Mark Reviewed' }));
    expect(review).toHaveBeenCalledWith('t3', { remarks: 'Good work' });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Report marked as reviewed.'));
    expect(within(dialog).getByText('Good work')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Mark Reviewed' })).not.toBeInTheDocument();
    // The list reloads.
    expect(list.mock.calls.length).toBeGreaterThan(1);
  });

  it('already reviewed (409) shows the message with Reload', async () => {
    const user = userEvent.setup();
    review.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This report is already reviewed.'));
    renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark Reviewed' }));
    expect(review).toHaveBeenCalledWith('t3', {});
    expect(await within(dialog).findByText('This report is already reviewed.')).toBeInTheDocument();
    get.mockResolvedValueOnce(reviewed);
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(await within(dialog).findByText('Good work')).toBeInTheDocument();
  });

  it('without approve: no review form', async () => {
    perms = ['officer_task_reports:list', 'officer_task_reports:view'];
    renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(within(dialog).queryByRole('button', { name: 'Mark Reviewed' })).not.toBeInTheDocument();
    expect(within(dialog).getByText('Not reviewed yet.')).toBeInTheDocument();
  });

  it('no access: a toast and no dialog (permission or 403)', async () => {
    perms = ['officer_task_reports:list'];
    const router = renderAt('/field/officer-task-reports?open=t3');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this task report'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(get).not.toHaveBeenCalled();

    perms = 'all';
    toastError.mockReset();
    get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission'));
    await router.navigate('/field/officer-task-reports?open=t3');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this task report'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('a task without a report shows the server message', async () => {
    get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'This task has no report yet.'));
    renderAt('/field/officer-task-reports?open=t3');
    const dialog = await screen.findByRole('dialog', { name: 'Task report' });
    expect(await within(dialog).findByText('This task has no report yet.')).toBeInTheDocument();
  });
});
