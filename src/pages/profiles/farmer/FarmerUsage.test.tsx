import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerUsage } from '@/api/monitoring.api';

const data: FarmerUsage = {
  allTime: {
    visits: 12,
    totalTimeSec: 4380,
    avgTimeSec: 365,
    firstSessionAt: '2026-10-01T05:00:00.000Z',
    lastActiveAt: '2026-12-09T08:00:00.000Z',
  },
  last30Days: { visits: 5, totalTimeSec: 1500, avgTimeSec: 300 },
  rules: { newVisitGapMinutes: 30, minSessionSeconds: 10, sessionCapMinutes: 120 },
  sessions: [
    {
      id: 's2',
      startedAt: '2026-12-09T07:50:00.000Z',
      endedAt: '2026-12-09T08:00:00.000Z',
      foregroundSec: 545,
      counted: true,
      countedSec: 545,
    },
    {
      id: 's1',
      startedAt: '2026-12-08T07:50:00.000Z',
      endedAt: '2026-12-08T07:50:09.000Z',
      foregroundSec: 6,
      counted: false,
      countedSec: 0,
    },
  ],
  contacts: [
    {
      id: 'c1',
      at: '2026-12-09T08:05:00.000Z',
      action: 'WHATSAPP',
      distributor: { id: 'd1', code: 'DST-000001', businessName: 'Patil Agro' },
    },
  ],
};

const usage = vi.fn();
vi.mock('@/api/monitoring.api', async (orig) => ({
  ...(await orig<typeof import('@/api/monitoring.api')>()),
  farmerRankingApi: { usage: (...a: unknown[]) => usage(...a) },
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));

const { FarmerUsageTab } = await import('./FarmerUsageTab');

const renderTab = (farmerId = 'f1') =>
  render(
    <MemoryRouter>
      <FarmerUsageTab farmerId={farmerId} />
    </MemoryRouter>,
  );

beforeEach(() => {
  perms = 'all';
  usage.mockReset().mockResolvedValue(data);
});

describe('<FarmerUsageTab>', () => {
  it('shows the totals, the rules, the sessions and the contact taps', async () => {
    renderTab();
    const allTime = await screen.findByRole('region', { name: 'All time' });
    expect(usage).toHaveBeenCalledWith('f1');
    await waitFor(() => expect(within(allTime).getByText('12')).toBeInTheDocument());
    expect(within(allTime).getByText('1h 13m')).toBeInTheDocument();
    expect(within(allTime).getByText('6m 05s')).toBeInTheDocument();
    const last30 = screen.getByRole('region', { name: 'Last 30 days' });
    expect(within(last30).getByText('5')).toBeInTheDocument();
    expect(within(last30).getByText('25m')).toBeInTheDocument();
    expect(within(last30).getByText('5m 00s')).toBeInTheDocument();
    expect(
      screen.getByText(
        /returns after 30 minutes away\. Sessions shorter than 10 seconds are not counted as a visit, and each session counts at most 120 minutes/,
      ),
    ).toBeInTheDocument();

    const sessions = screen.getByRole('region', { name: 'App sessions' });
    expect(within(sessions).getByText('Counted')).toBeInTheDocument();
    expect(within(sessions).getAllByText('9m 05s')).toHaveLength(2);
    expect(within(sessions).getByText('Not counted (under 10 s)')).toBeInTheDocument();
    expect(within(sessions).getByText('6s')).toBeInTheDocument();

    const contacts = screen.getByRole('region', { name: 'Distributor contact taps' });
    expect(within(contacts).getByText('WhatsApp')).toBeInTheDocument();
    expect(within(contacts).getByRole('link', { name: 'Patil Agro' })).toHaveAttribute('href', '/profiles/distributors?search=DST-000001');
  });

  it('shows empty tables for a farmer without usage; no distributor link without distributors:list', async () => {
    perms = ['farmers:view', 'farmer_ranking:list'];
    usage.mockResolvedValue({
      ...data,
      allTime: { visits: 0, totalTimeSec: 0, avgTimeSec: 0, firstSessionAt: null, lastActiveAt: null },
      sessions: [],
    });
    renderTab();
    expect(await screen.findByText('No app sessions')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Patil Agro' })).not.toBeInTheDocument();
    expect(screen.getByText('Patil Agro')).toBeInTheDocument();
  });

  it('shows a load error with Retry', async () => {
    const user = userEvent.setup();
    usage.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Something went wrong'));
    renderTab();
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('region', { name: 'All time' })).toBeInTheDocument();
    expect(usage).toHaveBeenCalledTimes(2);
  });
});
