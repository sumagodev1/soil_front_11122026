import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/errors';
import type { MeetingDetail, ParticipationRow } from '@/api/meetings.api';
import type { MeetingFormModalProps } from './MeetingFormModal';

const meeting: MeetingDetail = {
  id: '0a1b2c3d-1111-4222-8333-444455556666',
  app: 'FARMER',
  type: 'GROUP',
  title: 'Sugarcane pest control',
  agenda: 'Early shoot borer\nQ&A',
  startAt: '2026-12-12T05:30:00.000Z',
  endAt: '2026-12-12T06:10:00.000Z',
  date: '2026-12-12',
  startTime: '11:00',
  durationMinutes: 40,
  hostName: 'Dr. Patil',
  status: 'SCHEDULED',
  isToday: false,
  audienceLabel: 'Pune · Sugarcane',
  targetCount: 42,
  participant: null,
  joinCount: 5,
  joinedCount: 3,
  zoomMeetingId: '84512345678',
  zoomMode: 'ZOOM',
  createdBy: { id: 'u1', name: 'Asha Admin' },
  createdAt: '2026-12-10T04:00:00.000Z',
  cancelledAt: null,
  passcode: 'Ab12Cd',
  joinUrl: 'https://zoom.us/j/84512345678?pwd=xyz',
  audience: { mode: 'FILTERED', locationIds: ['l1'], tierIds: [], cropIds: ['c1'] },
  audienceRefs: {
    locations: [{ id: 'l1', name: 'Pune', code: null, level: 'DISTRICT' }],
    tiers: [],
    crops: [{ id: 'c1', name: 'Sugarcane' }],
    profiles: [],
  },
  reminders: [
    { kind: 'DAY_OF', sendAt: '2026-12-12T02:30:00.000Z', status: 'PENDING', sentAt: null },
    { kind: 'BEFORE_START', sendAt: '2026-12-12T04:30:00.000Z', status: 'SKIPPED', sentAt: null },
  ],
  cancelReason: null,
  cancelledBy: null,
  updatedBy: { id: 'u2', name: 'Ravi Editor' },
  updatedAt: '2026-12-10T05:00:00.000Z',
  canChange: true,
};

const participant = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', place: 'Wagholi, Haveli', tier: null };
const oneToOne: MeetingDetail = {
  ...meeting,
  id: 'ffeeddcc-1111-4222-8333-444455556666',
  type: 'ONE_TO_ONE',
  title: 'Soil report review',
  audienceLabel: 'Ganesh Pawar (FRM-000001)',
  targetCount: 1,
  participant,
  audience: { mode: 'SELECTED', profileIds: ['f1'] },
  audienceRefs: { locations: [], tiers: [], crops: [], profiles: [participant] },
};
const distributorMeeting: MeetingDetail = {
  ...meeting,
  id: 'dddddddd-1111-4222-8333-444455556666',
  app: 'DISTRIBUTOR',
  title: 'Distributor launch briefing',
  audienceLabel: 'All distributors',
  audience: { mode: 'ALL' },
  audienceRefs: { locations: [], tiers: [], crops: [], profiles: [] },
};

const rows: ParticipationRow[] = [
  {
    profile: participant,
    status: 'JOINED',
    firstJoinedAt: '2026-12-12T05:25:00.000Z',
    lastJoinedAt: '2026-12-12T05:31:00.000Z',
    attempts: 2,
  },
  {
    profile: { ...participant, id: 'f2', code: 'FRM-000002', name: 'Sunita Jadhav', mobile: '9876500003' },
    status: 'NOT_JOINED',
    firstJoinedAt: null,
    lastJoinedAt: null,
    attempts: 0,
  },
];
const page = (data: ParticipationRow[]) => ({ success: true, data, meta: { page: 1, limit: 25, total: data.length, totalPages: 1 } });

