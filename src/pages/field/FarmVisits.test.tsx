import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AdminDistributorTaskDetail, DistributorTaskAssigneeDetail, TaskDistributorRef } from '@/api/tasks.api';
import type {
  DistributorVisitRequest,
  DistributorVisitRequestDetail,
  FarmerVisitRequest,
  FarmerVisitRequestDetail,
  FarmVisit,
  FarmVisitDetail,
} from '@/api/visits.api';
import { addDays, todayIst } from '@/pages/profiles/farmer/farmerParts';
import { chooseValue } from '@/test/select';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const dist = (id: string, businessName: string, code: string, tier: string): TaskDistributorRef => ({
  id,
  code,
  businessName,
  ownerName: `${businessName} owner`,
  tier: { id: `t-${tier}`, name: tier },
  mobile: '9876500020',
  accountStatus: 'ACTIVE',
});
const senior = dist('d1', 'Wagholi Krushi', 'DST-000001', 'Sr. FSC');
const junior = dist('d2', 'Haveli Agro', 'DST-000002', 'FSC');
const farmer = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const photo = (n: number, distanceFromFarmM: number | null) => ({
  fileKey: `uploads/fv/${n}.jpg`,
  latitude: 18.5802,
  longitude: 73.9789,
  accuracyM: 11.4,
  capturedAt: '2026-12-09T08:00:00.000Z',
  distanceFromFarmM,
});

const mismatch: FarmVisit = {
  id: 'v1',
  visitedAt: '2026-12-09T08:02:00.000Z',
  distributor: senior,
  farmer,
  purpose: { id: 'p1', name: 'Crop Inspection' },
  photoCount: 2,
  thumbnailKey: 'uploads/fv/1.jpg',
  distanceFromFarmM: 780,
  locationFlag: 'LOCATION_MISMATCH',
  farmerRequestId: 'r1',
  taskId: null,
  linkedTaskId: 'c1',
};
const noPin: FarmVisit = {
  ...mismatch,
  id: 'v2',
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Sunita More' },
  distributor: junior,
  purpose: { id: 'p2', name: 'Product Advice' },
  photoCount: 1,
  distanceFromFarmM: null,
  locationFlag: 'NOT_APPLICABLE',
  farmerRequestId: null,
  linkedTaskId: null,
};
const visitDetail: FarmVisitDetail = {
  ...mismatch,
  remarks: 'Checked the sugarcane crop with the farmer.',
  photos: [photo(1, 780), photo(2, 790)],
  location: { latitude: 18.5802, longitude: 73.9789, accuracyM: 11.4, address: null },
  farmLocation: { latitude: 18.5793, longitude: 73.9089 },
  mismatchThresholdM: 500,
  task: { id: 'c1', batchId: 'b1', title: 'Visit Wagholi farmers' },
  farmerRequest: { id: 'r1', visitDate: '2026-12-09', status: 'VISIT_DONE' },
};

const done: FarmerVisitRequest = {
  id: 'r1',
  farmer,
  distributor: senior,
  visitDate: '2026-12-09',
  visitDay: 'Wednesday',
  note: 'Please check the yellow leaves',
  status: 'VISIT_DONE',
  scheduledOn: '2026-12-05T04:00:00.000Z',
  farmerDoneAt: '2026-12-09T10:00:00.000Z',
  distributorDoneAt: '2026-12-09T08:02:00.000Z',
  notCompletedAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};
const cancelled: FarmerVisitRequest = {
  ...done,
  id: 'r2',
  farmer: noPin.farmer,
  visitDate: '2026-12-20',
  visitDay: 'Sunday',
  note: null,
  status: 'CANCELLED',
  farmerDoneAt: null,
  distributorDoneAt: null,
  cancelledAt: '2026-12-08T05:00:00.000Z',
  cancelledBy: 'SYSTEM',
  cancelReason: 'Distributor changed',
};
const requestDetail: FarmerVisitRequestDetail = {
  ...done,
  farmerDone: { at: '2026-12-09T10:00:00.000Z', remark: 'The visit was useful', photoKeys: ['uploads/vd/1.jpg'] },
  distributorDone: {
    at: '2026-12-09T08:02:00.000Z',
    visitId: 'v1',
    purpose: { id: 'p1', name: 'Crop Inspection' },
    remarks: 'Checked the sugarcane crop with the farmer.',
    photos: [photo(1, 780)],
    locationFlag: 'LOCATION_MISMATCH',
    distanceFromFarmM: 780,
  },
};

