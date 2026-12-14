import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { WeeklyReport, WeeklyReportDetail } from '@/api/officerOps.api';
import { chooseValue, optionLabels } from '@/test/select';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const submitted: WeeklyReport = {
  id: 'r1',
  officer: officerRef,
  submittedAt: '2026-12-07T12:00:00.000Z',
  fileCount: 2,
  coveredDistributorCount: 3,
  status: 'SUBMITTED',
  reviewedAt: null,
  clarificationAt: null,
};
const reviewed: WeeklyReport = {
  ...submitted,
  id: 'r2',
  officer: { ...officerRef, id: 'of2', code: 'OFF-000002', name: 'Vikas Shinde' },
  status: 'REVIEWED',
  fileCount: 1,
  coveredDistributorCount: 0,
  reviewedAt: '2026-12-08T05:00:00.000Z',
};
const detail: WeeklyReportDetail = {
  ...submitted,
  files: [
    { fileKey: 'wr/week49.pdf', fileName: 'week49.pdf', mimeType: 'application/pdf', sizeBytes: 204800 },
    { fileKey: 'wr/sales.xlsx', fileName: 'sales.xlsx', mimeType: 'application/vnd.ms-excel', sizeBytes: 10240 },
  ],
  additionalInformation: 'Two distributors were travelling.',
  coveredDistributors: [{ id: 'd1', code: 'DST-000001', businessName: 'Green Agro', tier: { id: 'ti1', name: 'DSC' } }],
  review: null,
  clarification: null,
  updatedAt: '2026-12-07T12:00:00.000Z',
};
const person = { id: 'u1', name: 'Super Admin' };

const list = vi.fn();
const counts = vi.fn();
const officers = vi.fn();
const exportFn = vi.fn();
const get = vi.fn();
const files = vi.fn();
const review = vi.fn();
const requestClarification = vi.fn();
vi.mock('@/api/officerOps.api', async (orig) => ({
  ...(await orig<typeof import('@/api/officerOps.api')>()),
  weeklyReportsApi: {
    officers: () => officers(),
    counts: () => counts(),
    list: (...a: unknown[]) => list(...a),
    export: (...a: unknown[]) => exportFn(...a),
    get: (...a: unknown[]) => get(...a),
    files: (...a: unknown[]) => files(...a),
    review: (...a: unknown[]) => review(...a),
    requestClarification: (...a: unknown[]) => requestClarification(...a),
  },
}));
const fileOpen = vi.fn();
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn().mockResolvedValue('https://files.test/x'), open: (...a: unknown[]) => fileOpen(...a) },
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

const { WeeklyReportsPage } = await import('./WeeklyReportsPage');

function renderAt(url = '/field/weekly-reports') {
  const router = createMemoryRouter([{ path: '/field/weekly-reports', element: <WeeklyReportsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
let anchorClick: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [submitted, reviewed], meta });
  counts.mockReset().mockResolvedValue({ submitted: 6, reviewed: 20, clarificationRequired: 2 });
  officers.mockReset().mockResolvedValue([
    { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', status: 'ACTIVE' },
    { id: 'of2', code: 'OFF-000002', name: 'Vikas Shinde', status: 'DEACTIVATED' },
  ]);
  exportFn.mockReset().mockResolvedValue(undefined);
  get.mockReset().mockImplementation(async (id: string) =>
    id === 'r2'
      ? {
          ...detail,
          ...reviewed,
          coveredDistributors: [],
          review: { remarks: 'Looks good.', by: person, at: '2026-12-08T05:00:00.000Z' },
        }
      : detail,
  );
  files.mockReset().mockResolvedValue({
    files: detail.files.map((f) => ({ ...f, url: `https://files.test/${f.fileName}` })),
  });
  review.mockReset().mockImplementation(async (_id: string, body: { remarks?: string }) => ({
    ...detail,
    status: 'REVIEWED',
    reviewedAt: '2026-12-10T05:00:00.000Z',
    review: { remarks: body.remarks ?? null, by: person, at: '2026-12-10T05:00:00.000Z' },
  }));
  requestClarification.mockReset().mockImplementation(async (_id: string, body: { remarks: string }) => ({
    ...detail,
    status: 'CLARIFICATION_REQUIRED',
    clarificationAt: '2026-12-10T05:00:00.000Z',
    clarification: { remarks: body.remarks, by: person, at: '2026-12-10T05:00:00.000Z' },
  }));
  fileOpen.mockReset().mockResolvedValue(undefined);
  distributorList.mockReset().mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
  toastSuccess.mockReset();
  toastError.mockReset();
  anchorClick = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
});
afterEach(() => anchorClick.mockRestore());

describe('<WeeklyReportsPage>', () => {
  it('lists reports with files, covered distributors and status; counts filter by status', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('Asha Patil')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'submittedAt', sortOrder: 'desc' }), expect.anything());
    expect(within(row).getByText('Submitted')).toBeInTheDocument();
    expect(within(row).getByText('2')).toBeInTheDocument();
    expect(within(row).getByText('3')).toBeInTheDocument();
    const other = screen.getByText('Vikas Shinde').closest('tr')!;
    expect(within(other).getByText('Reviewed')).toBeInTheDocument();
    expect(within(other).getByText(/^Reviewed .+/)).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Report counts' });
    await waitFor(() => expect(within(chips).getByRole('button', { name: /Clarification required/ })).toHaveTextContent('2'));
    await user.click(within(chips).getByRole('button', { name: /Clarification required/ }));
    expect(lastQuery()).toMatchObject({ status: 'CLARIFICATION_REQUIRED' });
  });

  it('officer, status, date filters and Export', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Asha Patil', { selector: 'p' });
    await waitFor(() =>
      expect(optionLabels(screen.getByLabelText('Officer'))).toEqual(
        expect.arrayContaining([expect.stringMatching(/Vikas Shinde.*deactivated/)]),
      ),
    );
    chooseValue(screen.getByLabelText('Officer'), 'of2');
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Submitted' }));
    fireEvent.change(screen.getByLabelText(/Submitted from/), { target: { value: '2026-12-01' } });
    await waitFor(() => expect(lastQuery()).toMatchObject({ officerId: 'of2', status: 'SUBMITTED', from: '2026-12-01' }));
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(exportFn).toHaveBeenCalledWith(expect.objectContaining({ officerId: 'of2', status: 'SUBMITTED', from: '2026-12-01' }), 'xlsx');
    expect(screen.getByRole('combobox', { name: /distributor/i })).toBeInTheDocument();
  });

  it('list permission only: no Open, Export or distributor filter', async () => {
    perms = ['weekly_reports:list'];
    renderAt();
    await screen.findByText('Vikas Shinde', { selector: 'p' });
    expect(screen.queryByRole('button', { name: /Open report/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /distributor/i })).not.toBeInTheDocument();
  });
});

