import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Meeting, MeetingDetail, MeetingsConfig } from '@/api/meetings.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const group: Meeting = {
  id: 'm1',
  app: 'FARMER',
  type: 'GROUP',
  title: 'Sugarcane nutrition',
  agenda: null,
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
  joinCount: 7,
  joinedCount: 5,
  zoomMeetingId: '84512345678',
  zoomMode: 'ZOOM',
  createdBy: { id: 'u1', name: 'Super Admin' },
  createdAt: '2026-12-10T04:00:00.000Z',
  cancelledAt: null,
};
const oneToOne: Meeting = {
  ...group,
  id: 'm2',
  type: 'ONE_TO_ONE',
  title: 'Soil report review',
  hostName: null,
  isToday: true,
  audienceLabel: 'Ramesh Shinde (FRM-000123)',
  targetCount: 1,
  joinCount: 0,
  joinedCount: 0,
  zoomMode: 'SIMULATED',
};
const distributorMeeting: Meeting = {
  ...group,
  id: 'm3',
  app: 'DISTRIBUTOR',
  title: 'Quarterly sales review',
  targetCount: 40,
  joinedCount: 12,
};
const config = (mode: MeetingsConfig['zoom']['mode'], missing: string[] = []) =>
  ({ zoom: { mode, configured: mode === 'ZOOM', missing } }) as MeetingsConfig;

const list = vi.fn();
const cfg = vi.fn();
vi.mock('@/api/meetings.api', async (orig) => ({
  ...(await orig<typeof import('@/api/meetings.api')>()),
  meetingsApi: { list: (...a: unknown[]) => list(...a), config: () => cfg() },
}));
// The other engineer's modal and the form are tested on their own; stubs record how the page opens them.
vi.mock('./MeetingDetailModal', () => ({
  MeetingDetailModal: ({ meetingId, onClose, onChanged }: { meetingId: string | null; onClose(): void; onChanged?(): void }) =>
    meetingId ? (
      <div role="dialog" aria-label="Meeting details">
        <p>Detail of {meetingId}</p>
        <button onClick={onClose}>Close details</button>
        <button onClick={() => onChanged?.()}>Changed</button>
      </div>
    ) : null,
}));
vi.mock('./MeetingFormModal', () => ({
  MeetingFormModal: ({ open, app, onClose, onSaved }: { open: boolean; app: string; onClose(): void; onSaved(m: MeetingDetail): void }) =>
    open ? (
      <div role="dialog" aria-label="Meeting form">
        <p>Form for {app}</p>
        <button
          onClick={() => {
            onClose();
            onSaved({ id: 'new' } as MeetingDetail);
          }}
        >
          Save stub
        </button>
      </div>
    ) : null,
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
const toastError = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: vi.fn(), error: (...a: unknown[]) => toastError(...a), info: vi.fn() },
}));

const { MeetingsPage } = await import('./MeetingsPage');

