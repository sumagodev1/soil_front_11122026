import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { AdminOfficerTaskDetail, DailyWorkOfficer, DailyWorkReport } from '@/api/tasks.api';
import { dailyRangeError } from './officerTaskParts';
import { istToday } from './taskParts';

const today = istToday();
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const report: DailyWorkReport = {
  date: today,
  officer: officerRef,
  counts: { completed: 1, completedLate: 1, inProgress: 0, pending: 1, overdue: 1 },
  tasks: [
    {
      taskId: 't4',
      title: 'Follow up distributor stock',
      source: 'OFFICER_CREATED',
      priority: { id: 'p2', name: 'Low' },
      category: { id: 'c2', name: 'Distributor Support' },
      startAt: '2026-12-08T04:30:00.000Z',
      endAt: '2026-12-09T12:30:00.000Z',
      status: 'OVERDUE',
      completedAt: null,
      completionRemarks: null,
      reviewStatus: null,
    },
    {
      taskId: 't5',
      title: 'Plan village meeting',
      source: 'ADMIN_ASSIGNED',
      priority: { id: 'p1', name: 'High' },
      category: { id: 'c1', name: 'Field Work' },
      startAt: '2026-12-10T04:30:00.000Z',
      endAt: '2026-12-12T12:30:00.000Z',
      status: 'PENDING',
      completedAt: null,
      completionRemarks: null,
      reviewStatus: null,
    },
    {
      taskId: 't3',
      title: 'Visit Wagholi farmers',
      source: 'ADMIN_ASSIGNED',
      priority: { id: 'p1', name: 'High' },
      category: { id: 'c1', name: 'Field Work' },
      startAt: '2026-12-10T04:30:00.000Z',
      endAt: '2026-12-11T12:30:00.000Z',
      status: 'COMPLETED_LATE',
      completedAt: '2026-12-11T13:00:00.000Z',
      completionRemarks: 'Met 12 farmers and collected samples.',
      reviewStatus: 'NOT_REVIEWED',
    },
  ],
};
const deactivated: DailyWorkReport = {
  ...report,
  officer: { id: 'of5', code: 'OFF-000005', name: 'Ramesh Kale', designation: null, status: 'DEACTIVATED' },
  counts: { completed: 1, completedLate: 0, inProgress: 0, pending: 0, overdue: 0 },
  tasks: [{ ...report.tasks[2]!, taskId: 't7', title: 'Old task', status: 'COMPLETED', reviewStatus: 'REVIEWED' }],
};
const officers: DailyWorkOfficer[] = [
  { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', status: 'ACTIVE', designation: { id: 'des1', name: 'Field Officer' } },
  { id: 'of5', code: 'OFF-000005', name: 'Ramesh Kale', status: 'DEACTIVATED', designation: { id: 'des2', name: 'Senior Officer' } },
];
const detail = {
  id: 't3',
  title: 'Visit Wagholi farmers',
  officer: officerRef,
  source: 'ADMIN_ASSIGNED',
  priority: { id: 'p1', name: 'High' },
  category: { id: 'c1', name: 'Field Work' },
  startAt: '2026-12-10T04:30:00.000Z',
  endAt: '2026-12-11T12:30:00.000Z',
  status: 'COMPLETED_LATE',
  isLate: true,
  description: 'Meet the farmers.',
  completion: {
    completionRemarks: 'Met 12 farmers and collected samples.',
    photos: [],
    documents: [],
    location: null,
    completedAt: '2026-12-11T13:00:00.000Z',
    isLate: true,
    review: { status: 'NOT_REVIEWED', remarks: null, by: null, at: null },
  },
} as unknown as AdminOfficerTaskDetail;

const list = vi.fn();
const summary = vi.fn();
const exportDaily = vi.fn();
const officersFn = vi.fn();
const getReport = vi.fn();
vi.mock('@/api/tasks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tasks.api')>()),
  dailyWorkReportsApi: {
    officers: () => officersFn(),
    list: (...a: unknown[]) => list(...a),
    summary: (...a: unknown[]) => summary(...a),
    export: (...a: unknown[]) => exportDaily(...a),
  },
  officerTaskReportsApi: { get: (...a: unknown[]) => getReport(...a), evidence: vi.fn(), review: vi.fn() },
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

const { DailyWorkReportsPage } = await import('./DailyWorkReportsPage');

