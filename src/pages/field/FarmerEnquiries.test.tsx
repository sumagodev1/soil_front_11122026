import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AssignedVisit, FarmerEnquiry, FarmerEnquiryDetail, OfficerVisit } from '@/api/visits.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const officerRef = { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', designation: null, status: 'ACTIVE' as const };
const enquiryRow: FarmerEnquiry = {
  id: 'en1',
  officer: officerRef,
  personName: 'Sunil More',
  mobile: '9123456780',
  district: { id: 'd1', name: 'Pune' },
  taluka: { id: 't1', name: 'Haveli' },
  village: 'Lonikand',
  status: 'VISITED',
  createdAt: '2026-12-01T05:00:00.000Z',
  visitCount: 1,
  lastVisitAt: '2026-12-05T05:00:00.000Z',
  openAssignedVisits: 1,
};
const closedRow: FarmerEnquiry = {
  ...enquiryRow,
  id: 'en2',
  personName: 'Kavita Pawar',
  mobile: '9988776655',
  status: 'CLOSED',
  visitCount: 0,
  lastVisitAt: null,
  openAssignedVisits: 0,
};
const visit: OfficerVisit = {
  id: 'v1',
  visitedAt: '2026-12-05T05:00:00.000Z',
  officer: officerRef,
  visitType: 'NEW_FARMER_ENQUIRY',
  farmer: null,
  enquiry: { id: 'en1', personName: 'Sunil More', mobile: '9123456780', village: 'Lonikand', areaPath: 'Haveli, Pune', status: 'VISITED' },
  assignedVisitId: null,
  purpose: { id: 'pu1', name: 'Enquiry Follow-up' },
  criticalFollowUp: false,
  locationFlag: 'NOT_APPLICABLE',
  distanceFromFarmM: null,
  photoCount: 1,
  thumbnailKey: null,
  hasAdminRemarks: false,
};
const assigned: AssignedVisit = {
  id: 'a1',
  officer: officerRef,
  targetType: 'ENQUIRY',
  farmer: null,
  enquiry: visit.enquiry,
  dueDate: '2026-12-20',
  instructions: 'Meet again with the price list.',
  status: 'ASSIGNED',
  assignedBy: { id: 'u1', name: 'Super Admin' },
  assignedAt: '2026-12-06T05:00:00.000Z',
  completedAt: null,
  completedVisitId: null,
  notCompletedAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  updatedAt: '2026-12-06T05:00:00.000Z',
};
const detail: FarmerEnquiryDetail = {
  ...enquiryRow,
  addressLandmark: 'Behind the school',
  cropsOfInterest: 'Sugarcane, onion',
  enquiryDetails: 'Wants to know about soil testing and organic inputs.',
  closingRemarks: null,
  closedAt: null,
  closedBy: null,
  visits: [visit],
  assignedVisits: [assigned],
  updatedAt: '2026-12-06T05:00:00.000Z',
};

const list = vi.fn();
const counts = vi.fn();
const get = vi.fn();
const close = vi.fn();
const exportFn = vi.fn();
const options = vi.fn();
const officers = vi.fn();
const targets = vi.fn();
const create = vi.fn();
const getAssigned = vi.fn();
const getVisit = vi.fn();
vi.mock('@/api/visits.api', async (orig) => ({
  ...(await orig<typeof import('@/api/visits.api')>()),
  farmerEnquiriesApi: {
    counts: () => counts(),
    list: (...a: unknown[]) => list(...a),
    export: (...a: unknown[]) => exportFn(...a),
    get: (...a: unknown[]) => get(...a),
    close: (...a: unknown[]) => close(...a),
  },
  officerVisitsApi: {
    options: () => options(),
    officers: (...a: unknown[]) => officers(...a),
    get: (...a: unknown[]) => getVisit(...a),
  },
  assignedVisitsApi: {
    targets: (...a: unknown[]) => targets(...a),
    create: (...a: unknown[]) => create(...a),
    get: (...a: unknown[]) => getAssigned(...a),
  },
}));
const locationOptions = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: (...a: unknown[]) => locationOptions(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn().mockResolvedValue('https://files.test/x'), open: vi.fn().mockResolvedValue(undefined) },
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

const { FarmerEnquiriesPage } = await import('./FarmerEnquiriesPage');

