import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import type { DistributorDashboard, FarmerDashboard, OfficerDashboard } from '@/api/dashboard.api';
import type { MapMarker } from '@/api/profiles.api';
import { ApiError } from '@/api/errors';
import type { PermissionScope } from '@/api/types';
import { makeStore } from '@/test/render';

// Leaflet needs a real browser: plain stand-ins that render the markers, their labels and popups.
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => null,
  CircleMarker: ({ children }: { children: ReactNode }) => <div data-testid="marker">{children}</div>,
  Tooltip: ({ children }: { children: ReactNode }) => <span data-testid="label">{children}</span>,
  Popup: ({ children }: { children: ReactNode }) => <div data-testid="popup">{children}</div>,
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

const farmers = vi.fn();
const distributors = vi.fn();
const officers = vi.fn();
vi.mock('@/api/dashboard.api', async (orig) => ({
  ...(await orig<typeof import('@/api/dashboard.api')>()),
  sctDashboardApi: {
    farmers: (...a: unknown[]) => farmers(...a),
    distributors: (...a: unknown[]) => distributors(...a),
    officers: (...a: unknown[]) => officers(...a),
  },
}));
const stats = vi.fn();
const loginActivity = vi.fn();
const recentActivity = vi.fn();
vi.mock('@/api/audit.api', async (orig) => ({
  ...(await orig<typeof import('@/api/audit.api')>()),
  dashboardApi: {
    stats: () => stats(),
    loginActivity: (...a: unknown[]) => loginActivity(...a),
    recentActivity: (...a: unknown[]) => recentActivity(...a),
  },
}));
const map = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { map: (...a: unknown[]) => map(...a) },
}));
const tierList = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (...a: unknown[]) => tierList(...a) },
}));
const locationOptions = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: (...a: unknown[]) => locationOptions(...a) },
}));

// The Overview chart measures its width.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

const { DashboardPage } = await import('./DashboardPage');
const { istToday, presetRange } = await import('./dashboardParts');

const period = { from: '2026-12-01', to: '2026-12-11', today: '2026-12-11' };
const farmerData: FarmerDashboard = {
  period,
  generatedAt: '2026-12-11T06:00:00.000Z',
  filters: { locationId: null },
  farmers: { total: 120, active: 100, inactive: 20, newInPeriod: 9, newBadge: 4, newBadgeDays: 7 },
  registrations: {
    bucket: 'day',
    points: [
      { label: '2026-12-01', count: 2 },
      { label: '2026-12-02', count: 0 },
      { label: '2026-12-03', count: 7 },
    ],
  },
  unassigned: { total: 6, noOfficer: 4, noDistributor: 3 },
  byDistrict: {
    top: [
      { district: { id: 'dist1', name: 'Pune' }, count: 80 },
      { district: null, count: 5 },
    ],
    others: 35,
  },
  network: { activeOfficers: 12, activeDistributors: 30 },
  pendingContent: { farmers: 15, items: 3 },
  schedule: {
    dueInPeriod: 50,
    completed: 30,
    completedLate: 5,
    missed: 10,
    upcoming: 10,
    compliancePercent: 75,
    dueToday: 8,
    completedToday: 2,
    missedToday: 1,
  },
  lateRegistrations: { open: 3, inPeriod: 2 },
  tickets: { open: 5, inProgress: 2, unassigned: 1, repeatedOpen: 1, createdInPeriod: 11, resolvedInPeriod: 6 },
  visitRequests: { scheduled: 4, doneInPeriod: 3, notCompletedInPeriod: 1 },
  cropResults: { inPeriod: 17, farmers: 9 },
  dealerEnquiries: { new: 2, active: 5, inPeriod: 6 },
  topFarmers: [{ rank: 1, farmer: { id: 'f1', code: 'FRM-000001', name: 'Ramesh Patil' }, visits: 42, totalTimeSec: 7500 }],
};