function renderAt(url = '/field/daily-work-reports') {
  const router = createMemoryRouter(
    [
      { path: '/field/daily-work-reports', element: <DailyWorkReportsPage /> },
      { path: '/field/officer-tasks', element: <p>Officer tasks page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [report, deactivated], meta: { page: 1, limit: 20, total: 2, totalPages: 1 } });
  summary.mockReset().mockResolvedValue({ completed: 2, completedLate: 1, inProgress: 0, pending: 1, overdue: 1 });
  exportDaily.mockReset().mockResolvedValue(undefined);
  officersFn.mockReset().mockResolvedValue(officers);
  getReport.mockReset().mockResolvedValue(detail);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('dailyRangeError', () => {
  it('mirrors the server rules', () => {
    expect(dailyRangeError('2026-12-01', '2026-12-31', '2026-12-31')).toBeNull();
    expect(dailyRangeError('2026-12-01', '2027-01-01', '2027-01-05')).toBe('Choose a range of 31 days or fewer.');
    expect(dailyRangeError('2026-12-05', '2026-12-01', '2026-12-31')).toBe('From must be on or before to');
    expect(dailyRangeError('2026-12-05', '2026-12-11', '2026-12-10')).toBe('Reports are available for today and earlier dates.');
    expect(dailyRangeError('', '2026-12-01', '2026-12-10')).toBe('Choose both dates.');
  });
});

describe('<DailyWorkReportsPage>', () => {
  it('shows today for all officers: the summary, one card per officer and date with counts and lines', async () => {
    renderAt();
    await screen.findByText('Follow up distributor stock');
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ from: today, to: today, page: 1, limit: 20 }), expect.anything());
    expect(lastQuery()).not.toHaveProperty('sortBy');
    expect(summary).toHaveBeenCalledWith({ from: today, to: today });
    const chips = screen.getByRole('group', { name: 'Summary' });
    await waitFor(() => expect(within(chips).getByText('Completed').parentElement).toHaveTextContent('Completed2'));

    const card = screen.getByRole('region', { name: new RegExp(`^Asha Patil`) });
    expect(within(within(card).getByRole('list', { name: 'Counts' })).getByText('Completed Late 1')).toBeInTheDocument();
    const rows = within(card).getAllByRole('row').slice(1);
    expect(rows.map((r) => within(r).getAllByRole('cell')[0]!.textContent)).toEqual([
      'Follow up distributor stock',
      'Plan village meeting',
      'Visit Wagholi farmers',
    ]);
    expect(within(rows[2]!).getByText('Met 12 farmers and collected samples.')).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Not Reviewed')).toBeInTheDocument();
    const old = screen.getByRole('region', { name: /^Ramesh Kale/ });
    expect(within(old).getByText('Deactivated')).toBeInTheDocument();

    const officer = screen.getByLabelText('Officer');
    await waitFor(() =>
      expect(within(officer).getByRole('option', { name: 'Ramesh Kale (OFF-000005) · deactivated' })).toBeInTheDocument(),
    );
    expect(within(officer).getAllByRole('option')[0]).toHaveTextContent('All Officers');
    expect(within(screen.getByLabelText('Position')).getByRole('option', { name: 'Senior Officer' })).toBeInTheDocument();
  });

  it('View applies the filters; the date rules are checked before any request', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Follow up distributor stock');
    const calls = list.mock.calls.length;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-03-01' } });
    await user.click(screen.getByRole('button', { name: 'View' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a range of 31 days or fewer.');
    expect(list.mock.calls.length).toBe(calls);

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2999-01-01' } });
    await user.click(screen.getByRole('button', { name: 'View' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Reports are available for today and earlier dates.');

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-01-20' } });
    await waitFor(() => expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: /Asha Patil/ })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Officer'), 'of1');
    await user.selectOptions(screen.getByLabelText('Position'), 'des1');
    await user.click(screen.getByRole('button', { name: 'View' }));
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ officerId: 'of1', designationId: 'des1', from: '2026-01-01', to: '2026-01-20' }),
    );
    expect(summary).toHaveBeenLastCalledWith({ officerId: 'of1', designationId: 'des1', from: '2026-01-01', to: '2026-01-20' });
    expect(router.state.location.search).toContain('from=2026-01-01');

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(exportDaily).toHaveBeenCalledWith({ officerId: 'of1', designationId: 'des1', from: '2026-01-01', to: '2026-01-20' }, 'xlsx');
  });

  it('an empty selection says so', async () => {
    list.mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    renderAt();
    expect(await screen.findByText('No tasks for this selection.')).toBeInTheDocument();
  });

  it('an invalid range in the address shows the rule instead of a request', async () => {
    renderAt('/field/daily-work-reports?from=2026-01-01&to=2026-03-01');
    expect(await screen.findByText('Choose a range of 31 days or fewer.')).toBeInTheDocument();
    expect(list).not.toHaveBeenCalled();
    expect(summary).not.toHaveBeenCalled();
  });

  it('Open Task: the report of a completed line, else the task on Officer Tasks', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Follow up distributor stock');
    await user.click(screen.getByRole('button', { name: 'Open task Visit Wagholi farmers' }));
    const dialog = await screen.findByRole('dialog', { name: 'Visit Wagholi farmers' });
    expect(getReport).toHaveBeenCalledWith('t3');
    expect(await within(dialog).findByText('Met 12 farmers and collected samples.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    await user.click(screen.getByRole('button', { name: 'Open task Plan village meeting' }));
    expect(router.state.location.pathname).toBe('/field/officer-tasks');
    expect(router.state.location.search).toBe('?open=t5');
  });

  it('Open Task needs the report or task permissions; Export needs officer_daily_reports:export', async () => {
    perms = ['officer_daily_reports:list', 'officer_task_reports:view'];
    renderAt();
    await screen.findByText('Follow up distributor stock');
    expect(screen.getByRole('button', { name: 'Open task Visit Wagholi farmers' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open task Plan village meeting' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
  });
});
