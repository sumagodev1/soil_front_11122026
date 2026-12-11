import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/api/errors';
import type { MeetingCandidate, MeetingDetail, MeetingsConfig } from '@/api/meetings.api';

const config: MeetingsConfig = {
  zoom: { mode: 'ZOOM', configured: true, missing: [] },
  maxDurationMinutes: 40,
  maxParticipants: 100,
  allowOverlap: false,
  farmer: {
    durations: [15, 30, 40],
    agendaMax: 500,
    hostMax: 60,
    joinWindowMinutes: 15,
    dayOfReminderTime: '08:00',
    beforeStartReminderMinutes: 60,
  },
  distributor: {
    minDurationMinutes: 5,
    agendaMax: 1000,
    hostMin: 2,
    hostMax: 100,
    joinWindowMinutes: 10,
    dayOfReminderTime: '08:00',
    beforeStartReminderMinutes: 15,
  },
};
const ramesh: MeetingCandidate = {
  id: 'f1',
  code: 'FRM-000123',
  name: 'Ramesh Shinde',
  mobile: '9876500001',
  place: 'Wagholi, Haveli, Pune',
  tier: null,
};
const sunita: MeetingCandidate = { ...ramesh, id: 'f2', code: 'FRM-000124', name: 'Sunita Pawar', mobile: '9876500002' };

const detail: MeetingDetail = {
  id: 'm1',
  app: 'FARMER',
  type: 'GROUP',
  title: 'Sugarcane nutrition',
  agenda: 'Rabi plan',
  startAt: '2026-12-12T05:30:00.000Z',
  endAt: '2026-12-12T06:10:00.000Z',
  date: '2026-12-12',
  startTime: '11:00',
  durationMinutes: 40,
  hostName: 'Dr. Patil',
  status: 'SCHEDULED',
  isToday: false,
  audienceLabel: 'Pune · Sugarcane',
  targetCount: 120,
  participant: null,
  joinCount: 0,
  joinedCount: 0,
  zoomMeetingId: '84512345678',
  zoomMode: 'TEST',
  createdBy: { id: 'u1', name: 'Super Admin' },
  createdAt: '2026-12-10T04:00:00.000Z',
  cancelledAt: null,
  passcode: 'abc123',
  joinUrl: 'https://simulated-zoom.invalid/j/84512345678?pwd=abc123',
  audience: { mode: 'FILTERED', locationIds: ['l1'], tierIds: [], cropIds: ['c1'] },
  audienceRefs: {
    locations: [{ id: 'l1', name: 'Pune', code: 'PUN', level: 'DISTRICT' }],
    tiers: [],
    crops: [{ id: 'c1', name: 'Sugarcane' }],
    profiles: [],
  },
  reminders: [],
  cancelReason: null,
  cancelledBy: null,
  updatedBy: null,
  updatedAt: '2026-12-10T04:00:00.000Z',
  canChange: true,
};

const cfg = vi.fn();
const audienceOptions = vi.fn();
const candidates = vi.fn();
const previewAudience = vi.fn();
const create = vi.fn();
const update = vi.fn();
const get = vi.fn();
vi.mock('@/api/meetings.api', async (orig) => ({
  ...(await orig<typeof import('@/api/meetings.api')>()),
  meetingsApi: {
    config: () => cfg(),
    audienceOptions: (...a: unknown[]) => audienceOptions(...a),
    candidates: (...a: unknown[]) => candidates(...a),
    previewAudience: (...a: unknown[]) => previewAudience(...a),
    create: (...a: unknown[]) => create(...a),
    update: (...a: unknown[]) => update(...a),
    get: (...a: unknown[]) => get(...a),
  },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
}));
const toastSuccess = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn(), info: vi.fn() },
}));

const { MeetingFormModal } = await import('./MeetingFormModal');

const onClose = vi.fn();
const onSaved = vi.fn();
function renderForm(props: Partial<Parameters<typeof MeetingFormModal>[0]> = {}) {
  return render(<MeetingFormModal open app="FARMER" onClose={onClose} onSaved={onSaved} {...props} />);
}
const preview = (matched: number, reachable: number, overCapacity = false) => ({
  matched,
  reachable,
  withoutLogin: matched - reachable,
  maxParticipants: 100,
  overCapacity,
});