const distributorData: DistributorDashboard = {
  period,
  generatedAt: '2026-12-11T06:00:00.000Z',
  filters: { tierId: null, locationId: null },
  network: {
    byTier: [{ tier: { id: 't1', name: 'Super Stockist' }, total: 5, active: 3, pendingActivation: 1, suspended: 1, deactivated: 0 }],
    totals: { total: 5, active: 3, pendingActivation: 1, suspended: 1, deactivated: 0 },
  },
  verification: { pendingVerification: 2, pendingActivation: 1, pendingChangeRequests: 3 },
  farmersLinked: {
    totalFarmers: 70,
    withoutDistributor: 8,
    top: [
      {
        distributor: { id: 'd1', code: 'DST-000001', businessName: 'Patil Agro', tier: { id: 't1', name: 'Super Stockist' } },
        farmers: 40,
      },
    ],
  },
  products: { active: 10, inactive: 2, pricingIncomplete: 1 },
  orders: {
    count: 9,
    value: 12500.5,
    byStatus: { SUBMITTED: 2, ACCEPTED: 3, INVOICED: 2, REJECTED: 1, CANCELLED: 1 },
    toProcess: 2,
  },
  farmerSales: {
    count: 14,
    value: 9400,
    byArea: { WITHIN_AREA: 10, OUTSIDE_AREA: 3, AREA_NOT_VERIFIED: 1 },
    trend: [
      { month: '2026-07', count: 1, value: 100 },
      { month: '2026-08', count: 0, value: 0 },
      { month: '2026-09', count: 2, value: 300 },
      { month: '2026-10', count: 3, value: 450 },
      { month: '2026-11', count: 5, value: 900 },
      { month: '2026-12', count: 14, value: 9400 },
    ],
  },
  invoices: { poi: { count: 4, value: 8000 }, fsi: { count: 14, value: 9400 }, cancelled: 1 },
  payments: {
    count: 6,
    amount: 5000,
    byMode: [{ mode: 'UPI', count: 4, amount: 4000, percent: 80 }],
    reversed: { count: 1, amount: 250 },
  },
  tasks: { pending: 4, overdue: 2, completed: 6, completedLate: 1, cancelled: 0, toReview: 3 },
  farmVisits: { visits: 12, locationMismatch: 2 },
  visitRequests: { scheduled: 3, notCompletedInPeriod: 1, seniorPending: 2 },
  learning: { videosCompleted: 20, summaryNotesPending: 4, articlesRead: 11 },
  meetings: {
    upcoming: 1,
    next: [{ id: 'm1', title: 'Rabi planning', startAt: '2026-12-15T05:00:00.000Z' }],
    last: { id: 'm0', title: 'Kharif review', startAt: '2026-12-01T05:00:00.000Z', targeted: 10, joined: 7, notJoined: 3 },
  },
  queries: { open: 2, replied: 1 },
  areaAlerts: { new: 3, newByType: { OUTSIDE_AREA: 2, AREA_NOT_VERIFIED: 1, CROSS_AREA: 0 }, inPeriod: 5 },
};

const officerData: OfficerDashboard = {
  period: { from: '2026-12-07', to: '2026-12-11', today: '2026-12-11' },
  generatedAt: '2026-12-11T06:00:00.000Z',
  officers: {
    total: 9,
    byStatus: { ACTIVE: 7, SUSPENDED: 1, DEACTIVATED: 1 },
    byDesignation: [
      { designation: { id: 'des1', name: 'Field Officer' }, count: 6 },
      { designation: null, count: 2 },
    ],
  },
  tasksToday: { pending: 3, inProgress: 2, completed: 4, completedLate: 1, overdue: 1 },
  taskReports: { awaitingReview: 5 },
  visits: { today: 2, inPeriod: 9, locationMismatchInPeriod: 1, openEnquiries: 3, pendingAssigned: 4 },
  criticalFarmers: { critical: 2, high: 5, pendingFollowUp: 3 },
  distributors: { assigned: 20, unassigned: 4 },
  weeklyReports: { awaitingReview: 2, clarificationRequired: 1, submittedInPeriod: 6 },
  recognitions: [
    {
      id: 'r1',
      title: 'Best field work',
      category: 'EMPLOYEE_OF_THE_MONTH',
      officer: { id: 'o1', code: 'OFF-000001', name: 'Sunita Jadhav' },
      sentAt: '2026-12-05T05:00:00.000Z',
    },
  ],
};

