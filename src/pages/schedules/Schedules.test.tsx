import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ReactElement } from 'react';
import { ApiError } from '@/api/errors';
import type { ActivityDetail, ScheduleActivityItem, ScheduleAlert, ScheduleAlertDetail } from '@/api/schedules.api';
import type { Crop } from '@/api/crops.api';
import type { DistributorOption, OfficerOption } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const farmer = {
  id: 'f1',
  code: 'FRM-000001',
  name: 'Ganesh Jadhav',
  mobile: '9876500002',
  villagePath: 'Wagholi, Haveli, Pune, Maharashtra',
};
const plantation = {
  id: 'p1',
  crop: { id: 'c1', name: 'Sugarcane' },
  variety: 'Co 86032',
  farm: { id: 'fm1', name: 'River plot' },
  plantationDate: '2026-10-20',
  status: 'ACTIVE' as const,
};
const missed: ScheduleActivityItem = {
  id: 'a1',
  title: 'Basal dose',
  dayOffset: 0,
  dueDate: '2026-10-20',
  windowEndDate: '2026-10-22',
  status: 'MISSED',
  missedBeforeRegistration: true,
  missedOn: '2026-12-09',
  completedAt: null,
  completedLate: false,
  photoRequired: true,
  remarkCount: 0,
  superseded: false,
  farmer,
  officer: { id: 'o1', code: 'OFF-000001', name: 'Asha Kale' },
  distributor: null,
  plantation,
};
const late: ScheduleActivityItem = {
  ...missed,
  id: 'a2',
  title: 'First irrigation',
  dayOffset: 15,
  dueDate: '2026-11-04',
  windowEndDate: '2026-11-04',
  status: 'COMPLETED',
  missedBeforeRegistration: false,
  missedOn: null,
  completedAt: '2026-11-06T05:00:00.000Z',
  completedLate: true,
  remarkCount: 1,
};
const lateDetail: ActivityDetail = {
  ...late,
  instructions: 'Irrigate the whole plot.',
  form: [
    { key: 'water_l', label: 'Water used (litres)', type: 'NUMBER', required: true, value: 1200 },
    { key: 'method', label: 'Method', type: 'DROPDOWN', required: false, value: null },
  ],
  photoKeys: ['uploads/proof-1.jpg', 'uploads/proof-2.jpg'],
  note: 'Done after the rain stopped.',
  remarks: [
    {
      id: 'r1',
      body: 'Called the farmer, the pump was broken.',
      author: { id: 'u1', name: 'Super Admin' },
      authorKind: 'ADMIN',
      alertId: null,
      createdAt: '2026-11-07T05:00:00.000Z',
    },
  ],
  alerts: [],
  titleI18n: { en: 'First irrigation', mr: 'पहिले पाणी' },
};

const alertMissed: ScheduleAlert = {
  id: 'al1',
  type: 'MISSED_ACTIVITY',
  status: 'OPEN',
  farmer,
  officer: null,
  distributor: null,
  plantation,
  activity: { id: 'a3', title: 'Earthing up', dueDate: '2026-12-01' },
  missedCount: 1,
  remarkCount: 0,
  lastRemark: null,
  createdAt: '2026-12-02T18:30:00.000Z',
  followedUpAt: null,
  closedAt: null,
  closedBy: null,
  closeReason: null,
};
const alertLate: ScheduleAlert = {
  ...alertMissed,
  id: 'al2',
  type: 'LATE_REGISTRATION',
  status: 'FOLLOWED_UP',
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Ravi Patil' },
  activity: null,
  missedCount: 3,
  remarkCount: 1,
  lastRemark: { body: 'Farmer will visit the office.', at: '2026-12-08T05:00:00.000Z', by: { id: 'u1', name: 'Super Admin' } },
  followedUpAt: '2026-12-08T05:00:00.000Z',
};
const alertMissedDetail: ScheduleAlertDetail = { ...alertMissed, remarks: [], missedActivities: [] };
const alertLateDetail: ScheduleAlertDetail = {
  ...alertLate,
  remarks: [
    {
      id: 'r9',
      body: 'Farmer will visit the office.',
      author: { id: 'u1', name: 'Super Admin' },
      authorKind: 'ADMIN',
      alertId: 'al2',
      createdAt: '2026-12-08T05:00:00.000Z',
    },
  ],
  missedActivities: [
    { id: 'a1', title: 'Basal dose', dueDate: '2026-10-20' },
    { id: 'a4', title: 'Weeding', dueDate: '2026-11-10' },
  ],
};

