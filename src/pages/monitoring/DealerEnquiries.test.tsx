import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { DealerEnquiry, DealerEnquiryDetail } from '@/api/monitoring.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const fresh: DealerEnquiry = {
  id: 'e1',
  enquiryNo: 'SCT-DLR-20261209-0001',
  submittedAt: '2026-12-09T05:30:00.000Z',
  status: 'NEW',
  applicant: { name: 'Ganesh Pawar', mobile: '9876500002' },
  district: { id: 'ds1', name: 'Pune' },
  taluka: { id: 'tl1', name: 'Haveli' },
  village: { id: 'v1', name: 'Wagholi' },
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', deleted: false },
  answers: { existingSctUser: true, farmerLicense: false, krushisevaLicense: true, nearestDistributor: 'MORE_THAN_50_KM' },
  adminRemarks: null,
  statusChangedAt: '2026-12-09T05:30:00.000Z',
  updatedAt: '2026-12-09T05:30:00.000Z',
};
const approved: DealerEnquiry = {
  ...fresh,
  id: 'e2',
  enquiryNo: 'SCT-DLR-20261201-0003',
  status: 'APPROVED',
  applicant: { name: 'Sunita More', mobile: '9876500003' },
  district: null,
  taluka: null,
  village: null,
  farmer: { id: 'f2', code: 'FRM-000002', name: 'Sunita More', deleted: true },
  answers: { existingSctUser: false, farmerLicense: false, krushisevaLicense: false, nearestDistributor: 'WITHIN_50_KM' },
  adminRemarks: 'Met in person',
  statusChangedAt: '2026-12-05T05:30:00.000Z',
};
const detail: DealerEnquiryDetail = {
  ...fresh,
  history: [{ id: 'h1', fromStatus: null, toStatus: 'NEW', remarks: null, actorKind: 'FARMER', actor: null, at: fresh.submittedAt }],
  allowedStatuses: ['UNDER_REVIEW', 'CONTACTED', 'APPROVED', 'REJECTED'],
  previous: [{ id: 'e0', enquiryNo: 'SCT-DLR-20260101-0001', status: 'REJECTED', submittedAt: '2026-01-01T05:00:00.000Z' }],
};
const contacted: DealerEnquiryDetail = {
  ...detail,
  status: 'CONTACTED',
  adminRemarks: 'Called, will visit',
  statusChangedAt: '2026-12-10T05:00:00.000Z',
  updatedAt: '2026-12-10T05:00:00.000Z',
  allowedStatuses: ['UNDER_REVIEW', 'APPROVED', 'REJECTED'],
  history: [
    ...detail.history,
    {
      id: 'h2',
      fromStatus: 'NEW',
      toStatus: 'CONTACTED',
      remarks: 'Called, will visit',
      actorKind: 'ADMIN',
      actor: { id: 'u1', name: 'Super Admin' },
      at: '2026-12-10T05:00:00.000Z',
    },
  ],
};
const earlier: DealerEnquiryDetail = {
  ...detail,
  id: 'e0',
  enquiryNo: 'SCT-DLR-20260101-0001',
  status: 'REJECTED',
  adminRemarks: 'No licence',
  allowedStatuses: [],
  previous: [],
  history: [
    ...detail.history,
    {
      id: 'h0',
      fromStatus: 'NEW',
      toStatus: 'REJECTED',
      remarks: 'No licence',
      actorKind: 'ADMIN',
      actor: { id: 'u1', name: 'Super Admin' },
      at: '2026-01-02T05:00:00.000Z',
    },
  ],
};