/** Title, date, time (12 Dec 2026, 11:00 IST); duration keeps its default. */
function fillBasics(title = 'Sugarcane nutrition') {
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: title } });
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-12' } });
  fireEvent.change(screen.getByLabelText('Start time (IST)'), { target: { value: '11:00' } });
}
const submit = () => userEvent.click(screen.getByRole('button', { name: /schedule meeting|save changes/i }));

beforeEach(() => {
  // 10 Dec 2026, 10:00 IST.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-10T04:30:00.000Z') });
  cfg.mockResolvedValue(config);
  audienceOptions.mockImplementation(async (app: string) =>
    app === 'FARMER'
      ? {
          crops: [
            { id: 'c1', name: 'Sugarcane' },
            { id: 'c2', name: 'Grapes' },
          ],
          tiers: [],
        }
      : {
          crops: [],
          tiers: [
            { id: 't1', name: 'Sr. FSC' },
            { id: 't2', name: 'FSC' },
          ],
        },
  );
  candidates.mockResolvedValue({ data: [ramesh, sunita], meta: { page: 1, limit: 20, total: 2, totalPages: 1 } });
  previewAudience.mockResolvedValue(preview(120, 96));
  create.mockResolvedValue({ ...detail, id: 'new' });
  update.mockResolvedValue(detail);
  get.mockResolvedValue({ ...detail, title: 'Fresh title', updatedAt: '2026-12-10T04:20:00.000Z' });
  onClose.mockReset();
  onSaved.mockReset();
  toastSuccess.mockReset();
});
afterEach(() => vi.useRealTimers());

