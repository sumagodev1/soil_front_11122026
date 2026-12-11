import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { RankingRow } from '@/api/monitoring.api';
import { formatDuration, nameInitials } from './rankingParts';

const meta = { page: 1, limit: 20, total: 3, totalPages: 1 };
const farmer = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const first: RankingRow = {
  rank: 1,
  farmer: { ...farmer, photoKey: null },
  officer: { id: 'o1', code: 'OFF-000001', name: 'Sachin Patil' },
  distributor: { id: 'd1', code: 'DST-000001', businessName: 'Patil Agro', ownerName: 'Ramesh Patil', tier: null },
  visits: 42,
  totalTimeSec: 7500,
  avgTimeSec: 179,
  lastActiveAt: '2026-12-09T08:00:00.000Z',
};
const tied: RankingRow = {
  ...first,
  farmer: { ...farmer, id: 'f2', code: 'FRM-000002', name: 'Sunita More', mobile: '9876500003', photoKey: null },
  officer: null,
  distributor: null,
  totalTimeSec: 3000,
  avgTimeSec: 71,
};
const third: RankingRow = {
  ...first,
  rank: 3,
  farmer: { ...farmer, id: 'f3', code: 'FRM-000003', name: 'Ganpat Shinde', photoKey: 'farmers/p3.jpg' },
  visits: 7,
  totalTimeSec: 45,
  avgTimeSec: 6,
  lastActiveAt: null,
};

const api = { list: vi.fn(), export: vi.fn(), usage: vi.fn() };
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  farmerRankingApi: Object.fromEntries(
    Object.keys(api).map((k) => [k, (...a: unknown[]) => (api as Record<string, (...x: unknown[]) => unknown>)[k]!(...a)]),
  ),
}));
const officerOptions = vi.fn();
const distributorOptions = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: { options: (...a: unknown[]) => officerOptions(...a) },
  distributorsApi: { options: (...a: unknown[]) => distributorOptions(...a) },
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
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { FarmerRankingPage } = await import('./FarmerRankingPage');

function renderAt(url = '/monitoring/farmer-ranking') {
  const router = createMemoryRouter([{ path: '/monitoring/farmer-ranking', element: <FarmerRankingPage /> }], {
    initialEntries: [url],
  });
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => api.list.mock.calls.at(-1)![0] as Record<string, unknown>;

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.list.mockResolvedValue({ data: [first, tied, third], meta });
  api.export.mockResolvedValue(undefined);
  officerOptions
    .mockReset()
    .mockResolvedValue([{ id: 'o1', code: 'OFF-000001', name: 'Sachin Patil', mobile: '9876500010', designation: null }]);
  distributorOptions.mockReset().mockResolvedValue([{ id: 'd1', code: 'DST-000001', businessName: 'Patil Agro' }]);
});

describe('formatDuration / nameInitials', () => {
  it('formats total time as "h m" and averages as "m s"', () => {
    expect(formatDuration(7500, 'hm')).toBe('2h 05m');
    expect(formatDuration(1500, 'hm')).toBe('25m');
    expect(formatDuration(45, 'hm')).toBe('< 1m');
    expect(formatDuration(0, 'hm')).toBe('0m');
    expect(formatDuration(179, 'ms')).toBe('2m 59s');
    expect(formatDuration(6, 'ms')).toBe('6s');
    expect(formatDuration(null, 'ms')).toBe('0s');
    expect(nameInitials('Ganesh Pawar')).toBe('GP');
    expect(nameInitials('  ')).toBe('?');
  });
});