const officers: OfficerOption[] = [{ id: 'o1', code: 'OFF-000001', name: 'Asha Kale', mobile: '9876500010', designation: null }];
const distributors: DistributorOption[] = [
  {
    id: 'd1',
    code: 'DST-000001',
    businessName: 'Wagholi Krushi',
    tierId: 't3',
    tier: { code: 'FSC', name: 'Sr. FSC', canAddSubordinates: false, canAddFarmers: true },
    areaIds: [],
  },
];
const crops = [{ id: 'c1', name: 'Sugarcane', isActive: true }] as Crop[];

const monitoringList = vi.fn();
const exportCsv = vi.fn();
const activity = vi.fn();
const addRemark = vi.fn();
const farmerActivity = vi.fn();
const alertsList = vi.fn();
const alertGet = vi.fn();
const alertRemark = vi.fn();
const alertClose = vi.fn();
vi.mock('@/api/schedules.api', async (orig) => ({
  ...(await orig<typeof import('@/api/schedules.api')>()),
  scheduleMonitoringApi: {
    list: (...a: unknown[]) => monitoringList(...a),
    exportCsv: (...a: unknown[]) => exportCsv(...a),
    activity: (...a: unknown[]) => activity(...a),
    addRemark: (...a: unknown[]) => addRemark(...a),
  },
  scheduleAlertsApi: {
    list: (...a: unknown[]) => alertsList(...a),
    get: (...a: unknown[]) => alertGet(...a),
    addRemark: (...a: unknown[]) => alertRemark(...a),
    close: (...a: unknown[]) => alertClose(...a),
  },
  farmerScheduleApi: { activity: (...a: unknown[]) => farmerActivity(...a) },
}));
const officerOptions = vi.fn();
const distributorOptions = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: { options: () => officerOptions() },
  distributorsApi: { options: () => distributorOptions() },
}));
const cropList = vi.fn();
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: () => cropList() },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    options: vi.fn(
      async (parentId: string) =>
        ({
          root: [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }],
          s1: [{ id: 'di1', name: 'Pune', level: 'DISTRICT', code: null }],
        })[parentId] ?? [],
    ),
  },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: vi.fn(async () => undefined) },
}));
/** Permissions of the signed-in admin; 'all' = Super Admin. */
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

const { ScheduleMonitoringPage } = await import('./ScheduleMonitoringPage');
const { ScheduleAlertsPage } = await import('./ScheduleAlertsPage');
const { ActivityDetailModal } = await import('./ActivityDetailModal');
const { locationsApi } = await import('@/api/locations.api');
const locationOptions = vi.mocked(locationsApi.options);
const defaultLocations = locationOptions.getMockImplementation()!;