const marker = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Patil Agro',
  accountStatus: 'ACTIVE',
  latitude: 18.5,
  longitude: 73.9,
  tier: { id: 't1', code: 'SUPER', name: 'Super Stockist' },
  farmerCount: 14,
  ownerName: 'Ramesh Patil',
  mobile: '9876500010',
  verificationStatus: 'APPROVED',
  areas: [],
} as unknown as MapMarker;

/** 'all' = Super Admin; else the permission keys held (scope ALL). */
function renderAt(url = '/dashboard', perms: string[] | 'all' = 'all') {
  const store = makeStore(
    perms === 'all'
      ? { isSuperAdmin: true }
      : { permissions: Object.fromEntries(perms.map((k) => [k, 'ALL' as PermissionScope])) as Record<string, PermissionScope> },
  );
  function Elsewhere() {
    const loc = useLocation();
    return <p data-testid="elsewhere">{loc.pathname + loc.search}</p>;
  }
  const router = createMemoryRouter(
    [
      { path: '/dashboard', element: <DashboardPage /> },
      { path: '*', element: <Elsewhere /> },
    ],
    { initialEntries: [url] },
  );
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>,
  );
  return router;
}

const region = (name: string) => screen.getByRole('region', { name });
/** The href of the link holding `text` inside `scope` (null when the figure is not a link). */
const hrefOf = (scope: HTMLElement, text: string) =>
  within(scope)
    .getAllByText(text)
    .map((el) => el.closest('a'))
    .find(Boolean)
    ?.getAttribute('href') ?? null;
const setDate = (label: 'From' | 'To', value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const tabNames = () => screen.queryAllByRole('tab').map((t) => t.textContent);

beforeEach(() => {
  farmers.mockReset().mockResolvedValue(farmerData);
  distributors.mockReset().mockImplementation(async (q: Record<string, string>) => ({
    ...distributorData,
    filters: { tierId: q.tierId ?? null, locationId: q.locationId ?? null },
  }));
  officers.mockReset().mockResolvedValue(officerData);
  stats.mockReset().mockResolvedValue({
    users: { total: 14, active: 12, inactive: 2, locked: 0, deleted: 0, newToday: 0 },
    roles: { total: 4, active: 4, inactive: 0 },
    permissions: { total: 120, active: 120, inactive: 0 },
    modules: { total: 40 },
    menus: { total: 50 },
    sessions: { active: 3 },
    logins: { today: { successful: 5, failed: 0 } },
    timeZone: 'Asia/Kolkata',
    generatedAt: '2026-12-11T06:00:00.000Z',
  });
  loginActivity.mockReset().mockResolvedValue([{ date: '2026-12-11', successful: 5, failed: 0, uniqueUsers: 3 }]);
  recentActivity.mockReset().mockResolvedValue([]);
  map.mockReset().mockResolvedValue({ markers: [marker], withoutPin: 2 });
  tierList.mockReset().mockResolvedValue([
    { id: 't2', code: 'DEALER', name: 'Dealer', sortOrder: 2, isActive: true },
    { id: 't1', code: 'SUPER', name: 'Super Stockist', sortOrder: 1, isActive: true },
    { id: 't3', code: 'OLD', name: 'Old Tier', sortOrder: 3, isActive: false },
  ]);
  locationOptions.mockReset().mockResolvedValue([{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }]);
});

describe('<DashboardPage> view tabs', () => {
  it('shows every view to a Super Admin and opens Farmers by default', async () => {
    renderAt();
    expect(tabNames()).toEqual(['Overview', 'Farmers', 'Distributors', 'Officers']);
    expect(screen.getByRole('tab', { name: 'Farmers' })).toHaveAttribute('aria-selected', 'true');
    await screen.findByRole('region', { name: 'Farmers' });
    expect(farmers).toHaveBeenCalledWith({});
    expect(distributors).not.toHaveBeenCalled();
    expect(stats).not.toHaveBeenCalled();
  });

  it('shows only the views with at least one permitted widget; the default falls through', async () => {
    renderAt('/dashboard', ['dashboard:view', 'officer_tasks:list']);
    expect(tabNames()).toEqual(['Overview', 'Officers']);
    expect(screen.getByRole('tab', { name: 'Officers' })).toHaveAttribute('aria-selected', 'true');
    await screen.findByRole('region', { name: "Today's tasks" });
    expect(farmers).not.toHaveBeenCalled();
  });

  it('needs every permission of a widget (farmersLinked alone needs distributors + farmers)', () => {
    renderAt('/dashboard', ['dashboard:view', 'farmers:list']);
    // farmers:list opens the Farmers view only; no Distributors widget needs farmers:list alone.
    expect(tabNames()).toEqual(['Overview', 'Farmers']);
  });

  it('ignores ?view= for a hidden view and shows Overview alone without SCT permissions', async () => {
    renderAt('/dashboard?view=farmers', ['dashboard:view']);
    expect(tabNames()).toEqual([]); // one view: no tab strip
    expect(await screen.findByText('Sign-in activity')).toBeInTheDocument();
    expect(farmers).not.toHaveBeenCalled();
  });

  it('switches views through ?view= (replacing the history entry)', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByRole('region', { name: 'Farmers' });
    await user.click(screen.getByRole('tab', { name: 'Officers' }));
    expect(router.state.location.search).toBe('?view=officers');
    expect(router.state.historyAction).toBe('REPLACE');
    await screen.findByRole('region', { name: "Today's tasks" });
    expect(officers).toHaveBeenCalledWith({});
  });

  it('keeps the Overview content unchanged (tiles, sign-in chart, recent activity, your access)', async () => {
    renderAt('/dashboard?view=overview');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('Sign-in activity')).toBeInTheDocument();
    expect(screen.getByText('Recent activity')).toBeInTheDocument();
    expect(screen.getByText('Your access')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText('Users').closest('a')).toHaveAttribute('href', '/users'));
    expect(screen.getByText('Active sessions')).toBeInTheDocument();
    expect(stats).toHaveBeenCalled();
    expect(loginActivity).toHaveBeenCalledWith(30);
    expect(farmers).not.toHaveBeenCalled();
  });
});