const seniorRequest: DistributorVisitRequest = {
  id: 's1',
  requester: junior,
  recipient: senior,
  purpose: { id: 'rp1', name: 'Field Demonstration' },
  preferredDate: '2026-12-15',
  village: { id: 'vl1', name: 'Lonikand', path: 'Lonikand, Haveli, Pune' },
  status: 'ACCEPTED',
  plannedVisitDate: '2026-12-16',
  createdAt: '2026-12-08T05:00:00.000Z',
  updatedAt: '2026-12-08T06:00:00.000Z',
};
const seniorDetail: DistributorVisitRequestDetail = {
  ...seniorRequest,
  description: 'Please demonstrate the soil charger to the village farmers.',
  rejectReason: null,
  completionRemarks: null,
  history: [
    { status: 'PENDING', at: '2026-12-08T05:00:00.000Z' },
    { status: 'ACCEPTED', at: '2026-12-08T06:00:00.000Z' },
  ],
};

const visits = { options: vi.fn(), counts: vi.fn(), list: vi.fn(), export: vi.fn(), get: vi.fn() };
const requests = { list: vi.fn(), export: vi.fn(), get: vi.fn() };
const seniors = { list: vi.fn(), export: vi.fn(), get: vi.fn() };
const forward = (o: Record<string, (...a: unknown[]) => unknown>) =>
  Object.fromEntries(Object.keys(o).map((k) => [k, (...a: unknown[]) => o[k]!(...a)]));
vi.mock('@/api/visits.api', async (orig) => ({
  ...(await orig<typeof import('@/api/visits.api')>()),
  farmVisitsApi: forward(visits),
  farmerVisitRequestsApi: forward(requests),
  distributorVisitRequestsApi: forward(seniors),
}));
const tasks = { get: vi.fn(), assignee: vi.fn(), assignees: vi.fn() };
vi.mock('@/api/tasks.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tasks.api')>()),
  distributorTasksApi: forward(tasks),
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

const { FarmVisitsPage, FarmerVisitRequestsPage } = await import('./FarmVisitsPage');
const { DistributorTaskDetailModal } = await import('./DistributorTaskDetailModal');