function renderAt(element: ReactElement) {
  const router = createMemoryRouter(
    [
      { path: '/', element },
      { path: '/profiles/farmers/:id', element: <p>Farmer record page</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastMonitoringQuery = () => monitoringList.mock.calls.at(-1)![0] as Record<string, unknown>;
const lastAlertsQuery = () => alertsList.mock.calls.at(-1)![0] as Record<string, unknown>;
const longText = (n: number) => 'x'.repeat(n);

beforeEach(() => {
  perms = 'all';
  monitoringList.mockReset().mockResolvedValue({ data: [missed, late], meta });
  exportCsv.mockReset().mockResolvedValue('Farmer,Activity\n');
  activity.mockReset().mockResolvedValue(lateDetail);
  addRemark.mockReset().mockResolvedValue({ id: 'r2' });
  farmerActivity.mockReset().mockResolvedValue(lateDetail);
  alertsList.mockReset().mockResolvedValue({ data: [alertMissed, alertLate], meta });
  alertGet.mockReset().mockImplementation(async (id: string) => (id === 'al2' ? alertLateDetail : alertMissedDetail));
  alertRemark.mockReset().mockResolvedValue({ id: 'r10' });
  alertClose.mockReset().mockResolvedValue({ ...alertMissed, status: 'CLOSED' });
  officerOptions.mockReset().mockResolvedValue(officers);
  distributorOptions.mockReset().mockResolvedValue(distributors);
  cropList.mockReset().mockResolvedValue(crops);
  toastSuccess.mockReset();
  toastError.mockReset();
  locationOptions.mockClear().mockImplementation(defaultLocations);
});

describe('<ScheduleMonitoringPage>', () => {
  it('loads by due date and shows the status badges', async () => {
    renderAt(<ScheduleMonitoringPage />);
    expect(await screen.findByText('Basal dose')).toBeInTheDocument();
    expect(monitoringList).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'dueDate', sortOrder: 'asc', page: 1, limit: 20 }),
      expect.anything(),
    );
    expect(lastMonitoringQuery()).not.toHaveProperty('status');
    const missedRow = screen.getByText('Basal dose').closest('tr')!;
    expect(within(missedRow).getByText('Missed')).toBeInTheDocument();
    expect(within(missedRow).getByText('Missed before registration')).toBeInTheDocument();
    expect(within(missedRow).queryByText('Completed late')).not.toBeInTheDocument();
    const lateRow = screen.getByText('First irrigation').closest('tr')!;
    expect(within(lateRow).getByText('Completed')).toBeInTheDocument();
    expect(within(lateRow).getByText('Completed late')).toBeInTheDocument();
    expect(within(lateRow).getByText(/Day 15/)).toBeInTheDocument();
  });

  it('sends every filter', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleMonitoringPage />);
    await screen.findByText('Basal dose');

    const status = screen.getByRole('group', { name: 'Status' });
    await user.click(within(status).getByRole('button', { name: 'Missed' }));
    expect(lastMonitoringQuery()).toMatchObject({ status: 'MISSED' });
    await user.click(within(status).getByRole('button', { name: 'Upcoming' }));
    expect(lastMonitoringQuery()).toMatchObject({ status: 'UPCOMING,MISSED' });
    expect(within(status).getByRole('button', { name: 'Missed', pressed: true })).toBeInTheDocument();

    await user.click(screen.getByRole('checkbox', { name: 'Missed before registration' }));
    expect(lastMonitoringQuery()).toMatchObject({ missedBeforeRegistration: 'true', status: 'UPCOMING,MISSED' });
    await user.click(screen.getByRole('checkbox', { name: 'Completed late' }));
    expect(lastMonitoringQuery()).toMatchObject({ completedLate: 'true' });

    await waitFor(() => expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: /Asha Kale/ })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Officer'), 'none');
    expect(lastMonitoringQuery()).toMatchObject({ officerId: 'none' });
    await user.selectOptions(screen.getByLabelText('Distributor'), 'none');
    expect(lastMonitoringQuery()).toMatchObject({ distributorId: 'none', officerId: 'none' });
    await waitFor(() => expect(within(screen.getByLabelText('Crop')).getByRole('option', { name: 'Sugarcane' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Crop'), 'c1');
    expect(lastMonitoringQuery()).toMatchObject({ cropId: 'c1' });

    await user.selectOptions(await screen.findByLabelText('State'), 's1');
    expect(lastMonitoringQuery()).toMatchObject({ locationId: 's1' });

    const due = screen.getByRole('group', { name: 'Due' });
    await user.type(within(due).getByLabelText('Due from'), '2026-11-01');
    expect(lastMonitoringQuery()).toMatchObject({ from: '2026-11-01' });
    await user.type(within(due).getByLabelText('Due to'), '2026-11-30');
    expect(lastMonitoringQuery()).toMatchObject({ from: '2026-11-01', to: '2026-11-30' });

    await user.type(screen.getByLabelText('Search farmer, mobile, Farmer ID or activity'), 'Ganesh{Enter}');
    expect(lastMonitoringQuery()).toMatchObject({ search: 'Ganesh', cropId: 'c1', locationId: 's1' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastMonitoringQuery();
    for (const k of [
      'status',
      'missedBeforeRegistration',
      'completedLate',
      'officerId',
      'distributorId',
      'cropId',
      'locationId',
      'from',
      'to',
      'search',
    ])
      expect(cleared).not.toHaveProperty(k);
  });

  it('exports with the filters; needs schedule_monitoring:export and shows the server error', async () => {
    const user = userEvent.setup();
    const createUrl = vi.fn(() => 'blob:csv');
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: vi.fn() });
    // jsdom cannot follow a download link; the click itself is what matters.
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    renderAt(<ScheduleMonitoringPage />);
    await screen.findByText('Basal dose');
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Missed' }));
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));
    expect(exportCsv).toHaveBeenCalledWith(expect.objectContaining({ status: 'MISSED', sortBy: 'dueDate', sortOrder: 'asc' }));
    expect(exportCsv.mock.calls[0]![0]).not.toHaveProperty('page');
    expect(createUrl).toHaveBeenCalled();
    expect(click).toHaveBeenCalledTimes(1);

    exportCsv.mockRejectedValueOnce(new ApiError(422, 'VALIDATION_ERROR', 'Too many rows: narrow the filters (at most 10000)'));
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('Export failed: Too many rows: narrow the filters (at most 10000)'));
  });

  it('hides Export without schedule_monitoring:export and rows do not open without :view', async () => {
    const user = userEvent.setup();
    perms = ['schedule_monitoring:list'];
    renderAt(<ScheduleMonitoringPage />);
    await screen.findByText('Basal dose');
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument();
    // No option lists without their permissions.
    expect(screen.queryByLabelText('Officer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Crop')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(officerOptions).not.toHaveBeenCalled();
    await user.click(screen.getByText('Basal dose'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(activity).not.toHaveBeenCalled();
  });

  it('a row opens the activity: form answers, photos, note and remarks; the farmer link opens the record', async () => {
    const user = userEvent.setup();
    const router = renderAt(<ScheduleMonitoringPage />);
    await user.click(await screen.findByText('First irrigation'));
    const dialog = await screen.findByRole('dialog', { name: 'First irrigation' });
    expect(activity).toHaveBeenCalledWith('a2');
    expect(within(dialog).getByText('Day 15 after plantation · due Nov 4, 2026', { exact: false })).toBeInTheDocument();
    expect(within(dialog).getByText('Completed late')).toBeInTheDocument();
    const form = within(dialog).getByRole('region', { name: 'Completion form' });
    expect(within(form).getByText('Water used (litres) *')).toBeInTheDocument();
    expect(within(form).getByText('1200')).toBeInTheDocument();
    expect(within(form).getByText('Not answered')).toBeInTheDocument();
    expect(within(form).getByText('Done after the rain stopped.')).toBeInTheDocument();
    const photos = within(dialog).getByRole('region', { name: 'Proof photos' });
    expect(within(photos).getByRole('button', { name: 'Open Proof photo 1 full size' })).toBeInTheDocument();
    expect(within(photos).getByRole('button', { name: 'Open Proof photo 2 full size' })).toBeInTheDocument();
    expect(within(dialog).getByText('Called the farmer, the pump was broken.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('link', { name: 'Open farmer record' }));
    expect(router.state.location.pathname).toBe('/profiles/farmers/f1');
  });

  it('Add remark checks 10–500 characters, posts the trimmed text and reloads', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleMonitoringPage />);
    await user.click(await screen.findByText('First irrigation'));
    const dialog = await screen.findByRole('dialog', { name: 'First irrigation' });
    const box = within(dialog).getByLabelText('Follow-up remark');
    await user.type(box, '  too short ');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    expect(within(dialog).getByText('Remark: at least 10 characters')).toBeInTheDocument();
    expect(addRemark).not.toHaveBeenCalled();
    expect(box).toHaveAttribute('maxLength', '500');

    await user.clear(box);
    await user.type(box, '  Spoke to the farmer about irrigation.  ');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    // From the monitoring page there is no alert to follow up: no alertId.
    await waitFor(() => expect(addRemark).toHaveBeenCalledWith('a2', 'Spoke to the farmer about irrigation.', undefined));
    expect(toastSuccess).toHaveBeenCalledWith('Remark added');
    await waitFor(() => expect(activity).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(monitoringList).toHaveBeenCalledTimes(2)); // the list reloads (remark count)
    expect(box).toHaveValue('');
  });

  it('shows the server error of a remark (409 with Reload)', async () => {
    const user = userEvent.setup();
    addRemark.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This activity was replaced by a crop correction.'));
    renderAt(<ScheduleMonitoringPage />);
    await user.click(await screen.findByText('First irrigation'));
    const dialog = await screen.findByRole('dialog', { name: 'First irrigation' });
    await user.type(within(dialog).getByLabelText('Follow-up remark'), 'Spoke to the farmer today.');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    expect(await within(dialog).findByText('This activity was replaced by a crop correction.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(activity).toHaveBeenCalledTimes(2));
  });
});

describe('<ActivityDetailModal>', () => {
  it('with farmerId loads through the farmer record and needs schedule_monitoring:create to add a remark', async () => {
    perms = ['farmers:view'];
    renderAt(<ActivityDetailModal activityId="a2" farmerId="f1" onClose={() => undefined} />);
    const dialog = await screen.findByRole('dialog', { name: 'First irrigation' });
    expect(farmerActivity).toHaveBeenCalledWith('f1', 'a2');
    expect(activity).not.toHaveBeenCalled();
    expect(within(dialog).getByText('Called the farmer, the pump was broken.')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Follow-up remark')).not.toBeInTheDocument();
    // Already on the farmer record: no link back to it.
    expect(within(dialog).queryByRole('link', { name: 'Open farmer record' })).not.toBeInTheDocument();
  });

  it('a superseded activity takes no remarks; a load error is shown', async () => {
    farmerActivity.mockResolvedValueOnce({ ...lateDetail, superseded: true });
    const { unmount } = render(
      <RouterProvider
        router={createMemoryRouter([
          { path: '/', element: <ActivityDetailModal activityId="a2" farmerId="f1" onClose={() => undefined} /> },
        ])}
      />,
    );
    const dialog = await screen.findByRole('dialog', { name: 'First irrigation' });
    expect(within(dialog).getByText('Superseded')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Follow-up remark')).not.toBeInTheDocument();
    unmount();

    activity.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Activity not found'));
    renderAt(<ActivityDetailModal activityId="zz" onClose={() => undefined} />);
    expect(await screen.findByText('Activity not found')).toBeInTheDocument();
  });
});

describe('<ScheduleAlertsPage>', () => {
  it('opens with Open + Followed up, newest first, and sends the filters', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleAlertsPage />);
    expect(await screen.findByText('Ganesh Jadhav')).toBeInTheDocument();
    expect(alertsList).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'OPEN,FOLLOWED_UP', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    const status = screen.getByRole('group', { name: 'Status' });
    expect(within(status).getByRole('button', { name: 'Open and followed up', pressed: true })).toBeInTheDocument();
    const lateRow = screen.getByText('Ravi Patil').closest('tr')!;
    expect(within(lateRow).getByText('Late registration')).toBeInTheDocument();
    expect(within(lateRow).getByText('3 missed before registration')).toBeInTheDocument();
    expect(within(lateRow).getByText('Farmer will visit the office.')).toBeInTheDocument();
    const missedRow = screen.getByText('Ganesh Jadhav').closest('tr')!;
    expect(within(missedRow).getByText('Missed activity')).toBeInTheDocument();
    expect(within(missedRow).getByText('Earthing up')).toBeInTheDocument();
    expect(within(missedRow).getByText('No officer')).toBeInTheDocument();

    await user.click(within(status).getByRole('button', { name: 'Closed' }));
    expect(lastAlertsQuery()).toMatchObject({ status: 'CLOSED' });
    await user.click(within(status).getByRole('button', { name: 'All' }));
    expect(lastAlertsQuery()).toMatchObject({ status: 'OPEN,FOLLOWED_UP,CLOSED' });

    await user.selectOptions(screen.getByLabelText('Type'), 'LATE_REGISTRATION');
    expect(lastAlertsQuery()).toMatchObject({ type: 'LATE_REGISTRATION' });
    await waitFor(() => expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: /Asha Kale/ })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Officer'), 'none');
    expect(lastAlertsQuery()).toMatchObject({ officerId: 'none' });
    await waitFor(() => expect(within(screen.getByLabelText('Crop')).getByRole('option', { name: 'Sugarcane' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Crop'), 'c1');
    expect(lastAlertsQuery()).toMatchObject({ cropId: 'c1' });
    await user.selectOptions(await screen.findByLabelText('State'), 's1');
    expect(lastAlertsQuery()).toMatchObject({ locationId: 's1' });
    await user.type(screen.getByLabelText('Raised from'), '2026-12-01');
    await user.type(screen.getByLabelText('Raised to'), '2026-12-09');
    expect(lastAlertsQuery()).toMatchObject({ from: '2026-12-01', to: '2026-12-09' });
    await user.type(screen.getByLabelText('Search farmer, mobile or Farmer ID'), 'Ravi{Enter}');
    expect(lastAlertsQuery()).toMatchObject({ search: 'Ravi', type: 'LATE_REGISTRATION', status: 'OPEN,FOLLOWED_UP,CLOSED' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastAlertsQuery();
    expect(cleared).toMatchObject({ status: 'OPEN,FOLLOWED_UP' });
    for (const k of ['type', 'officerId', 'cropId', 'locationId', 'from', 'to', 'search']) expect(cleared).not.toHaveProperty(k);
  });

  it('records a remark (10–500) on an alert and reloads the queue', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ravi Patil'));
    const dialog = await screen.findByRole('dialog', { name: 'Late registration · Ravi Patil' });
    expect(alertGet).toHaveBeenCalledWith('al2');
    const missedList = within(dialog).getByRole('region', { name: 'Activities missed before registration' });
    expect(within(missedList).getByText('Basal dose')).toBeInTheDocument();
    expect(within(missedList).getByText('Weeding')).toBeInTheDocument();
    expect(within(dialog).getByRole('region', { name: 'Follow-up remarks' })).toHaveTextContent('Farmer will visit the office.');

    await user.type(within(dialog).getByLabelText('Follow-up remark'), 'short');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    expect(within(dialog).getByText('Remark: at least 10 characters')).toBeInTheDocument();
    expect(alertRemark).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByLabelText('Follow-up remark'));
    await user.type(within(dialog).getByLabelText('Follow-up remark'), 'Called, farmer will register correctly.');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    await waitFor(() => expect(alertRemark).toHaveBeenCalledWith('al2', 'Called, farmer will register correctly.'));
    await waitFor(() => expect(alertGet).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(alertsList).toHaveBeenCalledTimes(2));
  });

  it('rejects a remark over 500 characters', async () => {
    const { remarkError } = await import('./scheduleParts');
    expect(remarkError(longText(501))).toBe('Remark: at most 500 characters');
    expect(remarkError(`  ${longText(10)}  `)).toBeNull();
    expect(remarkError(`  ${longText(9)}  `)).toBe('Remark: at least 10 characters');
  });

  it('closes an alert with an optional reason; a closed alert has no actions', async () => {
    const user = userEvent.setup();
    alertGet.mockResolvedValueOnce(alertMissedDetail).mockResolvedValueOnce({
      ...alertMissedDetail,
      status: 'CLOSED',
      closedAt: '2026-12-09T06:00:00.000Z',
      closedBy: { id: 'u1', name: 'Super Admin' },
      closeReason: 'Farmer completed it late',
    });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.click(within(dialog).getByRole('button', { name: 'Close alert' }));
    await user.type(within(dialog).getByLabelText('Reason for closing (optional)'), '  Farmer completed it late ');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm close' }));
    await waitFor(() => expect(alertClose).toHaveBeenCalledWith('al1', 'Farmer completed it late'));
    expect(toastSuccess).toHaveBeenCalledWith('Alert closed');
    expect(await within(dialog).findByText(/Farmer completed it late/)).toBeInTheDocument();
    expect(within(dialog).getByText('Closed')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close alert' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Follow-up remark')).not.toBeInTheDocument();
    await waitFor(() => expect(alertsList).toHaveBeenCalledTimes(2));
  });

  it('closes without a reason and shows a 409 with Reload', async () => {
    const user = userEvent.setup();
    alertClose.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This alert is already closed.'));
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.click(within(dialog).getByRole('button', { name: 'Close alert' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm close' }));
    expect(await within(dialog).findByText('This alert is already closed.')).toBeInTheDocument();
    expect(alertClose).toHaveBeenCalledWith('al1', undefined);
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(alertGet).toHaveBeenCalledTimes(2));
  });

  it('a 409 on a remark (alert closed meanwhile) is shown', async () => {
    const user = userEvent.setup();
    alertRemark.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This alert is closed.'));
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.type(within(dialog).getByLabelText('Follow-up remark'), 'Tried calling twice today.');
    await user.click(within(dialog).getByRole('button', { name: 'Add remark' }));
    expect(await within(dialog).findByText('This alert is closed.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  });

  it('gates remark (schedule_alerts:create) and close (schedule_alerts:edit); a CLOSED alert shows neither', async () => {
    const user = userEvent.setup();
    perms = ['schedule_alerts:list', 'schedule_alerts:view'];
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    expect(within(dialog).queryByLabelText('Follow-up remark')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close alert' })).not.toBeInTheDocument();
    // No schedule_monitoring:view: the activity cannot be opened.
    expect(within(dialog).queryByRole('button', { name: /Open activity/ })).not.toBeInTheDocument();
  });

  it('a CLOSED alert opened from the list shows no remark or close action', async () => {
    const user = userEvent.setup();
    alertGet.mockResolvedValueOnce({
      ...alertMissedDetail,
      status: 'CLOSED',
      closedAt: '2026-12-09T06:00:00.000Z',
      closedBy: { id: 'u1', name: 'Super Admin' },
      closeReason: null,
    });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    expect(within(dialog).getByText('Closed')).toBeInTheDocument();
    expect(within(dialog).getByText(/by Super Admin/)).toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Follow-up remark')).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Close alert' })).not.toBeInTheDocument();
  });

  it('"Open activity" shows the activity in place of the alert and comes back to it', async () => {
    const user = userEvent.setup();
    activity.mockResolvedValue({ ...lateDetail, id: 'a3', title: 'Earthing up', status: 'MISSED', completedLate: false, remarks: [] });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.click(within(dialog).getByRole('button', { name: 'Open activity Earthing up' }));
    const act = await screen.findByRole('dialog', { name: 'Earthing up' });
    expect(activity).toHaveBeenCalledWith('a3');
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await user.click(within(act).getAllByRole('button', { name: 'Close' }).at(-1)!);
    expect(await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' })).toBeInTheDocument();
  });
});

describe('step 14 review fixes', () => {
  it('opens an activity from the keyboard through the title button (rows are mouse-only)', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleMonitoringPage />);
    const open = await screen.findByRole('button', { name: 'First irrigation: open activity of Ganesh Jadhav' });
    expect(open.tabIndex).toBe(0);
    open.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'First irrigation' })).toBeInTheDocument();
    expect(activity).toHaveBeenCalledWith('a2');
  });

  it('without schedule_monitoring:view the title is plain text (no open button)', async () => {
    perms = ['schedule_monitoring:list'];
    renderAt(<ScheduleMonitoringPage />);
    await screen.findByText('Basal dose');
    expect(screen.queryByRole('button', { name: /open activity of/ })).not.toBeInTheDocument();
  });

  it('opens an alert from the keyboard through the farmer button', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleAlertsPage />);
    const open = await screen.findByRole('button', { name: 'Ravi Patil: open late registration alert' });
    open.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Late registration · Ravi Patil' })).toBeInTheDocument();
  });

  it('an inverted due range shows a field error and sends neither the list nor the export request', async () => {
    const user = userEvent.setup();
    renderAt(<ScheduleMonitoringPage />);
    await screen.findByText('Basal dose');
    const due = screen.getByRole('group', { name: 'Due' });
    fireEvent.change(within(due).getByLabelText('Due from'), { target: { value: '2026-12-20' } });
    await waitFor(() => expect(lastMonitoringQuery()).toMatchObject({ from: '2026-12-20' }));
    const calls = monitoringList.mock.calls.length;
    fireEvent.change(within(due).getByLabelText('Due to'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText('Due: from must be on or before to')).toBeInTheDocument();
    expect(within(due).getByLabelText('Due to')).toHaveAttribute('aria-invalid', 'true');
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(monitoringList).toHaveBeenCalledTimes(calls);
    expect(screen.queryByText('Basal dose')).not.toBeInTheDocument();
    const exportBtn = screen.getByRole('button', { name: /Export CSV/ });
    expect(exportBtn).toBeDisabled();
    await user.click(exportBtn);
    expect(exportCsv).not.toHaveBeenCalled();

    fireEvent.change(within(due).getByLabelText('Due to'), { target: { value: '2026-12-31' } });
    await waitFor(() => expect(lastMonitoringQuery()).toMatchObject({ from: '2026-12-20', to: '2026-12-31' }));
    expect(screen.queryByText('Due: from must be on or before to')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Export CSV/ })).toBeEnabled();
  });

  it('an inverted raised range on the queue shows a field error and sends no list request', async () => {
    renderAt(<ScheduleAlertsPage />);
    await screen.findByText('Ganesh Jadhav');
    fireEvent.change(screen.getByLabelText('Raised from'), { target: { value: '2026-12-09' } });
    await waitFor(() => expect(lastAlertsQuery()).toMatchObject({ from: '2026-12-09' }));
    fireEvent.change(screen.getByLabelText('Raised to'), { target: { value: '2026-12-01' } });
    expect(await screen.findByText('Raised: from must be on or before to')).toBeInTheDocument();
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(alertsList.mock.calls.some(([q]) => (q as Record<string, unknown>).to === '2026-12-01')).toBe(false);
  });

  it('a remark on an activity opened from a Late Registration alert is sent with that alert id', async () => {
    const user = userEvent.setup();
    activity.mockResolvedValue({ ...lateDetail, id: 'a1', title: 'Basal dose', status: 'MISSED', completedLate: false, remarks: [] });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ravi Patil'));
    const dialog = await screen.findByRole('dialog', { name: 'Late registration · Ravi Patil' });
    await user.click(within(dialog).getByRole('button', { name: 'Open activity Basal dose' }));
    const act = await screen.findByRole('dialog', { name: 'Basal dose' });
    expect(within(act).getByText("The remark is also recorded as the alert's follow-up.")).toBeInTheDocument();
    await user.type(within(act).getByLabelText('Follow-up remark'), 'Called, farmer missed the basal dose.');
    await user.click(within(act).getByRole('button', { name: 'Add remark' }));
    await waitFor(() => expect(addRemark).toHaveBeenCalledWith('a1', 'Called, farmer missed the basal dose.', 'al2'));
    await waitFor(() => expect(alertsList).toHaveBeenCalledTimes(2));
    await user.click(within(act).getAllByRole('button', { name: 'Close' }).at(-1)!);
    await screen.findByRole('dialog', { name: 'Late registration · Ravi Patil' });
    expect(alertGet).toHaveBeenCalledTimes(2); // the alert reloads (followed up now)
  });

  it('from a closed alert the activity remark goes without an alert id; from the monitoring page too', async () => {
    const user = userEvent.setup();
    alertGet.mockResolvedValue({ ...alertMissedDetail, status: 'CLOSED', closedAt: '2026-12-09T06:00:00.000Z' });
    activity.mockResolvedValue({ ...lateDetail, id: 'a3', title: 'Earthing up', remarks: [] });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    const dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.click(within(dialog).getByRole('button', { name: 'Open activity Earthing up' }));
    const act = await screen.findByRole('dialog', { name: 'Earthing up' });
    expect(within(act).queryByText(/also recorded as the alert/)).not.toBeInTheDocument();
    await user.type(within(act).getByLabelText('Follow-up remark'), 'Farmer did it after closing.');
    await user.click(within(act).getByRole('button', { name: 'Add remark' }));
    await waitFor(() => expect(addRemark).toHaveBeenCalledTimes(1));
    expect(addRemark.mock.calls[0]).toEqual(['a3', 'Farmer did it after closing.', undefined]);
  });

  it('a remark being typed on an alert survives opening one of its activities', async () => {
    const user = userEvent.setup();
    activity.mockResolvedValue({ ...lateDetail, id: 'a3', title: 'Earthing up', remarks: [] });
    renderAt(<ScheduleAlertsPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    let dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    await user.type(within(dialog).getByLabelText('Follow-up remark'), 'Half typed remark');
    await user.click(within(dialog).getByRole('button', { name: 'Open activity Earthing up' }));
    const act = await screen.findByRole('dialog', { name: 'Earthing up' });
    await user.click(within(act).getAllByRole('button', { name: 'Close' }).at(-1)!);
    dialog = await screen.findByRole('dialog', { name: 'Missed activity · Ganesh Jadhav' });
    expect(within(dialog).getByLabelText('Follow-up remark')).toHaveValue('Half typed remark');

    // Another alert starts empty.
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByText('Ravi Patil'));
    const other = await screen.findByRole('dialog', { name: 'Late registration · Ravi Patil' });
    expect(within(other).getByLabelText('Follow-up remark')).toHaveValue('');
  });
});

afterEach(() => {
  perms = 'all';
});
