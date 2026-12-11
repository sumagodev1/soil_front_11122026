import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { Crop } from '@/api/crops.api';
import type { FarmerDetail } from '@/api/farmerManagement.api';
import type { CorrectionResult, Farm, Plantation, ScheduleActivityItem } from '@/api/schedules.api';
import type { ActivityDetailModalProps } from '@/pages/schedules/ActivityDetailModal';

const farmer = {
  id: 'f1',
  code: 'FRM-000001',
  mobile: '9876500002',
  status: 'ACTIVE',
  statusReason: null,
  loginEnabled: true,
  userId: 'u1',
  user: { id: 'u1', username: 'ganesh', name: 'Ganesh Pawar' },
  createdAt: '2026-12-01T05:00:00.000Z',
  updatedAt: '2026-12-05T05:00:00.000Z',
  deletedAt: null,
  name: 'Ganesh Pawar',
  firstName: 'Ganesh',
  lastName: 'Pawar',
  dateOfBirth: null,
  villageId: 'v1',
  village: { id: 'v1', name: 'Wagholi', code: null },
  villagePath: 'Wagholi, Haveli, Pune, Maharashtra',
  officerId: null,
  officer: null,
  distributorId: null,
  distributor: null,
  farmLatitude: null,
  farmLongitude: null,
  source: 'APP',
  photoKey: null,
  whatsappConfirmed: false,
  whatsappConfirmedAt: null,
  address: null,
  farmAddress: null,
  consentAt: null,
  language: 'mr',
  isNew: false,
  lastLoginAt: null,
} as FarmerDetail;

const plantation = (over: Partial<Plantation>): Plantation => ({
  id: 'p1',
  farm: { id: 'farm1', name: 'Home field' },
  crop: { id: 'c1', name: 'Tomato' },
  variety: 'Abhinav',
  season: { id: 's1', name: 'Rabi' },
  plantationDate: '2026-10-20',
  area: 1.5,
  areaUnit: 'Acre',
  remarks: 'Drip irrigated',
  status: 'ACTIVE',
  harvestedAt: null,
  photoKeys: ['uploads/plantation/a.jpg', 'uploads/plantation/b.jpg'],
  schedule: { id: 'sch1', version: 2 },
  isLateRegistration: true,
  missedBeforeRegistration: 3,
  registeredAt: '2026-12-09T05:00:00.000Z',
  updatedAt: '2026-12-09T05:00:00.000Z',
  counts: { upcoming: 14, dueToday: 1, completed: 6, missed: 2 },
  compliancePercent: 75,
  ...over,
});
const farms: Farm[] = [
  {
    id: 'farm1',
    name: 'Home field',
    village: { id: 'v1', path: 'Wagholi, Haveli, Pune, Maharashtra' },
    latitude: 18.5,
    longitude: 73.9,
    totalArea: 4,
    areaUnit: 'Acre',
    irrigationSource: 'Well',
    soilType: 'Black',
    createdAt: '2026-12-01T05:00:00.000Z',
    plantations: [
      plantation({}),
      plantation({
        id: 'p2',
        crop: { id: 'c2', name: 'Onion' },
        variety: null,
        status: 'HARVESTED',
        harvestedAt: '2026-12-08T05:00:00.000Z',
        schedule: null,
        isLateRegistration: false,
        missedBeforeRegistration: 0,
        photoKeys: [],
        remarks: null,
        counts: { upcoming: 0, dueToday: 0, completed: 0, missed: 0 },
        compliancePercent: null,
      }),
    ],
  },
  {
    id: 'farm2',
    name: 'River plot',
    village: null,
    latitude: null,
    longitude: null,
    totalArea: 2,
    areaUnit: null,
    irrigationSource: null,
    soilType: null,
    createdAt: '2026-12-02T05:00:00.000Z',
    plantations: [],
  },
];