describe('Farmers view', () => {
  it('renders the KPI row, widgets and pre-filtered links', async () => {
    renderAt();
    const card = await screen.findByRole('region', { name: 'Farmers' });
    expect(screen.getByText('Period:')).toHaveTextContent('Period: 01 Dec 2026 – 11 Dec 2026');

    const kpis = screen.getByRole('group', { name: 'Key figures' });
    expect(hrefOf(kpis, 'Total farmers')).toBe('/profiles/farmers');
    expect(hrefOf(kpis, 'Officers')).toBe('/profiles/officers?status=ACTIVE');
    expect(hrefOf(kpis, 'Distributors')).toBe('/profiles/distributors?status=ACTIVE');
    expect(hrefOf(kpis, "Today's activities")).toBe('/profiles/schedule-monitoring?from=2026-12-11&to=2026-12-11');
    expect(hrefOf(kpis, 'Missed activities')).toBe('/profiles/schedule-monitoring?from=2026-12-01&to=2026-12-11&status=MISSED');
    expect(hrefOf(kpis, 'Open tickets')).toBe('/support/tickets?status=OPEN,IN_PROGRESS');
    expect(within(kpis).getByText('Open tickets').parentElement).toHaveTextContent('7');

    expect(hrefOf(card, 'Active')).toBe('/profiles/farmers?status=ACTIVE');
    expect(hrefOf(card, 'Inactive')).toBeNull();
    expect(hrefOf(card, 'Registered in the period')).toBe('/profiles/farmers?registeredFrom=2026-12-01&registeredTo=2026-12-11');
    expect(hrefOf(card, 'New (last 7 days)')).toBe('/profiles/farmers?isNew=true');

    const unassigned = region('Unassigned farmers');
    expect(hrefOf(unassigned, 'No officer')).toBe('/profiles/unassigned-farmers?missing=officer');
    expect(hrefOf(unassigned, 'No distributor')).toBe('/profiles/unassigned-farmers?missing=distributor');

    const districts = region('Farmers by district');
    expect(hrefOf(districts, 'Pune')).toBe('/profiles/farmers?locationId=dist1');
    expect(hrefOf(districts, 'No district')).toBeNull();
    expect(within(districts).getByText('Other districts')).toBeInTheDocument();

    const schedule = region('Activity compliance');
    expect(within(schedule).getByRole('img', { name: /75\.0%/ })).toBeInTheDocument();
    expect(hrefOf(schedule, 'Completed late')).toBe(
      '/profiles/schedule-monitoring?from=2026-12-01&to=2026-12-11&status=COMPLETED&completedLate=true',
    );
    expect(hrefOf(schedule, 'Upcoming')).toBe('/profiles/schedule-monitoring?from=2026-12-01&to=2026-12-11&status=UPCOMING,DUE_TODAY');
    expect(hrefOf(schedule, 'Missed today')).toBe('/profiles/schedule-alerts?type=MISSED_ACTIVITY&from=2026-12-11&to=2026-12-11');

    expect(hrefOf(region('Late registrations'), 'Open alerts')).toBe(
      '/profiles/schedule-alerts?type=LATE_REGISTRATION&status=OPEN,FOLLOWED_UP',
    );
    const tickets = region('Support tickets');
    expect(hrefOf(tickets, 'Unassigned')).toBe('/support/tickets?status=OPEN,IN_PROGRESS&assigneeId=none');
    expect(hrefOf(tickets, 'Repeated complaints')).toBe('/support/repeated-complaints');
    expect(hrefOf(tickets, 'Created in the period')).toBe(
      '/support/tickets?status=OPEN,IN_PROGRESS,RESOLVED,CLOSED&from=2026-12-01&to=2026-12-11',
    );
    expect(hrefOf(region('Farmer visit requests'), 'Visited in the period')).toBe(
      '/profiles/farmer-visit-requests?status=VISIT_DONE&from=2026-12-01&to=2026-12-11',
    );
    expect(hrefOf(region('Dealer enquiries'), 'In progress')).toBe('/monitoring/dealer-enquiries?status=NEW,UNDER_REVIEW,CONTACTED');
    expect(hrefOf(region('Crop results'), 'Submitted in the period')).toBe('/monitoring/crop-results?from=2026-12-01&to=2026-12-11');
    expect(hrefOf(region('Pending education'), 'Mandatory items')).toBe('/content/farmer-education');

    const top = region('Top farmers by app usage');
    expect(hrefOf(top, 'Ramesh Patil')).toBe('/profiles/farmers/f1');
    expect(top).toHaveTextContent('42 visits · 2h 05m');
    expect(hrefOf(top, 'View ranking')).toBe('/monitoring/farmer-ranking?period=custom&from=2026-12-01&to=2026-12-11');
    expect(screen.getAllByTestId('trend-bar')).toHaveLength(3);
  });

  it('hides null widgets and the KPIs that depend on them', async () => {
    farmers.mockResolvedValue({
      ...farmerData,
      tickets: null,
      schedule: null,
      topFarmers: null,
      dealerEnquiries: null,
      network: { activeOfficers: null, activeDistributors: 30 },
    });
    renderAt();
    await screen.findByRole('region', { name: 'Farmers' });
    const kpis = screen.getByRole('group', { name: 'Key figures' });
    expect(within(kpis).queryByText('Open tickets')).not.toBeInTheDocument();
    expect(within(kpis).queryByText("Today's activities")).not.toBeInTheDocument();
    expect(within(kpis).queryByText('Officers')).not.toBeInTheDocument();
    expect(within(kpis).getByText('Distributors')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Support tickets' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Activity compliance' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Top farmers by app usage' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Dealer enquiries' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Unassigned farmers' })).toBeInTheDocument();
  });

  it('links a figure only when the user may open the target list', async () => {
    // schedule_monitoring:list without schedule_alerts:list: "Missed today" stays plain text; no farmer detail link.
    farmers.mockResolvedValue({ ...farmerData, topFarmers: farmerData.topFarmers });
    renderAt('/dashboard', ['dashboard:view', 'farmers:list', 'schedule_monitoring:list', 'farmer_ranking:list']);
    const schedule = await screen.findByRole('region', { name: 'Activity compliance' });
    expect(hrefOf(schedule, 'Missed today')).toBeNull();
    expect(hrefOf(schedule, 'Missed')).toBe('/profiles/schedule-monitoring?from=2026-12-01&to=2026-12-11&status=MISSED');
    const top = region('Top farmers by app usage');
    expect(hrefOf(top, 'Ramesh Patil')).toBeNull();
    expect(hrefOf(top, 'View ranking')).not.toBeNull();
    // No LocationFilter without locations:list.
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
  });

  it('checks the period before loading, applies dates and location, and resets to the server default', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('region', { name: 'Farmers' });
    const from = screen.getByLabelText('From');
    const to = screen.getByLabelText('To');
    // The server's default period fills the inputs.
    await waitFor(() => expect(from).toHaveValue('2026-12-01'));
    expect(to).toHaveValue('2026-12-11');

    setDate('From', '2026-12-10');
    setDate('To', '2026-12-05');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('alert')).toHaveTextContent('End date cannot be earlier than start date.');
    expect(farmers).toHaveBeenCalledTimes(1);

    setDate('From', '2025-01-01');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a period of at most 12 months.');
    expect(farmers).toHaveBeenCalledTimes(1);

    setDate('From', '2026-11-01');
    await user.selectOptions(await screen.findByLabelText('State'), 's1');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    expect(screen.queryByText('End date cannot be earlier than start date.')).not.toBeInTheDocument();
    await waitFor(() => expect(farmers).toHaveBeenLastCalledWith({ from: '2026-11-01', to: '2026-12-05', locationId: 's1' }));

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(farmers).toHaveBeenLastCalledWith({}));
    await waitFor(() => expect(screen.getByLabelText('From')).toHaveValue('2026-12-01'));
  });

  it('carries the view location into lists that filter by location', async () => {
    farmers.mockResolvedValue({ ...farmerData, filters: { locationId: 'loc9' } });
    renderAt();
    const card = await screen.findByRole('region', { name: 'Farmers' });
    expect(hrefOf(card, 'Active')).toBe('/profiles/farmers?status=ACTIVE&locationId=loc9');
    expect(hrefOf(region('Farmers by district'), 'Pune')).toBe('/profiles/farmers?locationId=dist1');
    expect(hrefOf(region('Pending education'), 'Mandatory items')).toBe('/content/farmer-education');
    const kpis = screen.getByRole('group', { name: 'Key figures' });
    expect(hrefOf(kpis, 'Officers')).toBe('/profiles/officers?status=ACTIVE');
  });

  it('fills the dates from a preset', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByRole('region', { name: 'Farmers' });
    await user.click(screen.getByRole('button', { name: 'Today' }));
    expect(screen.getByLabelText('From')).toHaveValue(istToday());
    expect(screen.getByLabelText('To')).toHaveValue(istToday());
    await user.click(screen.getByRole('button', { name: 'Last 30 days' }));
    expect(screen.getByLabelText('From')).toHaveValue(presetRange('last30').from);
  });

  it('shows skeletons while loading and an error with Retry', async () => {
    const user = userEvent.setup();
    let fail!: (e: unknown) => void;
    farmers.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
    renderAt();
    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0);
    fail(new ApiError(422, 'VALIDATION_ERROR', 'Choose a location.'));
    expect(await screen.findByText('Choose a location.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByRole('region', { name: 'Farmers' });
    expect(farmers).toHaveBeenCalledTimes(2);
  });
});