describe('Weekly report detail', () => {
  it('?open= shows files, additional information and covered distributors; files open and Download all', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/weekly-reports?open=r1');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Asha Patil' });
    expect(within(dialog).getByText('Two distributors were travelling.')).toBeInTheDocument();
    expect(within(dialog).getByText('Green Agro')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Open week49.pdf' }));
    expect(fileOpen).toHaveBeenCalledWith('wr/week49.pdf');
    await user.click(within(dialog).getByRole('button', { name: /Download all/ }));
    await waitFor(() => expect(files).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(2));
    const links = within(dialog).getByRole('list', { name: 'Download links' });
    expect(within(links).getByRole('link', { name: 'sales.xlsx' })).toHaveAttribute('href', 'https://files.test/sales.xlsx');
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('');
  });

  it('Mark Reviewed with optional remarks', async () => {
    const user = userEvent.setup();
    renderAt('/field/weekly-reports?open=r1');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Asha Patil' });
    await user.type(within(dialog).getByLabelText('Review remarks (optional)'), 'Thanks, noted.');
    await user.click(within(dialog).getByRole('button', { name: 'Mark Reviewed' }));
    await waitFor(() =>
      expect(review).toHaveBeenCalledWith('r1', { remarks: 'Thanks, noted.', expectedUpdatedAt: '2026-12-07T12:00:00.000Z' }),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Report marked reviewed. The officer is notified.');
    expect(await within(dialog).findByText('Thanks, noted.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Mark Reviewed' })).not.toBeInTheDocument();
    await waitFor(() => expect(counts).toHaveBeenCalledTimes(2));
  });

  it('Request Clarification needs remarks of 10–500 and then hides itself', async () => {
    const user = userEvent.setup();
    renderAt('/field/weekly-reports?open=r1');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Asha Patil' });
    await user.click(within(dialog).getByRole('button', { name: 'Request Clarification' }));
    await user.click(within(dialog).getByRole('button', { name: 'Request Clarification' }));
    expect(within(dialog).getByText('Remarks is required.')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Clarification remarks'), 'Please add the sales figures of Green Agro.');
    await user.click(within(dialog).getByRole('button', { name: 'Request Clarification' }));
    await waitFor(() =>
      expect(requestClarification).toHaveBeenCalledWith('r1', {
        remarks: 'Please add the sales figures of Green Agro.',
        expectedUpdatedAt: '2026-12-07T12:00:00.000Z',
      }),
    );
    expect(await within(dialog).findByText('Clarification requested')).toBeInTheDocument();
    expect(within(dialog).getByText('Clarification Required')).toBeInTheDocument();
    // A report waiting for clarification can still be marked reviewed, but not asked again.
    expect(within(dialog).getByRole('button', { name: 'Mark Reviewed' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Request Clarification' })).not.toBeInTheDocument();
  });

  it('a stale review shows the 409 with Reload', async () => {
    review.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This report was changed by someone else. Reload it and try again.'));
    const user = userEvent.setup();
    renderAt('/field/weekly-reports?open=r1');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Asha Patil' });
    await user.click(within(dialog).getByRole('button', { name: 'Mark Reviewed' }));
    expect(await within(dialog).findByText(/changed by someone else/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('without weekly_reports:approve: no review actions', async () => {
    perms = ['weekly_reports:list', 'weekly_reports:view'];
    renderAt('/field/weekly-reports?open=r1');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Asha Patil' });
    expect(within(dialog).queryByRole('button', { name: 'Mark Reviewed' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Request Clarification' })).not.toBeInTheDocument();
  });

  it('shows the review note of a reviewed report', async () => {
    renderAt('/field/weekly-reports?open=r2');
    const dialog = await screen.findByRole('dialog', { name: 'Weekly report: Vikas Shinde' });
    expect(within(dialog).getByText('Looks good.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Mark Reviewed' })).not.toBeInTheDocument();
    expect(within(dialog).getByText(/No Distributors were mapped/)).toBeInTheDocument();
  });

  it('?open= without view: a toast and the parameter is removed', async () => {
    perms = ['weekly_reports:list'];
    const router = renderAt('/field/weekly-reports?open=r1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this report'));
    expect(router.state.location.search).toBe('');
    expect(get).not.toHaveBeenCalled();
  });

  it('a 403 on load closes the dialog with the toast', async () => {
    get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderAt('/field/weekly-reports?open=r1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this report'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