const ref = (p: Plantation) => ({
  id: p.id,
  crop: p.crop,
  variety: p.variety,
  farm: p.farm,
  plantationDate: p.plantationDate,
  status: p.status,
});
const item = (over: Partial<ScheduleActivityItem>): ScheduleActivityItem => ({
  id: 'a1',
  title: 'First irrigation',
  dayOffset: 0,
  dueDate: '2026-10-20',
  windowEndDate: '2026-10-23',
  status: 'MISSED',
  missedBeforeRegistration: true,
  missedOn: '2026-12-09',
  completedAt: null,
  completedLate: false,
  photoRequired: false,
  remarkCount: 0,
  superseded: false,
  farmer: { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi' },
  officer: null,
  distributor: null,
  plantation: ref(farms[0]!.plantations[0]!),
  ...over,
});
const scheduleRows: ScheduleActivityItem[] = [
  item({}),
  item({
    id: 'a2',
    title: 'Fertiliser dose',
    dayOffset: 15,
    dueDate: '2026-11-04',
    windowEndDate: '2026-11-04',
    status: 'COMPLETED',
    missedBeforeRegistration: false,
    missedOn: null,
    completedAt: '2026-12-09T06:00:00.000Z',
    completedLate: true,
    photoRequired: true,
    remarkCount: 2,
  }),
  item({
    id: 'a3',
    title: 'Onion weeding',
    dayOffset: 20,
    dueDate: '2026-12-20',
    windowEndDate: '2026-12-22',
    status: 'UPCOMING',
    missedBeforeRegistration: false,
    missedOn: null,
    plantation: ref(farms[0]!.plantations[1]!),
  }),
];
const crops = [
  { id: 'c1', name: 'Tomato', isActive: true, varieties: [{ id: 'v1', name: 'Abhinav', isActive: true }] },
  {
    id: 'c3',
    name: 'Chilli',
    isActive: true,
    varieties: [
      { id: 'v3', name: 'Jwala', isActive: true },
      { id: 'v4', name: 'Old one', isActive: false },
    ],
  },
] as unknown as Crop[];

const get = vi.fn();
const assignments = vi.fn();
const farmsFn = vi.fn();
const schedule = vi.fn();
const correct = vi.fn();
const cropList = vi.fn();
const toastSuccess = vi.fn();
const modalProps = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
vi.mock('@/api/schedules.api', async (orig) => ({
  ...(await orig<typeof import('@/api/schedules.api')>()),
  farmerScheduleApi: {
    farms: (...a: unknown[]) => farmsFn(...a),
    schedule: (...a: unknown[]) => schedule(...a),
    activity: vi.fn(),
  },
  scheduleMonitoringApi: { correct: (...a: unknown[]) => correct(...a) },
}));
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: (...a: unknown[]) => cropList(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: vi.fn(async () => undefined) },
}));
/** The activity dialog is built separately (FE-1): only its props matter here. */
vi.mock('@/pages/schedules/ActivityDetailModal', () => ({
  ActivityDetailModal: (p: ActivityDetailModalProps) => {
    modalProps(p);
    return p.activityId ? (
      <div role="dialog" aria-label="Activity detail">
        Activity {p.activityId} of farmer {p.farmerId}
        <button onClick={p.onClose}>Close activity</button>
      </div>
    ) : null;
  },
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn(), info: vi.fn() },
}));

const { FarmerDetailPage } = await import('./FarmerDetailPage');
const { addDays, formatDay, todayIst } = await import('./farmerParts');

const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/profiles/farmers/:id', element: <FarmerDetailPage /> }], { initialEntries: [url] })}
    />,
  );
const plantationCard = (name: string) => screen.getByRole('listitem', { name: `Plantation ${name}` });