describe('Distributors view', () => {
  it('filters by role (with inactive marked) and carries it into links and the map', async () => {
    const user = userEvent.setup();
    renderAt('/dashboard?view=distributors');
    await screen.findByRole('region', { name: 'Distributor network (role-wise)' });
    expect(distributors).toHaveBeenCalledWith({});
    expect(map).toHaveBeenCalledWith({});
    const role = screen.getByLabelText('Role');
    await waitFor(() =>
      expect(
        within(role)
          .getAllByRole('option')
          .map((o) => o.textContent),
      ).toEqual(['All roles', 'Super Stockist', 'Dealer', 'Old Tier (inactive)']),
    );
    await user.selectOptions(role, 't1');
    await user.click(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(distributors).toHaveBeenLastCalledWith({ from: '2026-12-01', to: '2026-12-11', tierId: 't1' }));
    await waitFor(() => expect(map).toHaveBeenLastCalledWith({ tierId: 't1' }));

    await waitFor(() =>
      expect(hrefOf(region('Product orders'), 'Orders')).toBe('/commerce/orders?tab=all&from=2026-12-01&to=2026-12-11&tierId=t1'),
    );
    const orders = region('Product orders');
    expect(hrefOf(orders, 'Accepted')).toBe('/commerce/orders?tab=all&from=2026-12-01&to=2026-12-11&status=ACCEPTED&tierId=t1');
    expect(hrefOf(orders, 'Orders to process (SCT Vedic)')).toBe('/commerce/orders?tab=company');
    expect(orders).toHaveTextContent('₹12,500.50');

    const network = region('Distributor network (role-wise)');
    expect(hrefOf(network, 'Super Stockist')).toBe('/profiles/distributors?tierId=t1');
    expect(hrefOf(network, 'Suspended')).toBe('/profiles/distributors?status=SUSPENDED&tierId=t1');
    expect(hrefOf(region('Verification and activation'), 'Profile change requests')).toBe('/profiles/distributor-verification?tab=changes');

    const sales = region('Sales trend (farmer sales)');
    expect(screen.getAllByTestId('sales-bar')).toHaveLength(6);
    expect(hrefOf(sales, 'Outside Area')).toBe(
      '/commerce/invoices?type=FSI&from=2026-12-01&to=2026-12-11&areaResult=OUTSIDE_AREA&tierId=t1',
    );
    expect(hrefOf(region('Invoices'), 'Cancelled since')).toBe(
      '/commerce/invoices?from=2026-12-01&to=2026-12-11&state=CANCELLED&tierId=t1',
    );
    const payments = region('Payments');
    expect(hrefOf(payments, 'Online – UPI')).toBe('/commerce/payments?mode=UPI&from=2026-12-01&to=2026-12-11');
    expect(hrefOf(payments, 'Reversed in the period')).toBe('/commerce/payments?status=REVERSED&from=2026-12-01&to=2026-12-11');
    expect(hrefOf(region('Farmers linked to distributors'), 'Patil Agro')).toBe('/profiles/farmers?distributorId=d1');
    expect(hrefOf(region('Products'), 'Pricing incomplete')).toBe('/catalogue/products?pricing=incomplete');
    const tasks = region('Distributor tasks');
    expect(hrefOf(tasks, 'Overdue')).toBe('/field/distributor-tasks?from=2026-12-01&to=2026-12-11&hasOverdue=true');
    expect(hrefOf(tasks, 'Reports to review')).toBe('/field/distributor-tasks?toReview=true');
    expect(hrefOf(region('Farm visits'), 'Location mismatch')).toBe(
      '/field/farm-visits?tab=visits&from=2026-12-01&to=2026-12-11&locationFlag=LOCATION_MISMATCH&tierId=t1',
    );
    expect(hrefOf(region('Visit requests'), 'Senior visit requests pending')).toBe(
      '/field/farm-visits?tab=distributor-requests&status=PENDING',
    );
    expect(hrefOf(region('Distributor meetings'), 'Kharif review')).toBe('/engagement/meetings?app=DISTRIBUTOR&period=PAST');
    expect(hrefOf(region('Distributor queries'), 'Replied')).toBe('/support/distributor-queries?status=REPLIED');
    expect(hrefOf(region('Area alerts'), 'Outside Area')).toBe('/monitoring/area-alerts?reviewStatus=NEW&type=OUTSIDE_AREA&tierId=t1');
  });

  it('shows the small map with farmer-count pins and the empty message', async () => {
    renderAt('/dashboard?view=distributors');
    const mapCard = await screen.findByRole('region', { name: 'Distributor map' });
    await waitFor(() => expect(within(mapCard).getByTestId('label')).toHaveTextContent('14'));
    const popup = within(mapCard).getByTestId('popup');
    expect(popup).toHaveTextContent('Patil Agro');
    expect(popup).toHaveTextContent('Role: Super Stockist');
    expect(popup).toHaveTextContent('Farmers: 14');
    expect(within(mapCard).getByRole('link', { name: 'Open map' })).toHaveAttribute('href', '/profiles/distributor-map');
    expect(mapCard).toHaveTextContent('2 without a map pin');
  });

  it('says so when no Distributor has a pin; no map without distributors:list', async () => {
    map.mockResolvedValue({ markers: [], withoutPin: 0 });
    renderAt('/dashboard?view=distributors');
    expect(await screen.findByText('No Distributors with a map pin.')).toBeInTheDocument();
  });

  it('hides the map and the Role filter without their permissions', async () => {
    distributors.mockResolvedValue({ ...distributorData, network: null, verification: null, farmersLinked: null });
    renderAt('/dashboard?view=distributors', ['dashboard:view', 'orders:list']);
    await screen.findByRole('region', { name: 'Product orders' });
    expect(screen.queryByRole('region', { name: 'Distributor map' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Distributor network (role-wise)' })).not.toBeInTheDocument();
    expect(map).not.toHaveBeenCalled();
    expect(tierList).not.toHaveBeenCalled();
  });
});

describe('Officers view', () => {
  it('shows counts with links and no scores or rankings', async () => {
    renderAt('/dashboard?view=officers');
    const tasks = await screen.findByRole('region', { name: "Today's tasks" });
    expect(screen.getByText('Period:')).toHaveTextContent('07 Dec 2026 – 11 Dec 2026');
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(hrefOf(tasks, 'Pending')).toBe('/field/officer-tasks?from=2026-12-11&to=2026-12-11&status=PENDING');
    expect(hrefOf(tasks, 'Completed late')).toBe('/field/officer-tasks?from=2026-12-11&to=2026-12-11&status=COMPLETED_LATE');
    const officersCard = region('Officers');
    expect(hrefOf(officersCard, 'Suspended')).toBe('/profiles/officers?status=SUSPENDED');
    expect(hrefOf(officersCard, 'Field Officer')).toBe('/profiles/officers?designationId=des1');
    expect(hrefOf(officersCard, 'No designation')).toBeNull();
    expect(hrefOf(region('Task completion reports'), 'Awaiting review')).toBe('/field/officer-task-reports?reviewStatus=NOT_REVIEWED');
    const visits = region('Officer visits');
    expect(hrefOf(visits, 'Visits today')).toBe('/field/officer-visits?from=2026-12-11&to=2026-12-11');
    expect(hrefOf(visits, 'Location mismatch')).toBe('/field/officer-visits?from=2026-12-07&to=2026-12-11&locationFlag=LOCATION_MISMATCH');
    expect(hrefOf(visits, 'Assigned visits pending')).toBe('/field/officer-visits?tab=assigned&status=ASSIGNED');
    expect(hrefOf(visits, 'Open farmer enquiries')).toBe('/field/farmer-enquiries?status=OPEN');
    expect(hrefOf(region('Critical farmers'), 'Follow-up pending')).toBe(
      '/field/critical-farmers?priority=HIGH,CRITICAL&followUpStatus=PENDING',
    );
    expect(hrefOf(region('Officer–distributor mapping'), 'Distributors without an officer')).toBe(
      '/field/officer-distributor-mapping?mapped=unmapped',
    );
    expect(hrefOf(region('Weekly distributor reports'), 'Clarification required')).toBe(
      '/field/weekly-reports?status=CLARIFICATION_REQUIRED',
    );
    const recognitions = region('Recent recognitions');
    expect(recognitions).toHaveTextContent('Sunita Jadhav');
    expect(recognitions).toHaveTextContent('Employee of the Month');
    expect(screen.queryByText(/score|rank/i)).not.toBeInTheDocument();
  });

  it('hides null widgets', async () => {
    officers.mockResolvedValue({ ...officerData, recognitions: null, criticalFarmers: null });
    renderAt('/dashboard?view=officers');
    await screen.findByRole('region', { name: "Today's tasks" });
    expect(screen.queryByRole('region', { name: 'Recent recognitions' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Critical farmers' })).not.toBeInTheDocument();
  });
});