function renderAt(url = '/engagement/meetings') {
  const router = createMemoryRouter([{ path: '/engagement/meetings', element: <MeetingsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  list.mockImplementation(async (q: Record<string, unknown>) =>
    q.app === 'DISTRIBUTOR' ? { data: [distributorMeeting], meta: { ...meta, total: 1 } } : { data: [group, oneToOne], meta },
  );
  cfg.mockResolvedValue(config('ZOOM'));
  toastError.mockReset();
});

describe('MeetingsPage', () => {
  it('lists upcoming farmer meetings by default with badges, IST date / time and joins', async () => {
    renderAt();
    expect(await screen.findByText('Sugarcane nutrition')).toBeInTheDocument();
    expect(lastQuery()).toEqual({ app: 'FARMER', period: 'UPCOMING', page: 1, limit: 20 });
    expect(screen.getByRole('tab', { name: 'Farmer meetings' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: 'Upcoming' })).toHaveAttribute('aria-pressed', 'true');

    const row = screen.getByText('Soil report review').closest('tr')!;
    expect(within(row).getByText('One-to-One')).toBeInTheDocument();
    expect(within(row).getByText('Simulated')).toBeInTheDocument();
    expect(within(row).getByText('Today')).toBeInTheDocument();

    const first = screen.getByText('Sugarcane nutrition').closest('tr')!;
    expect(within(first).getByText('12 Dec 2026')).toBeInTheDocument();
    expect(within(first).getByText('11:00 am')).toBeInTheDocument();
    expect(within(first).getByText('40 min')).toBeInTheDocument();
    expect(within(first).getByText('Dr. Patil')).toBeInTheDocument();
    expect(within(first).getByText('120 in audience')).toBeInTheDocument();
    expect(within(first).getByText('7')).toBeInTheDocument();
    expect(within(first).getByText('Scheduled')).toBeInTheDocument();
    expect(screen.queryByText(/Zoom not configured/)).not.toBeInTheDocument();
  });

  it('shows the simulated-Zoom banner with the missing variables', async () => {
    cfg.mockResolvedValue(config('SIMULATED', ['ZOOM_ACCOUNT_ID', 'ZOOM_SDK_SECRET']));
    renderAt();
    expect(
      await screen.findByText('Zoom not configured – simulated meetings. Join links will not open a real Zoom meeting.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Missing on the server: ZOOM_ACCOUNT_ID, ZOOM_SDK_SECRET')).toBeInTheDocument();
  });

  it('real Zoom without the Meeting SDK keys shows the join-by-link note', async () => {
    cfg.mockResolvedValue({
      zoom: { mode: 'ZOOM', configured: true, missing: [] as string[], sdkConfigured: false, sdkMissing: ['ZOOM_SDK_KEY', 'ZOOM_SDK_SECRET'] },
    } as unknown as MeetingsConfig);
    renderAt();
    expect(await screen.findByText(/In-app join is off: the mobile apps open the meeting/)).toBeInTheDocument();
    expect(screen.getByText(/Add ZOOM_SDK_KEY, ZOOM_SDK_SECRET on the server/)).toBeInTheDocument();
    expect(screen.queryByText(/Zoom not configured/)).not.toBeInTheDocument();
  });

  it('switches to distributor meetings (?app=distributor) with joined / audience counts', async () => {
    const router = renderAt('/engagement/meetings?status=LIVE');
    await screen.findByText('Sugarcane nutrition');
    await userEvent.click(screen.getByRole('tab', { name: 'Distributor meetings' }));
    expect(await screen.findByText('Quarterly sales review')).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ app: 'DISTRIBUTOR', period: 'UPCOMING' });
    expect(lastQuery()).not.toHaveProperty('status');
    expect(router.state.location.search).toBe('?app=distributor');
    expect(screen.getByText('12 / 40')).toBeInTheDocument();
  });

  it('sends the period, status, type and search filters', async () => {
    renderAt();
    await screen.findByText('Sugarcane nutrition');
    await userEvent.click(screen.getByRole('button', { name: 'Past' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ period: 'PAST' }));
    await userEvent.click(screen.getByRole('button', { name: 'Completed' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancelled' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ status: 'COMPLETED,CANCELLED' }));
    await userEvent.selectOptions(screen.getByLabelText('Type'), 'ONE_TO_ONE');
    await waitFor(() => expect(lastQuery()).toMatchObject({ type: 'ONE_TO_ONE' }));
    await userEvent.type(screen.getByPlaceholderText('Search title, host or participant'), 'soil{Enter}');
    await waitFor(() => expect(lastQuery()).toMatchObject({ search: 'soil', period: 'PAST', status: 'COMPLETED,CANCELLED' }));
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(lastQuery()).toMatchObject({ period: 'ALL' }));
  });

  it('rejects a From date after To without asking the server', async () => {
    renderAt();
    await screen.findByText('Sugarcane nutrition');
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-12-20' } });
    await waitFor(() => expect(lastQuery()).toMatchObject({ from: '2026-12-20' }));
    const calls = list.mock.calls.length;
    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-12-01' } });
    expect((await screen.findAllByText('From must be on or before To.')).length).toBeGreaterThan(0);
    expect(list.mock.calls.length).toBe(calls);
    expect(screen.getByLabelText('To')).toHaveAttribute('aria-invalid', 'true');
  });

  it('opens a meeting with the keyboard-reachable Open button and reloads after a change', async () => {
    renderAt();
    await screen.findByText('Sugarcane nutrition');
    const open = screen.getByRole('button', { name: 'Open meeting Sugarcane nutrition' });
    open.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText('Detail of m1')).toBeInTheDocument();
    const calls = list.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Changed' }));
    await waitFor(() => expect(list.mock.calls.length).toBe(calls + 1));
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(screen.queryByText('Detail of m1')).not.toBeInTheDocument();
  });

  it('opens ?open=<id> with meetings:view and removes it on close', async () => {
    const router = renderAt('/engagement/meetings?open=m9');
    expect(await screen.findByText('Detail of m9')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('refuses ?open= without meetings:view and hides Open and Schedule without their permissions', async () => {
    perms = ['meetings:list'];
    const router = renderAt('/engagement/meetings?open=m9');
    await screen.findByText('Sugarcane nutrition');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this meeting'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect(screen.queryByText('Detail of m9')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Open meeting/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Schedule meeting/ })).not.toBeInTheDocument();
  });

  it('opens the schedule form for the current tab and reloads the list after saving', async () => {
    renderAt('/engagement/meetings?app=distributor');
    await screen.findByText('Quarterly sales review');
    await userEvent.click(screen.getByRole('button', { name: /Schedule meeting/ }));
    expect(screen.getByText('Form for DISTRIBUTOR')).toBeInTheDocument();
    const calls = list.mock.calls.length;
    await userEvent.click(screen.getByRole('button', { name: 'Save stub' }));
    await waitFor(() => expect(list.mock.calls.length).toBe(calls + 1));
    expect(screen.queryByRole('dialog', { name: 'Meeting form' })).not.toBeInTheDocument();
  });
});