describe('Farmer record: farms & plantations and schedule (step 14)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    farmsFn.mockReset().mockResolvedValue(farms);
    schedule.mockReset().mockResolvedValue(scheduleRows);
    correct.mockReset();
    cropList.mockReset().mockResolvedValue(crops);
    toastSuccess.mockReset();
    modalProps.mockReset();
  });

  it('shows the Farms & plantations and Schedule tabs with farmers:view and no later-steps note', async () => {
    perms = ['farmers:view'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.getByRole('tab', { name: 'Farms & plantations' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Schedule' })).toBeInTheDocument();
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
  });

  it('hides both tabs for a deleted farmer', async () => {
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Farms & plantations' })).not.toBeInTheDocument();
    expect(farmsFn).not.toHaveBeenCalled();
  });

  it('lists farms with plantations, photos, counts, compliance, the late badge and harvested status', async () => {
    renderAt('/profiles/farmers/f1?tab=farms');
    const farm = await screen.findByRole('region', { name: 'Farm: Home field' });
    expect(farmsFn).toHaveBeenCalledWith('f1');
    expect(screen.getByRole('tab', { name: 'Farms & plantations', selected: true })).toBeInTheDocument();
    expect(within(farm).getByText('Wagholi, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(within(farm).getByText('4 Acre')).toBeInTheDocument();
    expect(within(farm).getByText('Well')).toBeInTheDocument();
    expect(within(farm).getByRole('link', { name: /Open in Google Maps/ })).toBeInTheDocument();
    expect(within(farm).getByText('Plantations (2)')).toBeInTheDocument();

    const tomato = plantationCard('Tomato · Abhinav');
    expect(within(tomato).getByText(new RegExp(`Planted ${formatDay('2026-10-20')} · Rabi · 1.5 Acre`))).toBeInTheDocument();
    expect(within(tomato).getByText('Active')).toBeInTheDocument();
    expect(within(tomato).getByText('Late registration · 3 missed before registration')).toBeInTheDocument();
    expect(within(tomato).getByText('Schedule v2')).toBeInTheDocument();
    const count = (label: string) => within(tomato).getByText(label).nextElementSibling;
    expect(count('Upcoming')).toHaveTextContent('14');
    expect(count('Due today')).toHaveTextContent('1');
    expect(count('Completed')).toHaveTextContent('6');
    expect(count('Missed')).toHaveTextContent('2');
    expect(count('Compliance')).toHaveTextContent('75%');
    expect(within(tomato).getByRole('button', { name: 'Open Tomato · Abhinav photo 1 full size' })).toBeInTheDocument();
    expect(within(tomato).getByRole('button', { name: 'Open Tomato · Abhinav photo 2 full size' })).toBeInTheDocument();
    expect(within(tomato).getByText('Drip irrigated')).toBeInTheDocument();
    expect(within(tomato).getByRole('button', { name: 'Correct Tomato · Abhinav' })).toBeInTheDocument();

    const onion = plantationCard('Onion');
    expect(within(onion).getByText('Harvested')).toBeInTheDocument();
    expect(within(onion).getByText('No schedule yet')).toBeInTheDocument();
    expect(within(onion).queryByText(/Late registration/)).not.toBeInTheDocument();
    expect(within(onion).getByText('Compliance').nextElementSibling).toHaveTextContent('—');
    expect(within(onion).getByText('No photos.')).toBeInTheDocument();
    // A harvested plantation cannot be corrected.
    expect(within(onion).queryByRole('button', { name: /Correct/ })).not.toBeInTheDocument();

    expect(within(screen.getByRole('region', { name: 'Farm: River plot' })).getByText('No plantations on this farm.')).toBeInTheDocument();
  });

  it('shows Correct only with schedule_monitoring:approve', async () => {
    perms = ['farmers:view'];
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    expect(screen.queryByRole('button', { name: /Correct/ })).not.toBeInTheDocument();
  });

  it('shows the empty state when the farmer has no farm', async () => {
    farmsFn.mockResolvedValue([]);
    renderAt('/profiles/farmers/f1?tab=farms');
    expect(await screen.findByText(/No farms yet/)).toBeInTheDocument();
  });

  it('validates the correction, sends the date change with expectedUpdatedAt and shows the result counts', async () => {
    const user = userEvent.setup();
    const newDate = addDays(todayIst(), -40);
    const result: CorrectionResult = {
      plantation: plantation({ plantationDate: newDate, updatedAt: '2026-12-09T07:00:00.000Z', isLateRegistration: false }),
      moved: 12,
      generated: 0,
      superseded: 0,
      alertsClosed: 2,
    };
    correct.mockResolvedValue(result);
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    const date = within(dialog).getByLabelText('Plantation date');
    expect(date).toHaveValue('2026-10-20');
    expect(date).toHaveAttribute('max', addDays(todayIst(), 30));

    // Nothing changed and no reason.
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(within(dialog).getByText('Change the plantation date, the crop or the variety')).toBeInTheDocument();
    expect(within(dialog).getByText('Reason: at least 10 characters')).toBeInTheDocument();

    // More than 30 days ahead, reason too short.
    fireEvent.change(date, { target: { value: addDays(todayIst(), 31) } });
    await user.type(within(dialog).getByLabelText('Reason'), 'Too short');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(within(dialog).getByText('Plantation date: at most 30 days from today')).toBeInTheDocument();
    expect(within(dialog).getByText('Reason: at least 10 characters')).toBeInTheDocument();
    expect(within(dialog).queryByText('Change the plantation date, the crop or the variety')).not.toBeInTheDocument();
    expect(correct).not.toHaveBeenCalled();

    fireEvent.change(date, { target: { value: newDate } });
    await user.type(within(dialog).getByLabelText('Reason'), ', farmer entered the sowing date');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith('p1', {
        plantationDate: newDate,
        reason: 'Too short, farmer entered the sowing date',
        expectedUpdatedAt: '2026-12-09T05:00:00.000Z',
      }),
    );
    expect(await within(dialog).findByText('The schedule was recalculated. The farmer is notified.')).toBeInTheDocument();
    const value = (label: string) => within(dialog).getByText(label).nextElementSibling;
    expect(value('Activities moved')).toHaveTextContent('12');
    expect(value('Activities generated')).toHaveTextContent('0');
    expect(value('Activities replaced')).toHaveTextContent('0');
    expect(value('Alerts closed')).toHaveTextContent('2');
    expect(toastSuccess).toHaveBeenCalledWith('Tomato: schedule recalculated');
    // The card behind shows the corrected plantation.
    expect(within(plantationCard('Tomato · Abhinav')).getByText(new RegExp(`Planted ${formatDay(newDate)}`))).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('corrects the crop and variety from the active crop list', async () => {
    const user = userEvent.setup();
    correct.mockResolvedValue({
      plantation: plantation({ crop: { id: 'c3', name: 'Chilli' }, variety: 'Jwala' }),
      moved: 0,
      generated: 18,
      superseded: 20,
      alertsClosed: 3,
    });
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    expect(cropList).toHaveBeenCalledWith({ status: 'active' });
    const crop = within(dialog).getByLabelText('Crop');
    await waitFor(() => expect(crop).toBeEnabled());
    expect(within(crop).getByRole('option', { name: 'Tomato (current)' })).toBeInTheDocument();
    await user.selectOptions(crop, 'c3');
    const variety = within(dialog).getByLabelText('Variety');
    expect(within(variety).queryByRole('option', { name: 'Old one' })).not.toBeInTheDocument();
    await user.selectOptions(variety, 'v3');
    await user.type(within(dialog).getByLabelText('Reason'), 'Farmer planted chilli, not tomato');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith('p1', {
        cropId: 'c3',
        varietyId: 'v3',
        reason: 'Farmer planted chilli, not tomato',
        expectedUpdatedAt: '2026-12-09T05:00:00.000Z',
      }),
    );
    expect(within(dialog).getByText('Activities replaced').nextElementSibling).toHaveTextContent('20');
    expect(within(dialog).getByText('Activities generated').nextElementSibling).toHaveTextContent('18');
  });

  it('sends a typed variety name alone', async () => {
    const user = userEvent.setup();
    correct.mockResolvedValue({ plantation: plantation({ variety: 'Local red' }), moved: 0, generated: 0, superseded: 0, alertsClosed: 0 });
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    await user.selectOptions(within(dialog).getByLabelText('Variety'), 'other');
    await user.type(within(dialog).getByLabelText('Reason'), 'Variety was entered wrong');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(within(dialog).getByText('Variety name: 2–60 characters')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Variety name'), 'Local red');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith('p1', {
        varietyText: 'Local red',
        reason: 'Variety was entered wrong',
        expectedUpdatedAt: '2026-12-09T05:00:00.000Z',
      }),
    );
  });

  it('shows a 409 with Reload on correction', async () => {
    const user = userEvent.setup();
    correct.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The plantation was changed meanwhile. Reload and try again.'));
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    fireEvent.change(within(dialog).getByLabelText('Plantation date'), { target: { value: '2026-10-25' } });
    await user.type(within(dialog).getByLabelText('Reason'), 'Wrong sowing date entered');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(await within(dialog).findByText(/changed meanwhile/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(farmsFn).toHaveBeenCalledTimes(2));
    expect(within(dialog).queryByText(/changed meanwhile/)).not.toBeInTheDocument();
    // What was typed is kept.
    expect(within(dialog).getByLabelText('Reason')).toHaveValue('Wrong sowing date entered');
  });

  it('todayIst is the date in India whatever the browser time zone', () => {
    expect(todayIst(Date.parse('2026-12-09T20:30:00.000Z'))).toBe('2026-12-10'); // 02:00 IST
    expect(todayIst(Date.parse('2026-12-10T18:29:00.000Z'))).toBe('2026-12-10'); // 23:59 IST
    expect(todayIst(Date.parse('2026-12-10T18:30:00.000Z'))).toBe('2026-12-11'); // 00:00 IST
  });

  describe('with the clock at 02:00 IST on 10 Dec (still 9 Dec in UTC)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-09T20:30:00.000Z') });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('limits the plantation date to 30 days after today in IST', async () => {
      const user = userEvent.setup();
      correct.mockResolvedValue({ plantation: plantation({}), moved: 0, generated: 0, superseded: 0, alertsClosed: 0 });
      renderAt('/profiles/farmers/f1?tab=farms');
      await screen.findByRole('region', { name: 'Farm: Home field' });
      await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
      const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
      const date = within(dialog).getByLabelText('Plantation date');
      expect(date).toHaveAttribute('max', '2027-01-09');
      fireEvent.change(date, { target: { value: '2027-01-09' } });
      await user.type(within(dialog).getByLabelText('Reason'), 'Farmer will sow next month');
      await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
      expect(within(dialog).queryByText('Plantation date: at most 30 days from today')).not.toBeInTheDocument();
      await waitFor(() => expect(correct).toHaveBeenCalledWith('p1', expect.objectContaining({ plantationDate: '2027-01-09' })));
    });
  });

  it('choosing the listed variety with the same name as the plantation variety links it (sends varietyId)', async () => {
    const user = userEvent.setup();
    correct.mockResolvedValue({ plantation: plantation({}), moved: 0, generated: 0, superseded: 0, alertsClosed: 0 });
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    await waitFor(() => expect(within(dialog).getByLabelText('Crop')).toBeEnabled());
    const variety = within(dialog).getByLabelText('Variety');
    // "Abhinav" may be typed text: the listed one is not marked as the current one.
    expect(within(variety).getByRole('option', { name: 'Abhinav' })).toBeInTheDocument();
    expect(within(variety).queryByRole('option', { name: /\(current\)/ })).not.toBeInTheDocument();
    await user.selectOptions(variety, 'v1');
    await user.type(within(dialog).getByLabelText('Reason'), 'Link to the listed variety');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(within(dialog).queryByText('Change the plantation date, the crop or the variety')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(correct).toHaveBeenCalledWith('p1', {
        varietyId: 'v1',
        reason: 'Link to the listed variety',
        expectedUpdatedAt: '2026-12-09T05:00:00.000Z',
      }),
    );
  });

  it('a failed reload after a 409 keeps the dialog and what was typed, shows the load error and retries', async () => {
    const user = userEvent.setup();
    correct.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The plantation was changed meanwhile. Reload and try again.'));
    renderAt('/profiles/farmers/f1?tab=farms');
    await screen.findByRole('region', { name: 'Farm: Home field' });
    await user.click(screen.getByRole('button', { name: 'Correct Tomato · Abhinav' }));
    const dialog = await screen.findByRole('dialog', { name: 'Correct plantation' });
    fireEvent.change(within(dialog).getByLabelText('Plantation date'), { target: { value: '2026-10-25' } });
    await user.type(within(dialog).getByLabelText('Reason'), 'Wrong sowing date entered');
    await user.click(within(dialog).getByRole('button', { name: 'Correct and recalculate' }));
    expect(await within(dialog).findByText(/changed meanwhile/)).toBeInTheDocument();

    farmsFn.mockRejectedValueOnce(new ApiError(503, 'UNAVAILABLE', 'Service unavailable'));
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(await within(dialog).findByText(/Could not reload the plantation: Service unavailable/)).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Correct plantation' })).toBe(dialog);
    expect(within(dialog).getByLabelText('Reason')).toHaveValue('Wrong sowing date entered');
    expect(within(dialog).getByLabelText('Plantation date')).toHaveValue('2026-10-25');
    // The farm list behind stays.
    expect(screen.getByRole('region', { name: 'Farm: Home field' })).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(farmsFn).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(within(dialog).queryByText(/Could not reload/)).not.toBeInTheDocument());
    expect(within(dialog).getByLabelText('Reason')).toHaveValue('Wrong sowing date entered');
  });

  it('lists the schedule by plantation with status badges and opens an activity with the farmer id', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=schedule');
    const tomato = await screen.findByRole('region', { name: 'Tomato · Abhinav on Home field' });
    expect(schedule).toHaveBeenCalledWith('f1', {});
    expect(screen.getByRole('tab', { name: 'Schedule', selected: true })).toBeInTheDocument();
    const missed = within(tomato).getByText('First irrigation').closest('tr')!;
    expect(within(missed).getByText('Missed before registration')).toBeInTheDocument();
    expect(within(missed).getByText(`until ${formatDay('2026-10-23')}`)).toBeInTheDocument();
    expect(within(missed).getByText(`Missed on ${formatDay('2026-12-09')}`)).toBeInTheDocument();
    const done = within(tomato).getByText('Fertiliser dose').closest('tr')!;
    expect(within(done).getByText('Completed')).toBeInTheDocument();
    expect(within(done).getByText('Completed late')).toBeInTheDocument();
    expect(within(done).getByLabelText('Photo required')).toBeInTheDocument();
    expect(within(done).getByTitle('2 follow-up remarks')).toBeInTheDocument();

    const onion = screen.getByRole('region', { name: 'Onion on Home field' });
    expect(within(onion).getByText('Harvested')).toBeInTheDocument();
    expect(within(onion).getByText('Upcoming')).toBeInTheDocument();

    // A click anywhere on the row opens the activity through the farmer record.
    await user.click(within(done).getByText(formatDay('2026-11-04')));
    expect(await screen.findByRole('dialog', { name: 'Activity detail' })).toHaveTextContent('Activity a2 of farmer f1');
    expect(modalProps).toHaveBeenLastCalledWith(expect.objectContaining({ activityId: 'a2', farmerId: 'f1' }));
    await user.click(screen.getByRole('button', { name: 'Close activity' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // The title is a button too (keyboard).
    await user.click(within(missed).getByRole('button', { name: 'First irrigation' }));
    expect(await screen.findByRole('dialog', { name: 'Activity detail' })).toHaveTextContent('Activity a1 of farmer f1');

    // A remark added in the dialog reloads the list.
    const props = modalProps.mock.calls.at(-1)![0] as ActivityDetailModalProps;
    props.onChanged?.();
    await waitFor(() => expect(schedule).toHaveBeenCalledTimes(2));
  });

  it('sends the status filter and the include-replaced toggle, and greys replaced activities', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=schedule');
    await screen.findByRole('region', { name: 'Tomato · Abhinav on Home field' });

    schedule.mockResolvedValue([item({})]);
    await user.selectOptions(screen.getByLabelText('Status'), 'MISSED');
    await waitFor(() => expect(schedule).toHaveBeenLastCalledWith('f1', { status: 'MISSED' }));

    schedule.mockResolvedValue([item({}), item({ id: 'old', title: 'Old crop spray', status: 'UPCOMING', superseded: true })]);
    await user.click(screen.getByRole('checkbox', { name: /Show replaced activities/ }));
    await waitFor(() => expect(schedule).toHaveBeenLastCalledWith('f1', { status: 'MISSED', includeSuperseded: true }));
    const old = (await screen.findByText('Old crop spray')).closest('tr')!;
    expect(old).toHaveClass('opacity-60');
    expect(within(old).getByText('Replaced')).toBeInTheDocument();
    expect(screen.getByText('First irrigation').closest('tr')).not.toHaveClass('opacity-60');

    schedule.mockResolvedValue([]);
    await user.selectOptions(screen.getByLabelText('Status'), '');
    await waitFor(() => expect(schedule).toHaveBeenLastCalledWith('f1', { includeSuperseded: true }));
    expect(await screen.findByText('No activities match the filter.')).toBeInTheDocument();
  });

  it('heads a corrected plantation with its current crop even when a replaced row of the old crop comes first', async () => {
    const current = farms[0]!.plantations[0]!;
    schedule.mockResolvedValue([
      item({
        id: 'old',
        title: 'Soybean spray',
        dueDate: '2026-10-01',
        status: 'UPCOMING',
        superseded: true,
        plantation: { ...ref(current), crop: { id: 'c-old', name: 'Soybean' }, variety: null },
      }),
      item({}),
    ]);
    renderAt('/profiles/farmers/f1?tab=schedule');
    const group = await screen.findByRole('region', { name: 'Tomato · Abhinav on Home field' });
    expect(within(group).getByText('Soybean spray')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Soybean/ })).not.toBeInTheDocument();
  });

  it('shows the empty schedule state', async () => {
    schedule.mockResolvedValue([]);
    renderAt('/profiles/farmers/f1?tab=schedule');
    expect(await screen.findByText(/No schedule yet. Activities appear when the farmer registers a plantation./)).toBeInTheDocument();
  });
});