function renderAt(url = '/field/farm-visits') {
  const router = createMemoryRouter(
    [
      { path: '/field/farm-visits', element: <FarmVisitsPage /> },
      { path: '/profiles/farmer-visit-requests', element: <FarmerVisitRequestsPage /> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const last = (fn: ReturnType<typeof vi.fn>) => fn.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of [...Object.values(visits), ...Object.values(requests), ...Object.values(seniors), ...Object.values(tasks)])
    fn.mockReset();
  visits.options.mockResolvedValue({
    purposes: [
      { id: 'p1', name: 'Crop Inspection', isActive: true },
      { id: 'p3', name: 'Old purpose', isActive: false },
    ],
    requestPurposes: [{ id: 'rp1', name: 'Field Demonstration', isActive: true }],
    tiers: [
      { id: 't-Sr. FSC', name: 'Sr. FSC' },
      { id: 't-FSC', name: 'FSC' },
    ],
  });
  visits.counts.mockResolvedValue({
    visitsToday: 5,
    mismatchesToday: 2,
    mismatchesLast7Days: 9,
    scheduledRequests: 4,
    notCompletedRequests: 1,
    pendingDistributorRequests: 3,
  });
  visits.list.mockResolvedValue({ data: [mismatch, noPin], meta });
  visits.export.mockResolvedValue(undefined);
  visits.get.mockResolvedValue(visitDetail);
  requests.list.mockResolvedValue({ data: [done, cancelled], meta });
  requests.export.mockResolvedValue(undefined);
  requests.get.mockResolvedValue(requestDetail);
  seniors.list.mockResolvedValue({ data: [seniorRequest], meta: { ...meta, total: 1 } });
  seniors.export.mockResolvedValue(undefined);
  seniors.get.mockResolvedValue(seniorDetail);
  distributorList.mockReset().mockResolvedValue({ data: [], meta });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<FarmVisitsPage> Farm Visits tab', () => {
  it('lists the visits with distance, flag and links; filters, the date check and Export use the filters', async () => {
    const user = userEvent.setup();
    renderAt();
    const row = (await screen.findByText('Ganesh Pawar')).closest('tr')!;
    expect(visits.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'visitedAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(within(row).getByText('Wagholi Krushi')).toBeInTheDocument();
    expect(within(row).getByText('Crop Inspection')).toBeInTheDocument();
    expect(within(row).getByText('780 m')).toBeInTheDocument();
    expect(within(row).getByText('Location Mismatch')).toBeInTheDocument();
    expect(within(row).getByText('Farmer request')).toBeInTheDocument();
    expect(within(row).getByText('Task')).toBeInTheDocument();
    expect(within(row).getByRole('button', { name: /Open visit to Ganesh Pawar/ })).toBeInTheDocument();
    const other = screen.getByText('Sunita More').closest('tr')!;
    expect(within(other).getByText('Not Applicable')).toBeInTheDocument();
    expect(within(other).getByText('—', { selector: 'span.tabular-nums' })).toBeInTheDocument();
    // View-only: nothing to create; no fee anywhere.
    expect(screen.queryByRole('button', { name: /Create|Add|Record/ })).not.toBeInTheDocument();

    await waitFor(() =>
      expect(within(screen.getByLabelText('Purpose')).getByRole('option', { name: 'Old purpose (inactive)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Purpose'), 'p1');
    expect(last(visits.list)).toMatchObject({ purposeId: 'p1' });
    await user.selectOptions(screen.getByLabelText('Location flag'), 'LOCATION_MISMATCH');
    expect(last(visits.list)).toMatchObject({ purposeId: 'p1', locationFlag: 'LOCATION_MISMATCH' });
    chooseValue(screen.getByLabelText('Role'), 't-FSC');
    expect(last(visits.list)).toMatchObject({ tierId: 't-FSC' });
    await user.type(screen.getByPlaceholderText(/Search farmer, Farmer ID/), 'Ganesh');
    await waitFor(() => expect(last(visits.list)).toMatchObject({ search: 'Ganesh' }));
    const range = screen.getByRole('group', { name: 'Visited' });
    await user.type(within(range).getByLabelText('Visited from'), '2026-12-01');
    await user.type(within(range).getByLabelText('Visited to'), '2026-12-09');
    expect(last(visits.list)).toMatchObject({ from: '2026-12-01', to: '2026-12-09' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(visits.export).toHaveBeenCalledWith(
      expect.objectContaining({
        purposeId: 'p1',
        locationFlag: 'LOCATION_MISMATCH',
        tierId: 't-FSC',
        search: 'Ganesh',
        from: '2026-12-01',
        to: '2026-12-09',
        sortBy: 'visitedAt',
      }),
      'xlsx',
    );
    expect(visits.export.mock.calls[0]![0]).not.toHaveProperty('page');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));

    const calls = visits.list.mock.calls.length;
    fireEvent.change(within(range).getByLabelText('Visited from'), { target: { value: '2026-12-20' } });
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(visits.list.mock.calls.length).toBe(calls);
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    for (const k of ['purposeId', 'locationFlag', 'tierId', 'search', 'from', 'to']) expect(last(visits.list)).not.toHaveProperty(k);
  });

  it('count chips open the matching tab and filters', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Ganesh Pawar');
    const chips = screen.getByRole('group', { name: 'Visit counts' });
    await user.click(await within(chips).findByRole('button', { name: /Location mismatches today\s*2/ }));
    expect(last(visits.list)).toMatchObject({ locationFlag: 'LOCATION_MISMATCH', from: todayIst(), to: todayIst() });
    await user.click(within(chips).getByRole('button', { name: /Mismatches, last 7 days\s*9/ }));
    expect(last(visits.list)).toMatchObject({ locationFlag: 'LOCATION_MISMATCH', from: addDays(todayIst(), -6), to: todayIst() });

    await user.click(within(chips).getByRole('button', { name: /Scheduled requests\s*4/ }));
    expect(await screen.findByRole('tab', { name: 'Farmer Visit Requests', selected: true })).toBeInTheDocument();
    await waitFor(() => expect(last(requests.list)).toMatchObject({ status: 'SCHEDULED' }));
    expect(last(requests.list)).not.toHaveProperty('locationFlag');
    await user.click(within(chips).getByRole('button', { name: /Pending distributor requests\s*3/ }));
    await waitFor(() => expect(last(seniors.list)).toMatchObject({ status: 'PENDING' }));
    expect(router.state.location.search).toBe('?tab=distributor-requests&status=PENDING');

    // A tab change starts without filters.
    await user.click(screen.getByRole('tab', { name: 'Farm Visits' }));
    expect(router.state.location.search).toBe('');
  });

  it('?open= shows the visit: mismatch, photos, farm pin, linked request (in place) and task; closing drops the link', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/farm-visits?open=v1');
    const d = await screen.findByRole('dialog', { name: 'Farm visit' });
    expect(await within(d).findByText('Checked the sugarcane crop with the farmer.')).toBeInTheDocument();
    expect(visits.get).toHaveBeenCalledWith('v1');
    expect(
      within(d).getByText(/Location Mismatch: recorded 780 m from the farmer's saved farm location \(more than 500 m\)/),
    ).toBeInTheDocument();
    expect(within(d).getByRole('list', { name: 'Visit photos' }).children).toHaveLength(2);
    expect(within(d).getByText(/±11 m · .* · 790 m from farm/)).toBeInTheDocument();
    expect(
      within(d)
        .getAllByRole('link', { name: /Open in Google Maps/ })
        .map((a) => a.getAttribute('href')),
    ).toContain('https://www.google.com/maps?q=18.5793,73.9089');
    expect(within(d).getByText('500 m (setting when the visit was saved)')).toBeInTheDocument();
    expect(within(d).getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    expect(within(d).getByRole('link', { name: 'Visit Wagholi farmers' })).toHaveAttribute(
      'href',
      '/field/distributor-tasks?open=b1&distributor=d1',
    );

    await user.click(within(d).getByRole('button', { name: 'View request' }));
    const req = await screen.findByRole('dialog', { name: 'Farmer visit request' });
    expect(await within(req).findByText('The visit was useful')).toBeInTheDocument();
    expect(requests.get).toHaveBeenCalledWith('r1');
    expect(screen.queryByRole('dialog', { name: 'Farm visit' })).not.toBeInTheDocument();
    await user.click(within(req).getByRole('button', { name: 'Done' }));
    expect(await screen.findByRole('dialog', { name: 'Farm visit' })).toBeInTheDocument();

    await user.click(within(screen.getByRole('dialog', { name: 'Farm visit' })).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('');
  });

  it('with farm_visits:list only: no Export, no Open; ?open= is refused; a 403 closes the dialog', async () => {
    perms = ['farm_visits:list'];
    const router = renderAt('/field/farm-visits?open=v1');
    await screen.findByText('Ganesh Pawar');
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Open visit to/ })).not.toBeInTheDocument();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this visit'));
    expect(visits.get).not.toHaveBeenCalled();
    expect(router.state.location.search).toBe('');
    // No distributor (distributors:list) or area (locations:list) filters.
    expect(screen.queryByRole('combobox', { name: 'Distributor' })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
  });

  it('a 403 on the visit closes the dialog with the no-access toast', async () => {
    visits.get.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: /Open visit to Ganesh Pawar/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this visit'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('<FarmVisitsPage> request tabs', () => {
  it('Farmer Visit Requests: free-of-cost note, status toggles, cancellation reason; ?request= shows both Visit Done parts', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/farm-visits?tab=farmer-requests&request=r1');
    const d = await screen.findByRole('dialog', { name: 'Farmer visit request' });
    expect(await within(d).findByText('All distributor visits are completely FREE OF COST.')).toBeInTheDocument();
    expect(within(d).getByText('Please check the yellow leaves')).toBeInTheDocument();
    const timeline = within(d).getByRole('list', { name: 'Request timeline' });
    expect(
      within(timeline)
        .getAllByRole('listitem')
        .map((li) => li.firstChild?.textContent),
    ).toEqual(['Scheduled by the farmer', 'Distributor marked Visit Done', 'Farmer marked Visit Done']);
    expect(within(d).getByRole('button', { name: 'Open Farmer photo 1 full size' })).toBeInTheDocument();
    const distributorPart = within(d).getByRole('region', { name: "Distributor's Visit Done" });
    expect(within(distributorPart).getByText('Crop Inspection')).toBeInTheDocument();
    expect(within(distributorPart).getByText('Location Mismatch')).toBeInTheDocument();
    expect(within(distributorPart).getByRole('button', { name: 'Open Visit photo 1 full size' })).toBeInTheDocument();
    expect(within(d).queryByText(/fee|charge|₹/i)).not.toBeInTheDocument();
    await user.click(within(d).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(router.state.location.search).toBe('?tab=farmer-requests');

    expect(screen.getByText('All distributor visits are completely FREE OF COST.')).toBeInTheDocument();
    expect(requests.list).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'scheduledOn', sortOrder: 'desc' }), expect.anything());
    const row = screen.getByText('Sunita More').closest('tr')!;
    expect(within(row).getByText('Cancelled')).toBeInTheDocument();
    expect(within(row).getByText('Distributor changed')).toBeInTheDocument();
    expect(
      within(screen.getByText('Please check the yellow leaves').closest('tr')!).getByText('Farmer and distributor'),
    ).toBeInTheDocument();

    const statuses = screen.getByRole('group', { name: 'Request status' });
    await user.click(within(statuses).getByRole('button', { name: 'Not Completed' }));
    await user.click(within(statuses).getByRole('button', { name: 'Scheduled' }));
    expect(last(requests.list)).toMatchObject({ status: 'SCHEDULED,NOT_COMPLETED' });
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(requests.export).toHaveBeenCalledWith(expect.objectContaining({ status: 'SCHEDULED,NOT_COMPLETED' }), 'csv');

    await user.click(screen.getByRole('button', { name: /Open visit request of Sunita More/ }));
    expect(requests.get).toHaveBeenLastCalledWith('r2');
  });

  it('Distributor Visit Requests: status and purpose filters; ?visitRequest= shows the history (read-only)', async () => {
    const user = userEvent.setup();
    renderAt('/field/farm-visits?tab=distributor-requests&visitRequest=s1');
    const d = await screen.findByRole('dialog', { name: 'Distributor visit request' });
    expect(await within(d).findByText('Please demonstrate the soil charger to the village farmers.')).toBeInTheDocument();
    expect(seniors.get).toHaveBeenCalledWith('s1');
    const history = within(d).getByRole('list', { name: 'Request history' });
    expect(within(history).getByText('Pending')).toBeInTheDocument();
    expect(within(history).getByText('Accepted')).toBeInTheDocument();
    expect(within(d).getByText('Lonikand, Haveli, Pune')).toBeInTheDocument();
    expect(
      within(d)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).not.toContain('Accept');
    await user.click(within(d).getByRole('button', { name: 'Done' }));

    const row = (await screen.findByText('Haveli Agro')).closest('tr')!;
    expect(within(row).getByText('Field Demonstration')).toBeInTheDocument();
    expect(within(row).getByText('Accepted')).toBeInTheDocument();
    expect(seniors.list).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc' }), expect.anything());
    // No role filter on this tab (the API has none).
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByLabelText('Purpose')).getByRole('option', { name: 'Field Demonstration' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Purpose'), 'rp1');
    await user.click(within(screen.getByRole('group', { name: 'Request status' })).getByRole('button', { name: 'Rejected' }));
    expect(last(seniors.list)).toMatchObject({ purposeId: 'rp1', status: 'REJECTED' });
  });
});

describe('<FarmerVisitRequestsPage>', () => {
  it('shows the requests with their counts; ?open= opens a farm visit', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmer-visit-requests?open=v1');
    expect(await screen.findByRole('heading', { name: 'Farmer Visit Requests' })).toBeInTheDocument();
    expect(await screen.findByRole('dialog', { name: 'Farm visit' })).toBeInTheDocument();
    await user.click(within(screen.getByRole('dialog', { name: 'Farm visit' })).getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('tab')).not.toBeInTheDocument();
    expect(visits.list).not.toHaveBeenCalled();
    const chips = screen.getByRole('group', { name: 'Visit counts' });
    expect(within(chips).getAllByRole('button')).toHaveLength(2);
    await user.click(await within(chips).findByRole('button', { name: /Not completed requests\s*1/ }));
    expect(last(requests.list)).toMatchObject({ status: 'NOT_COMPLETED' });
  });
});

describe('Distributor task report: linked farm visit', () => {
  const taskDetail = {
    id: 'b1',
    title: 'Visit Wagholi farmers',
    taskType: { id: 'tt1', name: 'Farmer Visit' },
    village: null,
    dueAt: '2026-12-12T06:30:00.000Z',
    photoRequired: false,
    state: 'OPEN',
    counts: { total: 1, pending: 0, overdue: 0, completed: 1, completedLate: 0, cancelled: 0, toReview: 1 },
    createdBy: null,
    createdAt: '2026-12-09T05:00:00.000Z',
    updatedAt: '2026-12-09T05:00:00.000Z',
    lastRemindedAt: null,
    instructions: 'Visit the farmers of Wagholi.',
    audience: { mode: 'ALL' },
    audienceLabel: 'All distributors',
    updatedBy: null,
  } as unknown as AdminDistributorTaskDetail;
  const report = {
    taskId: 'c1',
    parentTaskId: 'b1',
    distributor: senior,
    status: 'COMPLETED',
    dueAt: '2026-12-12T06:30:00.000Z',
    completedAt: '2026-12-09T08:10:00.000Z',
    reviewStatus: 'NOT_REVIEWED',
    reviewedAt: null,
    hasPhoto: false,
    remarksPreview: null,
    cancelledAt: null,
    cancelReason: null,
    title: 'Visit Wagholi farmers',
    taskType: { id: 'tt1', name: 'Farmer Visit' },
    instructions: 'Visit the farmers of Wagholi.',
    village: null,
    photoRequired: false,
    report: {
      completionRemarks: 'Visited Ganesh.',
      photo: null,
      farmVisitId: 'v1',
      submittedAt: '2026-12-09T08:10:00.000Z',
      isLate: false,
    },
    review: { status: 'NOT_REVIEWED', remarks: null, by: null, at: null },
  } as unknown as DistributorTaskAssigneeDetail;

  const renderModal = () =>
    render(
      <RouterProvider
        router={createMemoryRouter(
          [{ path: '/', element: <DistributorTaskDetailModal taskId="b1" distributorId="d1" onClose={() => undefined} /> }],
          { initialEntries: ['/'] },
        )}
      />,
    );

  it('links the farm visit with farm_visits:view, else shows its id', async () => {
    tasks.get.mockResolvedValue(taskDetail);
    tasks.assignee.mockResolvedValue(report);
    const first = renderModal();
    expect(await screen.findByRole('link', { name: 'View farm visit' })).toHaveAttribute('href', '/field/farm-visits?open=v1');
    first.unmount();

    perms = ['distributor_tasks:list', 'distributor_tasks:view'];
    renderModal();
    expect(await screen.findByText('Visited Ganesh.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'View farm visit' })).not.toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
  });
});
