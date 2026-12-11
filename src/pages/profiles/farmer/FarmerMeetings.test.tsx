import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerDetail } from '@/api/farmerManagement.api';
import type { FarmerMeeting, MeetingDetail } from '@/api/meetings.api';
import type { MeetingFormModalProps } from '@/pages/meetings/MeetingFormModal';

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

const group: FarmerMeeting = {
  id: 'm1',
  app: 'FARMER',
  type: 'GROUP',
  title: 'Sugarcane pest control',
  agenda: null,
  startAt: '2026-12-12T05:30:00.000Z',
  endAt: '2026-12-12T06:10:00.000Z',
  date: '2026-12-12',
  startTime: '11:00',
  durationMinutes: 40,
  hostName: 'Dr. Patil',
  status: 'SCHEDULED',
  isToday: false,
  audienceLabel: 'Pune',
  targetCount: 42,
  participant: null,
  joinCount: 0,
  joinedCount: 0,
  zoomMeetingId: '84512345678',
  zoomMode: 'SIMULATED',
  createdBy: { id: 'u9', name: 'Asha Admin' },
  createdAt: '2026-12-10T04:00:00.000Z',
  cancelledAt: null,
  farmerJoins: { attempts: 0, firstJoinedAt: null, lastJoinedAt: null },
};
const oneToOne: FarmerMeeting = {
  ...group,
  id: 'm0',
  type: 'ONE_TO_ONE',
  title: 'Soil report review',
  status: 'COMPLETED',
  zoomMode: 'ZOOM',
  startAt: '2026-12-01T05:30:00.000Z',
  endAt: '2026-12-01T06:00:00.000Z',
  durationMinutes: 30,
  farmerJoins: { attempts: 2, firstJoinedAt: '2026-12-01T05:25:00.000Z', lastJoinedAt: '2026-12-01T05:31:00.000Z' },
};
const detail: MeetingDetail = {
  ...group,
  passcode: 'Ab12Cd',
  joinUrl: 'https://simulated-zoom.invalid/j/9',
  audience: { mode: 'ALL' },
  audienceRefs: { locations: [], tiers: [], crops: [], profiles: [] },
  reminders: [],
  cancelReason: null,
  cancelledBy: null,
  updatedBy: null,
  updatedAt: '2026-12-10T04:00:00.000Z',
  canChange: true,
};
const page = <T,>(data: T[]) => ({ success: true, data, meta: { page: 1, limit: 25, total: data.length, totalPages: 1 } });