const api = { counts: vi.fn(), list: vi.fn(), export: vi.fn(), get: vi.fn(), setStatus: vi.fn() };
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  dealerEnquiriesApi: Object.fromEntries(
    Object.keys(api).map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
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

const { DealerEnquiriesPage } = await import('./DealerEnquiriesPage');

function renderAt(url = '/monitoring/dealer-enquiries') {
  const router = createMemoryRouter([{ path: '/monitoring/dealer-enquiries', element: <DealerEnquiriesPage /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.counts.mockResolvedValue({ NEW: 4, UNDER_REVIEW: 2, CONTACTED: 1, APPROVED: 3, REJECTED: 5, total: 15 });
  api.list.mockResolvedValue({ data: [fresh, approved], meta });
  api.export.mockResolvedValue(undefined);
  api.get.mockImplementation(async (id: string) => (id === 'e0' ? earlier : detail));
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<DealerEnquiriesPage>', () => {
  it('lists the enquiries; chips, filters, Export and Clear use the query', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('SCT-DLR-20261209-0001')).closest('tr')!;
    expect(api.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'submittedAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(lastQuery()).not.toHaveProperty('status');
    expect(within(row).getByText('Ganesh Pawar')).toBeInTheDocument();
    expect(within(row).getByRole('link', { name: 'Call 9876500002' })).toHaveAttribute('href', 'tel:+919876500002');
    expect(within(row).getByText('Haveli, Pune')).toBeInTheDocument();
    expect(within(row).getByText('More than 50 km')).toBeInTheDocument();
    expect(within(row).getByText('New')).toBeInTheDocument();
    const other = screen.getByText('SCT-DLR-20261201-0003').closest('tr')!;
    expect(within(other).getByText('Approved')).toBeInTheDocument();
    expect(within(other).getByText('Within 50 km')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Enquiry counts' });
    expect(await within(chips).findByRole('button', { name: /All\s*15/ })).toHaveAttribute('aria-pressed', 'true');
    await user.click(within(chips).getByRole('button', { name: /Contacted\s*1/ }));
    expect(lastQuery()).toMatchObject({ status: 'CONTACTED' });
    await user.click(within(chips).getByRole('button', { name: /Contacted\s*1/, pressed: true }));
    expect(lastQuery()).not.toHaveProperty('status');

    const statuses = screen.getByRole('group', { name: 'Status' });
    await user.click(within(statuses).getByRole('button', { name: 'Under Review' }));
    await user.click(within(statuses).getByRole('button', { name: 'New' }));
    expect(lastQuery()).toMatchObject({ status: 'NEW,UNDER_REVIEW' });
    await user.selectOptions(screen.getByLabelText('SCT user'), 'YES');
    await user.selectOptions(screen.getByLabelText('Farmer License'), 'NO');
    await user.selectOptions(screen.getByLabelText('KrushiSeva License'), 'YES');
    await user.selectOptions(screen.getByLabelText('Nearest distributor'), 'WITHIN_50_KM');
    expect(lastQuery()).toMatchObject({
      existingSctUser: 'YES',
      farmerLicense: 'NO',
      krushisevaLicense: 'YES',
      nearestDistributor: 'WITHIN_50_KM',
    });
    const submitted = screen.getByRole('group', { name: 'Submitted' });
    await user.type(within(submitted).getByLabelText('Submitted to'), '2026-12-09');
    expect(lastQuery()).toMatchObject({ to: '2026-12-09' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(api.export).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'NEW,UNDER_REVIEW', existingSctUser: 'YES', nearestDistributor: 'WITHIN_50_KM', to: '2026-12-09' }),
      'csv',
    );
    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['status', 'existingSctUser', 'farmerLicense', 'krushisevaLicense', 'nearestDistributor', 'to'])
      expect(lastQuery()).not.toHaveProperty(k);
  });

  it('an inverted date range sends no request; Export and Open need their permissions', async () => {
    perms = ['dealer_enquiries:list'];
    renderAt('/monitoring/dealer-enquiries?from=2026-12-10&to=2026-12-01');
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
  });

  it('?open= without dealer_enquiries:view shows a toast and opens nothing', async () => {
    perms = ['dealer_enquiries:list'];
    const router = renderAt('/monitoring/dealer-enquiries?open=e1');
    await screen.findByText('SCT-DLR-20261209-0001');
    expect(screen.queryByRole('button', { name: /^Open enquiry/ })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this enquiry'));
    expect(api.get).not.toHaveBeenCalled();
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('?open= shows the enquiry; Update Status sends the change with expectedUpdatedAt and reloads the list', async () => {
    const user = userEvent.setup();
    api.setStatus.mockResolvedValue(contacted);
    renderAt('/monitoring/dealer-enquiries?open=e1');
    const d = await screen.findByRole('dialog', { name: 'Dealer enquiry SCT-DLR-20261209-0001' });
    expect(api.get).toHaveBeenCalledWith('e1');
    expect(within(d).getByRole('link', { name: 'Call applicant 9876500002' })).toHaveAttribute('href', 'tel:+919876500002');
    expect(within(d).getByText('Wagholi')).toBeInTheDocument();
    expect(within(d).getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    const answers = within(d).getByRole('region', { name: 'Answers' });
    expect(within(answers).getByText('Are you an existing SCT user?').nextElementSibling).toHaveTextContent('Yes');
    expect(within(answers).getByText('Do you have a Farmer License?').nextElementSibling).toHaveTextContent('No');
    expect(within(answers).getByText('How far is the nearest SCT Vedic distributor?').nextElementSibling).toHaveTextContent(
      'More than 50 km',
    );
    expect(within(within(d).getByRole('list', { name: 'Status history' })).getByText('Submitted (New)')).toBeInTheDocument();

    const status = within(d).getByLabelText('Status');
    expect(
      within(status)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['New (current)', 'Under Review', 'Contacted', 'Approved', 'Rejected']);
    expect(within(d).getByText(/Admin Panel only – never shown to the farmer/)).toBeInTheDocument();
    // Nothing changed yet.
    expect(within(d).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.selectOptions(status, 'CONTACTED');
    await user.type(within(d).getByLabelText('Admin remarks'), '  Called, will visit ');
    expect(within(d).getByText(/21\/500 characters/)).toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Save' }));
    expect(api.setStatus).toHaveBeenCalledWith('e1', {
      status: 'CONTACTED',
      remarks: 'Called, will visit',
      expectedUpdatedAt: '2026-12-09T05:30:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Enquiry moved to Contacted.');
    const history = within(d).getByRole('list', { name: 'Status history' });
    expect(await within(history).findByText('Contacted')).toBeInTheDocument();
    expect(within(history).getByText(/Super Admin/)).toBeInTheDocument();
    expect(within(history).getByText('Called, will visit')).toBeInTheDocument();
    await waitFor(() => expect(api.counts).toHaveBeenCalledTimes(2));
    expect(api.list.mock.calls.length).toBeGreaterThanOrEqual(2);

    // Remarks only: the status stays, only the remarks are sent.
    api.setStatus.mockResolvedValue({ ...contacted, adminRemarks: 'Visit on Monday', updatedAt: '2026-12-10T06:00:00.000Z' });
    const remarks = within(d).getByLabelText('Admin remarks');
    await user.clear(remarks);
    await user.type(remarks, 'Visit on Monday');
    await user.click(within(d).getByRole('button', { name: 'Save' }));
    expect(api.setStatus).toHaveBeenLastCalledWith('e1', {
      status: 'CONTACTED',
      remarks: 'Visit on Monday',
      expectedUpdatedAt: '2026-12-10T05:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenLastCalledWith('Admin remarks saved.');
  });

  it('a 409 shows the message with Reload; a final enquiry cannot change status but its remarks can', async () => {
    const user = userEvent.setup();
    api.setStatus.mockRejectedValueOnce(
      new ApiError(409, 'CONFLICT', 'This enquiry was changed by someone else. Reload it and try again.'),
    );
    renderAt('/monitoring/dealer-enquiries?open=e1');
    const d = await screen.findByRole('dialog', { name: 'Dealer enquiry SCT-DLR-20261209-0001' });
    await user.selectOptions(within(d).getByLabelText('Status'), 'UNDER_REVIEW');
    await user.click(within(d).getByRole('button', { name: 'Save' }));
    expect(await within(d).findByText('This enquiry was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    api.get.mockResolvedValue({ ...detail, status: 'APPROVED', allowedStatuses: [], updatedAt: '2026-12-10T07:00:00.000Z' });
    await user.click(within(d).getByRole('button', { name: 'Reload' }));
    expect(await within(d).findByText('Approved / Rejected enquiries cannot change status.')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledTimes(2);
    expect(within(d).getByLabelText('Status')).toBeDisabled();
    expect(within(d).getByLabelText('Status')).toHaveValue('APPROVED');
    await user.type(within(d).getByLabelText('Admin remarks'), 'Agreement signed');
    api.setStatus.mockResolvedValue({ ...detail, status: 'APPROVED', allowedStatuses: [], adminRemarks: 'Agreement signed' });
    await user.click(within(d).getByRole('button', { name: 'Save' }));
    expect(api.setStatus).toHaveBeenLastCalledWith('e1', {
      status: 'APPROVED',
      remarks: 'Agreement signed',
      expectedUpdatedAt: '2026-12-10T07:00:00.000Z',
    });
  });

  it('opens a previous enquiry in place; the deleted farmer record is flagged; read-only without dealer_enquiries:edit', async () => {
    const user = userEvent.setup();
    perms = ['dealer_enquiries:list', 'dealer_enquiries:view'];
    api.get.mockImplementation(async (id: string) => (id === 'e0' ? { ...earlier, farmer: { ...earlier.farmer, deleted: true } } : detail));
    renderAt();
    await screen.findByText('SCT-DLR-20261209-0001');
    await user.click(screen.getByRole('button', { name: 'Open enquiry SCT-DLR-20261209-0001' }));
    const d = await screen.findByRole('dialog', { name: 'Dealer enquiry SCT-DLR-20261209-0001' });
    // No farmers:view: the farmer is plain text.
    expect(within(d).queryByRole('link', { name: 'Ganesh Pawar' })).not.toBeInTheDocument();
    expect(within(d).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    const previous = within(d).getByRole('list', { name: 'Previous enquiries' });
    await user.click(within(previous).getByRole('button', { name: 'Open enquiry SCT-DLR-20260101-0001' }));
    const e = await screen.findByRole('dialog', { name: 'Dealer enquiry SCT-DLR-20260101-0001' });
    expect(api.get).toHaveBeenLastCalledWith('e0');
    expect(within(e).getByText('Farmer record deleted')).toBeInTheDocument();
    expect(within(e).getByText('No licence', { selector: 'span' })).toBeInTheDocument();
    await user.click(within(e).getByRole('button', { name: 'Back to the enquiry' }));
    expect(await screen.findByRole('dialog', { name: 'Dealer enquiry SCT-DLR-20261209-0001' })).toBeInTheDocument();
  });

  it('a 404 on the detail closes the dialog with the message', async () => {
    api.get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Dealer enquiry not found.'));
    const router = renderAt('/monitoring/dealer-enquiries?open=gone');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Dealer enquiry not found.'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