const get = vi.fn();
const cancel = vi.fn();
const link = vi.fn();
const participation = vi.fn();
const exportCsv = vi.fn();
vi.mock('@/api/meetings.api', async (orig) => ({
  ...(await orig<typeof import('@/api/meetings.api')>()),
  meetingsApi: {
    get: (...a: unknown[]) => get(...a),
    cancel: (...a: unknown[]) => cancel(...a),
    link: (...a: unknown[]) => link(...a),
    participation: (...a: unknown[]) => participation(...a),
    exportParticipationCsv: (...a: unknown[]) => exportCsv(...a),
  },
}));
// The form belongs to the other engineer: a stand-in that reports its props and can "save".
const formProps = vi.fn();
vi.mock('./MeetingFormModal', () => ({
  MeetingFormModal: (p: MeetingFormModalProps) => {
    formProps(p);
    if (!p.open) return null;
    return (
      <div role="dialog" aria-label="Edit meeting form">
        <button type="button" onClick={() => p.onSaved({ ...p.meeting!, title: 'Renamed meeting', updatedAt: '2026-12-10T06:00:00.000Z' })}>
          Fake save
        </button>
        <button type="button" onClick={p.onClose}>
          Fake close
        </button>
      </div>
    );
  },
}));
const downloadCsv = vi.fn();
vi.mock('@/pages/schedules/scheduleParts', async (orig) => ({
  ...(await orig<typeof import('@/pages/schedules/scheduleParts')>()),
  downloadCsv: (...a: unknown[]) => downloadCsv(...a),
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

const { MeetingDetailModal } = await import('./MeetingDetailModal');

describe('<MeetingDetailModal>', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockImplementation(async (id: string) => [meeting, oneToOne, distributorMeeting].find((m) => m.id === id));
    cancel.mockReset();
    link.mockReset();
    participation.mockReset().mockResolvedValue(page(rows));
    exportCsv.mockReset().mockResolvedValue('Code,Name\n');
    downloadCsv.mockReset();
    formProps.mockReset();
    toastSuccess.mockReset();
    toastError.mockReset();
  });

  it('shows the summary, audience, Zoom details, reminders and participation', async () => {
    render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Sugarcane pest control' });
    expect(get).toHaveBeenCalledWith(meeting.id);
    expect(within(dialog).getByText('Scheduled')).toBeInTheDocument();
    expect(within(dialog).getByText('Group')).toBeInTheDocument();
    expect(within(dialog).getByText('12 Dec 2026')).toBeInTheDocument();
    expect(within(dialog).getByText(/11:00 am – 11:40 am IST/i)).toBeInTheDocument();
    expect(within(dialog).getByText('40 min')).toBeInTheDocument();
    expect(within(dialog).getByText('Dr. Patil')).toBeInTheDocument();
    expect(within(dialog).getByText('Pune · Sugarcane')).toBeInTheDocument();
    expect(within(dialog).getByText('Pune')).toBeInTheDocument();
    expect(within(dialog).getByText('42 farmers')).toBeInTheDocument();
    expect(within(dialog).getByText('Ravi Editor')).toBeInTheDocument();
    // Zoom block.
    expect(within(dialog).getByText('845 1234 5678')).toBeInTheDocument();
    expect(within(dialog).getByText('Ab12Cd')).toBeInTheDocument();
    expect(within(dialog).getByText('https://zoom.us/j/84512345678?pwd=xyz')).toBeInTheDocument();
    // Reminders.
    const reminders = within(dialog).getByRole('list', { name: 'Reminders' });
    expect(within(reminders).getByText('Day-of reminder')).toBeInTheDocument();
    expect(within(reminders).getByText('Pending')).toBeInTheDocument();
    expect(within(reminders).getByText('Skipped')).toBeInTheDocument();
    // Participation.
    expect(await within(dialog).findByText('Sunita Jadhav')).toBeInTheDocument();
    expect(participation).toHaveBeenCalledWith(meeting.id, { page: 1, limit: 25 });
    expect(within(dialog).getByText(/does not confirm attendance/)).toBeInTheDocument();
    const joinedRow = within(dialog).getByText('Ganesh Pawar', { selector: 'span' }).closest('tr')!;
    expect(within(joinedRow).getByText('Joined')).toBeInTheDocument();
    expect(within(joinedRow).getByText('2')).toBeInTheDocument();
    // A group meeting has no Copy Meeting Link.
    expect(within(dialog).queryByRole('button', { name: /Copy Meeting Link/ })).not.toBeInTheDocument();
  });

  it('resets when the meeting id changes (never shows the previous meeting)', async () => {
    let resolveSecond: (m: MeetingDetail) => void = () => undefined;
    const { rerender } = render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} />);
    await screen.findByRole('dialog', { name: 'Sugarcane pest control' });
    get.mockImplementationOnce(() => new Promise<MeetingDetail>((r) => (resolveSecond = r)));
    rerender(<MeetingDetailModal meetingId={oneToOne.id} onClose={vi.fn()} />);
    expect(screen.queryByText('Sugarcane pest control')).not.toBeInTheDocument();
    expect(screen.getByText('Loading meeting…')).toBeInTheDocument();
    resolveSecond(oneToOne);
    expect(await screen.findByRole('dialog', { name: 'Soil report review' })).toBeInTheDocument();
    rerender(<MeetingDetailModal meetingId={null} onClose={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('cancels a farmer meeting without a reason and sends expectedUpdatedAt', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    cancel.mockResolvedValue({
      ...meeting,
      status: 'CANCELLED',
      canChange: false,
      cancelReason: null,
      cancelledBy: { id: 'u1', name: 'Asha Admin' },
      cancelledAt: '2026-12-10T06:00:00.000Z',
    });
    render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} onChanged={onChanged} />);
    const dialog = await screen.findByRole('dialog', { name: 'Sugarcane pest control' });
    await user.click(within(dialog).getByRole('button', { name: /Cancel meeting/ }));
    expect(within(dialog).getByLabelText('Reason for cancelling (optional)')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith(meeting.id, { expectedUpdatedAt: meeting.updatedAt }));
    expect(toastSuccess).toHaveBeenCalledWith('Meeting cancelled.');
    expect(onChanged).toHaveBeenCalled();
    expect(await within(dialog).findByText('The Zoom meeting was deleted when this meeting was cancelled.')).toBeInTheDocument();
    expect(within(dialog).getByText('Cancelled', { selector: 'span' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Cancel meeting/ })).not.toBeInTheDocument();
  });

  it('requires a 3–500 character reason for a distributor meeting and shows 409 / 503 errors', async () => {
    const user = userEvent.setup();
    render(<MeetingDetailModal meetingId={distributorMeeting.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Distributor launch briefing' });
    expect(within(dialog).getByText('All distributors')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: /Cancel meeting/ }));
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    expect(within(dialog).getByText('Enter the reason for cancelling (3–500 characters).')).toBeInTheDocument();
    expect(cancel).not.toHaveBeenCalled();

    cancel.mockRejectedValueOnce(new ApiError(503, 'THIRD_PARTY_ERROR', 'Meeting could not be cancelled in Zoom. Please try again.'));
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 't needed');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    expect(await within(dialog).findByText('Meeting could not be cancelled in Zoom. Please try again.')).toBeInTheDocument();
    expect(cancel).toHaveBeenCalledWith(distributorMeeting.id, { reason: 'not needed', expectedUpdatedAt: distributorMeeting.updatedAt });

    cancel.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This meeting was changed by someone else. Reload it and try again.'));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    expect(await within(dialog).findByText('This meeting was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });

  it('maps a server reason error to the reason field', async () => {
    const user = userEvent.setup();
    cancel.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Invalid', [
        { field: 'body.reason', message: 'Enter the reason for cancelling (3–500 characters).' },
      ]),
    );
    render(<MeetingDetailModal meetingId={distributorMeeting.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Distributor launch briefing' });
    await user.click(within(dialog).getByRole('button', { name: /Cancel meeting/ }));
    await user.type(within(dialog).getByLabelText('Reason for cancelling'), 'Speaker unavailable');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm cancel' }));
    expect(await within(dialog).findByText('Enter the reason for cancelling (3–500 characters).')).toBeInTheDocument();
  });

  it('copies the one-to-one meeting link, and shows the text when the clipboard refuses', async () => {
    const user = userEvent.setup();
    const shareText = 'SCT Vedic meeting: Soil report review\n12 Dec 2026, 11:00 am IST (40 min)\nJoin: https://zoom.us/j/1';
    link.mockResolvedValue({ joinUrl: 'https://zoom.us/j/1', zoomMeetingId: '84512345678', passcode: 'Ab12Cd', shareText });
    const write = vi.spyOn(navigator.clipboard, 'writeText');
    render(<MeetingDetailModal meetingId={oneToOne.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Soil report review' });
    expect(within(dialog).getByText('One-to-One')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: 'Selected people' })).toHaveTextContent('Ganesh Pawar');
    await user.click(within(dialog).getByRole('button', { name: /Copy Meeting Link/ }));
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Meeting link copied.'));
    expect(link).toHaveBeenCalledWith(oneToOne.id);
    expect(write).toHaveBeenCalledWith(shareText);

    write.mockRejectedValueOnce(new Error('denied'));
    await user.click(within(dialog).getByRole('button', { name: /Copy Meeting Link/ }));
    expect(await within(dialog).findByLabelText('Meeting link (copy this text)')).toHaveValue(shareText);

    link.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This meeting has ended.'));
    await user.click(within(dialog).getByRole('button', { name: /Copy Meeting Link/ }));
    expect(await within(dialog).findByText('This meeting has ended.')).toBeInTheDocument();
    write.mockRestore();
  });

  it('hides Copy Meeting Link for a completed one-to-one meeting and Edit / Cancel without meetings:edit', async () => {
    perms = ['meetings:view'];
    get.mockResolvedValueOnce({ ...oneToOne, status: 'COMPLETED', canChange: false });
    render(<MeetingDetailModal meetingId={oneToOne.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Soil report review' });
    expect(within(dialog).queryByRole('button', { name: /Copy Meeting Link/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Cancel meeting/ })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument();
  });

  it('opens the edit form with the meeting and shows the saved version', async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} onChanged={onChanged} />);
    const dialog = await screen.findByRole('dialog', { name: 'Sugarcane pest control' });
    await user.click(within(dialog).getByRole('button', { name: /Edit/ }));
    const form = await screen.findByRole('dialog', { name: 'Edit meeting form' });
    expect(formProps).toHaveBeenLastCalledWith(
      expect.objectContaining({ open: true, app: 'FARMER', meeting: expect.objectContaining({ id: meeting.id }) }),
    );
    // The details dialog steps aside while the form is open.
    expect(screen.queryByRole('dialog', { name: 'Sugarcane pest control' })).not.toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Fake save' }));
    expect(await screen.findByRole('dialog', { name: 'Renamed meeting' })).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('filters participation and exports the CSV', async () => {
    const user = userEvent.setup();
    render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} />);
    const dialog = await screen.findByRole('dialog', { name: 'Sugarcane pest control' });
    await within(dialog).findByText('Sunita Jadhav');
    await user.selectOptions(within(dialog).getByLabelText('Participation status'), 'JOINED');
    await waitFor(() => expect(participation).toHaveBeenLastCalledWith(meeting.id, { status: 'JOINED', page: 1, limit: 25 }));
    await user.type(within(dialog).getByRole('searchbox', { name: 'Search name, mobile or code' }), 'Ganesh{Enter}');
    await waitFor(() =>
      expect(participation).toHaveBeenLastCalledWith(meeting.id, { status: 'JOINED', search: 'Ganesh', page: 1, limit: 25 }),
    );
    await user.click(within(dialog).getByRole('button', { name: /Export CSV/ }));
    await waitFor(() => expect(exportCsv).toHaveBeenCalledWith(meeting.id, { status: 'JOINED', search: 'Ganesh' }));
    expect(downloadCsv).toHaveBeenCalledWith('Code,Name\n', 'meeting-participation-20261212-0a1b2c3d.csv');
  });

  it('shows a load error with Retry', async () => {
    const user = userEvent.setup();
    get.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Meeting not found'));
    render(<MeetingDetailModal meetingId={meeting.id} onClose={vi.fn()} />);
    expect(await screen.findByText('Meeting not found')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('dialog', { name: 'Sugarcane pest control' })).toBeInTheDocument();
  });
});