function renderAt(url = '/field/farmer-enquiries') {
  const router = createMemoryRouter([{ path: '/field/farmer-enquiries', element: <FarmerEnquiriesPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [enquiryRow, closedRow], meta });
  counts.mockReset().mockResolvedValue({ open: 4, visited: 2, closed: 9 });
  get.mockReset().mockImplementation(async (id: string) =>
    id === 'en2'
      ? {
          ...detail,
          ...closedRow,
          visits: [],
          assignedVisits: [],
          closingRemarks: 'Not interested any more.',
          closedAt: '2026-12-07T05:00:00.000Z',
          closedBy: { name: 'Asha Patil', kind: 'OFFICER' },
        }
      : detail,
  );
  close.mockReset().mockImplementation(async (_id: string, body: { closingRemarks: string }) => ({
    ...detail,
    status: 'CLOSED',
    closingRemarks: body.closingRemarks,
    closedAt: '2026-12-10T05:00:00.000Z',
    closedBy: { name: 'Super Admin', kind: 'ADMIN' },
    assignedVisits: [{ ...assigned, status: 'CANCELLED', cancelledAt: '2026-12-10T05:00:00.000Z', cancelReason: 'Enquiry closed' }],
  }));
  exportFn.mockReset().mockResolvedValue(undefined);
  options
    .mockReset()
    .mockResolvedValue({ purposes: [], designations: [], districts: [{ id: 'd1', name: 'Pune', path: 'Pune, Pune Division' }] });
  officers
    .mockReset()
    .mockResolvedValue([
      { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', status: 'ACTIVE', designation: null, districts: [], hasLogin: true },
    ]);
  targets.mockReset().mockResolvedValue({ farmers: [], enquiries: [visit.enquiry] });
  create.mockReset().mockResolvedValue({ ...assigned, id: 'a9' });
  getAssigned.mockReset().mockResolvedValue(assigned);
  getVisit.mockReset();
  locationOptions.mockReset().mockResolvedValue([{ id: 't1', name: 'Haveli', level: 'TALUKA', hasChildren: true }]);
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<FarmerEnquiriesPage>', () => {
  it('lists enquiries with area, officer, status and visits; counts filter by status', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('Sunil More')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc' }), expect.anything());
    expect(within(row).getByText('9123456780')).toBeInTheDocument();
    expect(within(row).getByText('Lonikand')).toBeInTheDocument();
    expect(within(row).getByText('Haveli, Pune')).toBeInTheDocument();
    expect(within(row).getByText('Visited')).toBeInTheDocument();
    expect(within(row).getByText('Asha Patil')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: 'Open enquiry Sunil More' })).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Enquiry counts' });
    await waitFor(() => expect(within(chips).getByRole('button', { name: /Open/ })).toHaveTextContent('Open4'));
    await user.click(within(chips).getByRole('button', { name: /Closed/ }));
    expect(lastQuery()).toMatchObject({ status: 'CLOSED' });
    expect(within(chips).getByRole('button', { name: /Closed/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('officer, district → taluka and date filters go to the server; changing the district clears the taluka', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Sunil More');
    await waitFor(() => expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: /Asha Patil/ })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Officer'), 'of1');
    await waitFor(() => expect(within(screen.getByLabelText('District')).getByRole('option', { name: 'Pune' })).toBeInTheDocument());
    expect(screen.queryByLabelText('Taluka')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('District'), 'd1');
    await waitFor(() => expect(locationOptions).toHaveBeenCalledWith('d1', 'TALUKA'));
    await waitFor(() => expect(within(screen.getByLabelText('Taluka')).getByRole('option', { name: 'Haveli' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Taluka'), 't1');
    expect(lastQuery()).toMatchObject({ officerId: 'of1', districtId: 'd1', talukaId: 't1' });
    await user.selectOptions(screen.getByLabelText('District'), '');
    expect(lastQuery()).not.toHaveProperty('talukaId');
    expect(router.state.location.search).toContain('officerId=of1');

    fireEvent.change(screen.getByLabelText('Created to'), { target: { value: '2026-12-01' } });
    await waitFor(() => expect(lastQuery()).toMatchObject({ to: '2026-12-01' }));
    const calls = list.mock.calls.length;
    fireEvent.change(screen.getByLabelText(/Created from/), { target: { value: '2026-12-05' } });
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls);
  });

  it('Export sends the filters and the format', async () => {
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?status=OPEN');
    await screen.findByText('Sunil More');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: /CSV/ }));
    expect(exportFn).toHaveBeenCalledWith(expect.objectContaining({ status: 'OPEN', sortBy: 'createdAt' }), 'csv');
  });

  it('list permission only: no Open, no Export, no taluka filter', async () => {
    perms = ['officer_visits:list'];
    renderAt('/field/farmer-enquiries?districtId=d1');
    await screen.findByText('Sunil More');
    expect(screen.queryByRole('button', { name: /Open enquiry/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Taluka')).not.toBeInTheDocument();
    expect(locationOptions).not.toHaveBeenCalled();
  });
});

describe('Enquiry detail', () => {
  it('?open= shows details, visits and assigned visits; closing removes the parameter', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/farmer-enquiries?open=en1&status=VISITED');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    expect(within(dialog).getByText('Behind the school')).toBeInTheDocument();
    expect(within(dialog).getByText('Sugarcane, onion')).toBeInTheDocument();
    expect(within(dialog).getByText('Wants to know about soil testing and organic inputs.')).toBeInTheDocument();
    expect(within(within(dialog).getByRole('list', { name: 'Visits' })).getByText(/Enquiry Follow-up/)).toBeInTheDocument();
    expect(
      within(within(dialog).getByRole('list', { name: 'Assigned visits' })).getByText('Meet again with the price list.'),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('?status=VISITED');
  });

  it('Close Enquiry checks the remarks (10–300) and closes with expectedUpdatedAt', async () => {
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?open=en1');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    await user.click(within(dialog).getByRole('button', { name: 'Close Enquiry' }));
    await user.type(within(dialog).getByLabelText('Closing remarks'), 'Too short');
    await user.click(within(dialog).getByRole('button', { name: 'Close Enquiry' }));
    expect(within(dialog).getByText('Closing remarks: at least 10 characters.')).toBeInTheDocument();
    expect(close).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Closing remarks'), ' - will buy next season.');
    await user.click(within(dialog).getByRole('button', { name: 'Close Enquiry' }));
    await waitFor(() =>
      expect(close).toHaveBeenCalledWith('en1', {
        closingRemarks: 'Too short - will buy next season.',
        expectedUpdatedAt: '2026-12-06T05:00:00.000Z',
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Enquiry closed.');
    expect(await within(dialog).findByText('Too short - will buy next season.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close Enquiry' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Assign Visit' })).not.toBeInTheDocument();
    // The list and counts reload.
    await waitFor(() => expect(counts).toHaveBeenCalledTimes(2));
  });

  it('a stale close shows the 409 with Reload', async () => {
    close.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This enquiry was changed by someone else. Reload it and try again.'));
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?open=en1');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    await user.click(within(dialog).getByRole('button', { name: 'Close Enquiry' }));
    await user.type(within(dialog).getByLabelText('Closing remarks'), 'Duplicate of another enquiry.');
    await user.click(within(dialog).getByRole('button', { name: 'Close Enquiry' }));
    expect(await within(dialog).findByText(/changed by someone else/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('Assign Visit from the enquiry presets the officer and the enquiry', async () => {
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?open=en1');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    const form = await screen.findByRole('dialog', { name: 'Assign Visit' });
    expect(within(form).queryByLabelText('Officer')).not.toBeInTheDocument();
    await waitFor(() => expect(targets).toHaveBeenCalledWith({ officerId: 'of1' }));
    expect(await within(form).findByText(/Sunil More · Haveli, Pune/)).toBeInTheDocument();
    fireEvent.change(within(form).getByLabelText('Due date'), { target: { value: '2099-02-01' } });
    await user.type(within(form).getByLabelText('Instructions'), 'Take the price list along.');
    await user.click(within(form).getByRole('button', { name: 'Assign Visit' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        officerId: 'of1',
        farmerId: null,
        enquiryId: 'en1',
        dueDate: '2099-02-01',
        instructions: 'Take the price list along.',
      }),
    );
    expect(await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' })).toBeInTheDocument();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('an assigned visit opens its dialog and returns to the enquiry', async () => {
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?open=en1');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    await user.click(within(dialog).getByRole('button', { name: /Open assigned visit/ }));
    const child = await screen.findByRole('dialog', { name: 'Assigned visit: Sunil More' });
    expect(getAssigned).toHaveBeenCalledWith('a1');
    await user.click(within(child).getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' })).toBeInTheDocument();
  });

  it('a deactivated officer: Assign Visit is disabled; a closed enquiry has no actions', async () => {
    get.mockResolvedValueOnce({ ...detail, officer: { ...officerRef, status: 'DEACTIVATED' } });
    const user = userEvent.setup();
    renderAt('/field/farmer-enquiries?open=en1');
    const dialog = await screen.findByRole('dialog', { name: 'Enquiry: Sunil More' });
    expect(within(dialog).getByRole('button', { name: 'Assign Visit' })).toBeDisabled();
    expect(within(dialog).getByText(/officer is not active/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));

    await user.click(await screen.findByRole('button', { name: 'Open enquiry Kavita Pawar' }));
    const closed = await screen.findByRole('dialog', { name: 'Enquiry: Kavita Pawar' });
    expect(within(closed).getByText('Not interested any more.')).toBeInTheDocument();
    expect(within(closed).getByText(/Asha Patil \(Officer\)/)).toBeInTheDocument();
    expect(within(closed).queryByRole('button', { name: 'Close Enquiry' })).not.toBeInTheDocument();
  });

  it('?open= without view: a toast and no dialog', async () => {
    perms = ['officer_visits:list'];
    const router = renderAt('/field/farmer-enquiries?open=en1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this enquiry'));
    expect(router.state.location.search).toBe('');
    expect(get).not.toHaveBeenCalled();
  });
});