describe('<FarmerRankingPage>', () => {
  it('ranks by visits for the last 30 days by default; shared ranks, times, links and the rules note', async () => {
    renderAt();
    const row = (await screen.findByRole('link', { name: 'Ganesh Pawar' })).closest('tr')!;
    expect(api.list).toHaveBeenCalledWith({ page: 1, limit: 20, by: 'visits', period: 'last30' }, expect.anything());
    expect(screen.getByRole('tab', { name: 'Most Frequent Visitors', selected: true })).toBeInTheDocument();
    expect(screen.getByLabelText('Period')).toHaveValue('last30');
    expect(within(row).getByLabelText('Rank 1')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ganesh Pawar' })).toHaveAttribute('href', '/profiles/farmers/f1');
    expect(within(row).getByText('9876500002')).toBeInTheDocument();
    expect(within(row).getByText('Wagholi, Haveli, Pune')).toBeInTheDocument();
    expect(within(row).getByText('Sachin Patil')).toBeInTheDocument();
    expect(within(row).getByText('42')).toBeInTheDocument();
    expect(within(row).getByText('2h 05m')).toBeInTheDocument();
    expect(within(row).getByText('2m 59s')).toBeInTheDocument();
    expect(within(row).getByText('GP')).toBeInTheDocument();
    // Equal visits share rank 1; the next rank is 3.
    const tiedRow = screen.getByRole('link', { name: 'Sunita More' }).closest('tr')!;
    expect(within(tiedRow).getByLabelText('Rank 1')).toBeInTheDocument();
    expect(within(tiedRow).getByText('No officer')).toBeInTheDocument();
    const thirdRow = screen.getByRole('link', { name: 'Ganpat Shinde' }).closest('tr')!;
    expect(within(thirdRow).getByLabelText('Rank 3')).toBeInTheDocument();
    expect(within(thirdRow).getByRole('button', { name: 'Open Photo of Ganpat Shinde full size' })).toBeInTheDocument();
    expect(within(thirdRow).getByText('< 1m')).toBeInTheDocument();
    expect(within(thirdRow).getByText('—')).toBeInTheDocument();
    expect(screen.getByText(/A visit is counted when the farmer uses the app for at least the minimum session/)).toBeInTheDocument();
  });

  it('tabs, period (custom needs both dates, from ≤ to), filters and Export use the query', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByRole('link', { name: 'Ganesh Pawar' });
    await user.click(screen.getByRole('tab', { name: 'Maximum Time Spent' }));
    expect(router.state.location.search).toContain('by=time');
    expect(lastQuery()).toMatchObject({ by: 'time', period: 'last30' });
    await user.selectOptions(screen.getByLabelText('Period'), 'thisMonth');
    expect(lastQuery()).toMatchObject({ by: 'time', period: 'thisMonth' });

    const calls = api.list.mock.calls.length;
    await user.selectOptions(screen.getByLabelText('Period'), 'custom');
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(screen.getAllByText('Choose a date range.').length).toBeGreaterThan(0);
    expect(api.list).toHaveBeenCalledTimes(calls);
    expect(screen.getByRole('button', { name: /Export/ })).toBeDisabled();
    const range = screen.getByRole('group', { name: 'Custom range' });
    await user.type(within(range).getByLabelText('Custom range from'), '2026-12-05');
    await user.type(within(range).getByLabelText('Custom range to'), '2026-12-01');
    expect(screen.getByText('Custom range: from must be on or before to')).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledTimes(calls);
    await user.clear(within(range).getByLabelText('Custom range to'));
    await user.type(within(range).getByLabelText('Custom range to'), '2026-12-08');
    await waitFor(() => expect(lastQuery()).toMatchObject({ period: 'custom', from: '2026-12-05', to: '2026-12-08' }));
    expect(lastQuery()).not.toHaveProperty('sortBy');

    await waitFor(() =>
      expect(within(screen.getByLabelText('Officer')).getByRole('option', { name: 'Sachin Patil (OFF-000001)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Officer'), 'o1');
    expect(lastQuery()).toMatchObject({ officerId: 'o1' });
    await waitFor(() =>
      expect(within(screen.getByLabelText('Distributor')).getByRole('option', { name: 'Patil Agro (DST-000001)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Distributor'), 'd1');
    expect(lastQuery()).toMatchObject({ distributorId: 'd1' });

    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'CSV' }));
    expect(api.export).toHaveBeenCalledWith(
      { by: 'time', period: 'custom', from: '2026-12-05', to: '2026-12-08', officerId: 'o1', distributorId: 'd1' },
      'csv',
    );

    // Leaving the custom period drops its dates.
    await user.selectOptions(screen.getByLabelText('Period'), 'all');
    expect(lastQuery()).toMatchObject({ period: 'all' });
    expect(lastQuery()).not.toHaveProperty('from');

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(lastQuery()).toMatchObject({ by: 'time', period: 'last30' });
    for (const k of ['officerId', 'distributorId', 'from', 'to']) expect(lastQuery()).not.toHaveProperty(k);
  });

  it('shows the empty state for a period without usage', async () => {
    api.list.mockResolvedValue({ data: [], meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    renderAt('/monitoring/farmer-ranking?by=time&period=today');
    expect(await screen.findByText('No app usage in this period.')).toBeInTheDocument();
    expect(api.list).toHaveBeenCalledWith(expect.objectContaining({ by: 'time', period: 'today' }), expect.anything());
    expect(screen.getByRole('tab', { name: 'Maximum Time Spent', selected: true })).toBeInTheDocument();
  });

  it('with farmer_ranking:list only: no Export, farmer links or filters needing other permissions', async () => {
    perms = ['farmer_ranking:list'];
    renderAt();
    expect(await screen.findByText('Ganesh Pawar')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ganesh Pawar' })).not.toBeInTheDocument();
    // No farmers:view: the farmer photo cannot be opened, so the initials are shown even when there is a photo.
    expect(screen.queryByRole('button', { name: 'Open Photo of Ganpat Shinde full size' })).not.toBeInTheDocument();
    expect(screen.getByText('GS')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Officer')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Distributor')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(officerOptions).not.toHaveBeenCalled();
    expect(distributorOptions).not.toHaveBeenCalled();
  });
});
