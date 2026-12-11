import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import type { MapMarker } from '@/api/profiles.api';

// Leaflet needs a real browser: plain stand-ins that render the markers, their labels and popups.
vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => <div data-testid="map">{children}</div>,
  TileLayer: () => null,
  CircleMarker: ({ children, pathOptions }: { children: ReactNode; pathOptions: { fillColor: string } }) => (
    <div data-testid="marker" data-color={pathOptions.fillColor}>
      {children}
    </div>
  ),
  Tooltip: ({ children }: { children: ReactNode }) => <span data-testid="label">{children}</span>,
  Popup: ({ children }: { children: ReactNode }) => <div data-testid="popup">{children}</div>,
}));
vi.mock('leaflet/dist/leaflet.css', () => ({}));

const markerA: MapMarker = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Patil Agro',
  accountStatus: 'ACTIVE',
  latitude: 18.5,
  longitude: 73.9,
  tier: { id: 't2', code: 'DEALER', name: 'Dealer' },
  farmerCount: 14,
  ownerName: 'Ramesh Patil',
  mobile: '9876500010',
  verificationStatus: 'APPROVED',
  areas: [
    { id: 'l3', name: 'Wagholi', level: 'VILLAGE' },
    { id: 'l1', name: 'Pune', level: 'DISTRICT' },
    { id: 'l2', name: 'Haveli', level: 'TALUKA' },
  ],
} as MapMarker;
const markerB: MapMarker = {
  ...markerA,
  id: 'd2',
  code: 'DST-000002',
  businessName: 'Shinde Krushi',
  accountStatus: 'SUSPENDED',
  tier: { id: 't1', code: 'SUPER', name: 'Super Stockist' },
  farmerCount: 0,
  ownerName: 'Vijay Shinde',
  verificationStatus: 'PENDING_VERIFICATION',
  areas: [],
} as MapMarker;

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
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));

const { DistributorMapPage } = await import('./DistributorMapPage');

const renderPage = () =>
  render(
    <MemoryRouter>
      <DistributorMapPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  perms = 'all';
  map.mockReset().mockResolvedValue({ markers: [markerA, markerB], withoutPin: 3 });
  tierList.mockReset().mockResolvedValue([
    { id: 't1', code: 'SUPER', name: 'Super Stockist', sortOrder: 1 },
    { id: 't2', code: 'DEALER', name: 'Dealer', sortOrder: 2 },
    { id: 't3', code: 'SUB', name: 'Sub Dealer', sortOrder: 3 },
  ]);
  locationOptions
    .mockReset()
    .mockImplementation(async (parent: string) =>
      parent === 'root' ? [{ id: 's1', name: 'Maharashtra', level: 'STATE' }] : [{ id: 'dv1', name: 'Pune Division', level: 'DIVISION' }],
    );
});

describe('<DistributorMapPage>', () => {
  it('colours the pins by role in tier order, labels them with the farmer count and fills the popup', async () => {
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
    expect(map).toHaveBeenCalledWith({});
    expect(screen.getByText('2 on the map · 3 without a pin')).toBeInTheDocument();
    const [a, b] = screen.getAllByTestId('marker') as [HTMLElement, HTMLElement];
    // Tier order (sortOrder): Super Stockist first colour, Dealer second.
    await waitFor(() => expect(b).toHaveAttribute('data-color', '#1d4ed8'));
    expect(a).toHaveAttribute('data-color', '#15803d');
    expect(within(a).getByTestId('label')).toHaveTextContent('14');
    expect(within(b).getByTestId('label')).toHaveTextContent('0');

    const legend = screen.getByRole('list', { name: 'Legend' });
    expect(within(legend).getByText('Super Stockist')).toBeInTheDocument();
    expect(within(legend).getByText('Dealer')).toBeInTheDocument();
    // Only tiers on the map are listed.
    expect(within(legend).queryByText('Sub Dealer')).not.toBeInTheDocument();

    const popup = within(a).getByTestId('popup');
    expect(within(popup).getByText('Patil Agro')).toBeInTheDocument();
    expect(popup).toHaveTextContent('Ramesh Patil · DST-000001');
    expect(popup).toHaveTextContent('Role: Dealer');
    expect(within(popup).getByRole('link', { name: '9876500010' })).toHaveAttribute('href', 'tel:+919876500010');
    expect(popup).toHaveTextContent('Account: Active · Verification: Approved');
    expect(popup).toHaveTextContent('Farmers: 14');
    expect(popup).toHaveTextContent('Assigned areas: Pune (District), Haveli (Taluka), Wagholi (Village)');
    expect(within(popup).getByRole('link', { name: 'View Profile' })).toHaveAttribute('href', '/profiles/distributors?search=DST-000001');
    const other = within(b).getByTestId('popup');
    expect(other).toHaveTextContent('Account: Suspended · Verification: Pending Verification');
    expect(other).toHaveTextContent('Assigned areas: None');
  });

  it('filters by role, account status and a location of any level; Clear resets them', async () => {
    const user = userEvent.setup();
    renderPage();
    await waitFor(() => expect(within(screen.getByLabelText('Role')).getByRole('option', { name: 'Dealer' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText('Role'), 't2');
    expect(map).toHaveBeenLastCalledWith({ tierId: 't2' });
    await user.selectOptions(screen.getByLabelText('Account status'), 'ACTIVE');
    expect(map).toHaveBeenLastCalledWith({ tierId: 't2', status: 'ACTIVE' });
    const location = screen.getByRole('group', { name: 'Location' });
    await waitFor(() => expect(within(location).getByRole('option', { name: 'Maharashtra' })).toBeInTheDocument());
    await user.selectOptions(within(location).getAllByRole('combobox')[0]!, 's1');
    expect(map).toHaveBeenLastCalledWith({ tierId: 't2', status: 'ACTIVE', locationId: 's1' });
    await waitFor(() => expect(within(location).getByRole('option', { name: 'Pune Division' })).toBeInTheDocument());
    await user.selectOptions(within(location).getAllByRole('combobox')[1]!, 'dv1');
    expect(map).toHaveBeenLastCalledWith({ tierId: 't2', status: 'ACTIVE', locationId: 'dv1' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(map).toHaveBeenLastCalledWith({});
  });

  it('without tiers:list / locations:list: no role or location filter, colours by the tiers on the map', async () => {
    perms = ['distributors:list'];
    renderPage();
    await waitFor(() => expect(screen.getAllByTestId('marker')).toHaveLength(2));
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(tierList).not.toHaveBeenCalled();
    expect(locationOptions).not.toHaveBeenCalled();
    const [a, b] = screen.getAllByTestId('marker') as [HTMLElement, HTMLElement];
    // By tier code: DEALER before SUPER.
    expect(a).toHaveAttribute('data-color', '#1d4ed8');
    expect(b).toHaveAttribute('data-color', '#15803d');
  });
});