const get = vi.fn();
const assignments = vi.fn();
const farmerMeetings = vi.fn();
const meetingGet = vi.fn();
const participation = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
vi.mock('@/api/meetings.api', async (orig) => ({
  ...(await orig<typeof import('@/api/meetings.api')>()),
  farmerMeetingsApi: { list: (...a: unknown[]) => farmerMeetings(...a) },
  meetingsApi: {
    get: (...a: unknown[]) => meetingGet(...a),
    participation: (...a: unknown[]) => participation(...a),
  },
}));
// The form belongs to the other engineer: a stand-in that reports its props and can "save".
const formProps = vi.fn();
vi.mock('@/pages/meetings/MeetingFormModal', () => ({
  MeetingFormModal: (p: MeetingFormModalProps) => {
    formProps(p);
    if (!p.open) return null;
    return (
      <div role="dialog" aria-label="Schedule meeting form">
        <button type="button" onClick={() => p.onSaved(detail)}>
          Fake save
        </button>
      </div>
    );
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
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { FarmerDetailPage } = await import('./FarmerDetailPage');

const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/profiles/farmers/:id', element: <FarmerDetailPage /> }], { initialEntries: [url] })}
    />,
  );

describe('Farmer record: Meetings tab (step 16)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    farmerMeetings.mockReset().mockResolvedValue(page([group, oneToOne]));
    meetingGet.mockReset().mockResolvedValue(detail);
    participation.mockReset().mockResolvedValue(page([]));
    formProps.mockReset();
  });

  it('shows the Meetings tab with farmers:view and meetings:list and no later-steps note', async () => {
    perms = ['farmers:view', 'meetings:list'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.getByRole('tab', { name: 'Meetings' })).toBeInTheDocument();
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
    expect(farmerMeetings).not.toHaveBeenCalled();
    // No meetings:create: no Schedule one-to-one.
    expect(screen.queryByRole('button', { name: /Schedule one-to-one/ })).not.toBeInTheDocument();
  });

  it('hides Schedule one-to-one with meetings:create but without meetings:list', async () => {
    perms = ['farmers:view', 'meetings:create'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('button', { name: /Schedule one-to-one/ })).not.toBeInTheDocument();
  });

  it('hides the tab without meetings:list, without farmers:view, and for a deleted farmer', async () => {
    perms = ['farmers:view'];
    const first = renderAt('/profiles/farmers/f1?tab=meetings');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Meetings' })).not.toBeInTheDocument();
    first.unmount();

    perms = ['meetings:list', 'meetings:view'];
    const second = renderAt('/profiles/farmers/f1?tab=meetings');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Meetings' })).not.toBeInTheDocument();
    second.unmount();

    perms = 'all';
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=meetings');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Meetings' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Schedule one-to-one/ })).not.toBeInTheDocument();
    expect(farmerMeetings).not.toHaveBeenCalled();
  });

  it('lists the farmer’s meetings with the farmer’s joins, filters by type and opens a meeting', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=meetings');
    expect(await screen.findByText('Sugarcane pest control')).toBeInTheDocument();
    expect(farmerMeetings).toHaveBeenCalledWith('f1', { page: 1, limit: 25 });
    expect(screen.getByRole('tab', { name: 'Meetings', selected: true })).toBeInTheDocument();
    const groupRow = screen.getByText('Sugarcane pest control').closest('tr')!;
    expect(within(groupRow).getByText('Group')).toBeInTheDocument();
    expect(within(groupRow).getByText('Simulated')).toBeInTheDocument();
    expect(within(groupRow).getByText('Scheduled')).toBeInTheDocument();
    expect(within(groupRow).getByText('Not joined')).toBeInTheDocument();
    const pastRow = screen.getByText('Soil report review').closest('tr')!;
    expect(within(pastRow).getByText('One-to-One')).toBeInTheDocument();
    expect(within(pastRow).getByText('Completed')).toBeInTheDocument();
    expect(within(pastRow).getByText('2 taps')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Meeting type'), 'ONE_TO_ONE');
    await waitFor(() => expect(farmerMeetings).toHaveBeenLastCalledWith('f1', { type: 'ONE_TO_ONE', page: 1, limit: 25 }));

    const open = screen.getByRole('button', { name: 'Open meeting Sugarcane pest control' });
    open.focus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Sugarcane pest control' })).toBeInTheDocument();
    expect(meetingGet).toHaveBeenCalledWith('m1');
  });

  it('without meetings:view there is no Open button and rows do not open', async () => {
    const user = userEvent.setup();
    perms = ['farmers:view', 'meetings:list'];
    renderAt('/profiles/farmers/f1?tab=meetings');
    await user.click(await screen.findByText('Sugarcane pest control'));
    expect(screen.queryByRole('button', { name: /Open meeting/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(meetingGet).not.toHaveBeenCalled();
  });

  it('Schedule one-to-one opens the form with the farmer preset, then switches to the Meetings tab and reloads it', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    await user.click(screen.getByRole('button', { name: /Schedule one-to-one/ }));
    const form = await screen.findByRole('dialog', { name: 'Schedule meeting form' });
    expect(formProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        open: true,
        app: 'FARMER',
        presetParticipant: {
          id: 'f1',
          code: 'FRM-000001',
          name: 'Ganesh Pawar',
          mobile: '9876500002',
          place: 'Wagholi, Haveli, Pune, Maharashtra',
          tier: null,
        },
      }),
    );
    await user.click(within(form).getByRole('button', { name: 'Fake save' }));
    expect(await screen.findByRole('tab', { name: 'Meetings', selected: true })).toBeInTheDocument();
    expect(await screen.findByText('Sugarcane pest control')).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Schedule meeting form' })).not.toBeInTheDocument();
  });

  it('Schedule one-to-one is disabled for an inactive farmer or one without an app login', async () => {
    get.mockResolvedValue({ ...farmer, loginEnabled: false });
    const first = renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    const btn = screen.getByRole('button', { name: /Schedule one-to-one/ });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('title', 'Only active farmers with an app login can be invited.');
    first.unmount();

    get.mockResolvedValue({ ...farmer, status: 'SUSPENDED' });
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.getByRole('button', { name: /Schedule one-to-one/ })).toBeDisabled();
  });

  it('shows the empty state and a load error with Retry', async () => {
    const user = userEvent.setup();
    farmerMeetings.mockResolvedValueOnce(page([]));
    const { unmount } = renderAt('/profiles/farmers/f1?tab=meetings');
    expect(await screen.findByText('No meetings')).toBeInTheDocument();
    unmount();

    farmerMeetings.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'You do not have access to this farmer'));
    renderAt('/profiles/farmers/f1?tab=meetings');
    expect(await screen.findByText('You do not have access to this farmer')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Retry/ }));
    expect(await screen.findByText('Sugarcane pest control')).toBeInTheDocument();
  });
});