describe('MeetingFormModal – schedule', () => {
  it('schedules a group meeting for all farmers and shows the live audience size', async () => {
    renderForm();
    expect(screen.getByRole('dialog', { name: 'Schedule a farmer meeting' })).toBeInTheDocument();
    await waitFor(() => expect(previewAudience).toHaveBeenCalledWith('FARMER', { mode: 'ALL' }));
    expect(await screen.findByText('120 farmers')).toBeInTheDocument();
    expect(screen.getByText(/96 with app login/)).toBeInTheDocument();

    fillBasics();
    await userEvent.selectOptions(screen.getByLabelText('Duration'), '40');
    fireEvent.change(screen.getByLabelText('Agenda (optional)'), { target: { value: '  ' } });
    await submit();

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create).toHaveBeenCalledWith({
      app: 'FARMER',
      type: 'GROUP',
      title: 'Sugarcane nutrition',
      agenda: null,
      date: '2026-12-12',
      startTime: '11:00',
      durationMinutes: 40,
      hostName: null,
      audience: { mode: 'ALL' },
    });
    expect(toastSuccess).toHaveBeenCalledWith('Meeting scheduled.');
    expect(onClose).toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ id: 'new' }));
  });

  it('checks the fields like the server before sending', async () => {
    renderForm();
    await submit();
    expect(await screen.findByText('Enter a title (5–100 characters).')).toBeInTheDocument();
    expect(screen.getByText('Choose the date.')).toBeInTheDocument();
    expect(screen.getByText('Choose the start time.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Soil test camp' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-09' } });
    fireEvent.change(screen.getByLabelText('Start time (IST)'), { target: { value: '11:00' } });
    await submit();
    expect(await screen.findByText('Choose today or a later date.')).toBeInTheDocument();

    // Today, but earlier than now (10:00 IST).
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-10' } });
    fireEvent.change(screen.getByLabelText('Start time (IST)'), { target: { value: '09:30' } });
    await submit();
    expect(await screen.findByText('Start time must be later than now.')).toBeInTheDocument();

    // Filtered with no filter chosen.
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    await submit();
    expect(await screen.findByText('Choose at least one filter.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('applies the distributor rules: host required, duration 5 to the plan maximum, roles filter', async () => {
    renderForm({ app: 'DISTRIBUTOR' });
    expect(screen.getByRole('dialog', { name: 'Schedule a distributor meeting' })).toBeInTheDocument();
    fillBasics('Quarterly sales review');
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '45' } });
    await submit();
    expect(await screen.findByText('Duration must be 5 to 40 minutes.')).toBeInTheDocument();
    expect(screen.getByText('Enter the host / speaker name (2–100 characters).')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Duration (minutes)'), { target: { value: '25' } });
    fireEvent.change(screen.getByLabelText('Host / speaker'), { target: { value: 'Sales head' } });
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    await userEvent.click(await screen.findByLabelText('Sr. FSC'));
    await waitFor(() =>
      expect(previewAudience).toHaveBeenLastCalledWith('DISTRIBUTOR', { mode: 'FILTERED', locationIds: [], tierIds: ['t1'], cropIds: [] }),
    );
    expect(audienceOptions).toHaveBeenCalledWith('DISTRIBUTOR');
    await submit();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({
      app: 'DISTRIBUTOR',
      durationMinutes: 25,
      hostName: 'Sales head',
      audience: { mode: 'FILTERED', locationIds: [], tierIds: ['t1'], cropIds: [] },
    });
  });

  it('filters farmers by crop and picks selected farmers', async () => {
    renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Filtered' }));
    await userEvent.click(await screen.findByLabelText('Grapes'));
    await waitFor(() =>
      expect(previewAudience).toHaveBeenLastCalledWith('FARMER', { mode: 'FILTERED', locationIds: [], tierIds: [], cropIds: ['c2'] }),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Selected farmers' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Choose Sunita Pawar (FRM-000124)' }));
    await waitFor(() => expect(previewAudience).toHaveBeenLastCalledWith('FARMER', { mode: 'SELECTED', profileIds: ['f2'] }));
    expect(screen.getByRole('button', { name: 'Remove Sunita Pawar' })).toBeInTheDocument();
  });

  it('warns about an over-capacity audience and resends with confirmOverCapacity after confirming', async () => {
    previewAudience.mockResolvedValue(preview(150, 140, true));
    create.mockRejectedValueOnce(
      new ApiError(409, 'OVER_CAPACITY', 'This audience has 150 farmers – more than the Zoom limit.', [
        { field: 'audienceCount', message: '150' },
        { field: 'maxParticipants', message: '100' },
      ]),
    );
    renderForm();
    expect(await screen.findByText(/More than the Zoom limit of 100 participants/)).toBeInTheDocument();
    fillBasics();
    await submit();

    const confirm = await screen.findByRole('dialog', { name: 'Audience over the Zoom limit' });
    expect(within(confirm).getByText('150 farmers')).toBeInTheDocument();
    expect(within(confirm).getByText('100')).toBeInTheDocument();
    await userEvent.click(within(confirm).getByRole('button', { name: 'Schedule anyway' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    expect(create.mock.calls[1]![0]).toMatchObject({ confirmOverCapacity: true });
    expect(create.mock.calls[0]![0]).not.toHaveProperty('confirmOverCapacity');
    expect(toastSuccess).toHaveBeenCalledWith('Meeting scheduled.');
  });

  it('shows an overlap under the time field and a Zoom failure with Retry, keeping the values', async () => {
    create
      .mockRejectedValueOnce(new ApiError(409, 'MEETING_OVERLAP', 'Another meeting is already scheduled at this time.'))
      .mockRejectedValueOnce(new ApiError(503, 'THIRD_PARTY_ERROR', 'Meeting could not be created in Zoom. Please try again.'));
    renderForm();
    fillBasics();
    await submit();
    expect(await screen.findByText('Another meeting is already scheduled at this time.')).toBeInTheDocument();
    expect(screen.getByLabelText('Start time (IST)')).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(screen.getByLabelText('Start time (IST)'), { target: { value: '15:00' } });
    await submit();
    const alert = await screen.findByText('Meeting could not be created in Zoom. Please try again.');
    expect(screen.getByLabelText('Title')).toHaveValue('Sugarcane nutrition');
    await userEvent.click(within(alert.closest('[role="alert"]') as HTMLElement).getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(3));
    expect(create.mock.calls[2]![0]).toMatchObject({ startTime: '15:00' });
    expect(onSaved).toHaveBeenCalled();
  });

  it('maps server field errors to the fields (audience.* under the audience)', async () => {
    create.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'body.title', message: 'Title is taken' },
        { field: 'body.audience', message: 'No farmers match this audience.' },
      ]),
    );
    renderForm();
    fillBasics();
    await submit();
    expect(await screen.findByText('Title is taken')).toBeInTheDocument();
    expect(screen.getByText('No farmers match this audience.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('MeetingFormModal – one-to-one', () => {
  it('opens as One-to-One with the preset participant and sends a single SELECTED id', async () => {
    renderForm({ presetParticipant: ramesh });
    expect(screen.getByRole('radio', { name: 'One-to-One' })).toBeChecked();
    expect(screen.getByText('Ramesh Shinde')).toBeInTheDocument();
    fillBasics('Soil report review');
    await submit();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({ type: 'ONE_TO_ONE', audience: { mode: 'SELECTED', profileIds: ['f1'] } });
    expect(previewAudience).not.toHaveBeenCalled();
  });

  it('searches candidates (debounced) and requires a person', async () => {
    renderForm();
    await userEvent.click(screen.getByRole('radio', { name: 'One-to-One' }));
    fillBasics('Soil report review');
    await submit();
    expect(await screen.findByText('Choose a farmer.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('Search farmers'), 'Sun');
    await waitFor(() =>
      expect(candidates).toHaveBeenLastCalledWith({ app: 'FARMER', page: 1, limit: 20, search: 'Sun' }, expect.any(AbortSignal)),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Choose Sunita Pawar (FRM-000124)' }));
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
    await submit();
    await waitFor(() => expect(create).toHaveBeenCalled());
    expect(create.mock.calls[0]![0]).toMatchObject({ audience: { mode: 'SELECTED', profileIds: ['f2'] } });
  });
});

describe('MeetingFormModal – edit', () => {
  it('pre-fills from the meeting, locks the type and sends expectedUpdatedAt', async () => {
    renderForm({ meeting: detail });
    expect(screen.getByRole('dialog', { name: 'Edit meeting' })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('Sugarcane nutrition');
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-12');
    expect(screen.getByLabelText('Start time (IST)')).toHaveValue('11:00');
    expect(screen.getByLabelText('Host / speaker (optional)')).toHaveValue('Dr. Patil');
    expect(screen.getByRole('radio', { name: 'Group' })).toBeDisabled();
    expect(screen.getByRole('radio', { name: 'One-to-One' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove Pune' })).toBeInTheDocument();
    expect(await screen.findByLabelText('Sugarcane')).toBeChecked();

    fireEvent.change(screen.getByLabelText('Start time (IST)'), { target: { value: '12:00' } });
    await submit();
    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update).toHaveBeenCalledWith('m1', {
      title: 'Sugarcane nutrition',
      agenda: 'Rabi plan',
      date: '2026-12-12',
      startTime: '12:00',
      durationMinutes: 40,
      hostName: 'Dr. Patil',
      audience: { mode: 'FILTERED', locationIds: ['l1'], tierIds: [], cropIds: ['c1'] },
      expectedUpdatedAt: '2026-12-10T04:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Meeting updated.');
  });

  it('offers Reload after a stale edit and then sends the fresh updatedAt', async () => {
    update.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This meeting was changed by someone else. Reload it and try again.'));
    renderForm({ meeting: detail });
    await submit();
    expect(await screen.findByText('This meeting was changed by someone else. Reload it and try again.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(screen.getByLabelText('Title')).toHaveValue('Fresh title'));
    expect(get).toHaveBeenCalledWith('m1');
    await submit();
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(update.mock.calls[1]![1]).toMatchObject({ title: 'Fresh title', expectedUpdatedAt: '2026-12-10T04:20:00.000Z' });
  });
});
