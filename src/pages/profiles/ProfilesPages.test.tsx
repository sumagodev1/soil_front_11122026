import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Distributor, Farmer } from '@/api/profiles.api';
import { ApiError } from '@/api/errors';
import { chooseValue, valueOf } from '@/test/select';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false };
const distributor = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Green Agro',
  ownerName: 'Sunil More',
  mobile: '9876500001',
  email: null,
  gstin: null,
  tierId: 't1',
  tier: { id: 't1', code: 'DSC', name: 'DSC', areaLevel: 'DIVISION', canAddSubordinates: true, canAddFarmers: false },
  parentId: null,
  parent: null,
  officerId: null,
  officer: null,
  areas: [{ id: 'l1', name: 'Pune Division', code: null, level: 'DIVISION', assignedFrom: '2026-01-01' }],
  subordinateCount: 0,
  farmerCount: 0,
  accountStatus: 'PENDING_ACTIVATION',
  verificationStatus: 'NOT_STARTED',
  verificationRemarks: null,
  latitude: null,
  longitude: null,
  statusReason: null,
  loginEnabled: true,
  userId: null,
  user: null,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
} satisfies Distributor;

const farmer = {
  id: 'f1',
  code: 'FRM-000001',
  mobile: '9876500002',
  status: 'ACTIVE',
  statusReason: null,
  loginEnabled: true,
  userId: null,
  user: null,
  createdAt: '2026-12-08T05:00:00.000Z',
  updatedAt: '2026-12-08T05:00:00.000Z',
  deletedAt: null,
  name: 'Ganesh Jadhav',
  firstName: 'Ganesh',
  lastName: 'Jadhav',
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
  isNew: true,
} satisfies Farmer;

/** GET /farmers/:id of the farmer above (same version as the list row). */
const fullRecord = {
  ...farmer,
  photoKey: null,
  whatsappConfirmed: true,
  whatsappConfirmedAt: '2026-12-08T05:00:00.000Z',
  address: 'Near the temple',
  farmAddress: null,
  consentAt: null,
  language: 'mr',
  lastLoginAt: null,
};

const setAccountStatus = vi.fn();
const tree = vi.fn();
const createFarmer = vi.fn();
const updateFarmer = vi.fn();
const listFarmers = vi.fn();
const getFarmer = vi.fn();
const setFarmerStatus = vi.fn();
const exportCsv = vi.fn();
const upload = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: {
    list: vi.fn(async () => ({ data: [distributor], meta })),
    options: vi.fn(async () => []),
    setAccountStatus: (...a: unknown[]) => setAccountStatus(...a),
    tree: () => tree(),
  },
  farmersApi: {
    list: (...a: unknown[]) => listFarmers(...a),
    create: (...a: unknown[]) => createFarmer(...a),
    update: (...a: unknown[]) => updateFarmer(...a),
    setStatus: (...a: unknown[]) => setFarmerStatus(...a),
  },
  officersApi: {
    options: vi.fn(async () => [{ id: 'o1', code: 'OFF-000001', name: 'Asha Kale', mobile: '9876500010', designation: null }]),
  },
}));
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: { get: (...a: unknown[]) => getFarmer(...a), exportCsv: (...a: unknown[]) => exportCsv(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: (...a: unknown[]) => upload(...a),
  filesApi: { url: vi.fn(async () => 'blob:photo'), open: vi.fn() },
}));
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: vi.fn(async () => []) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    options: vi.fn(
      async (parentId: string) =>
        ({
          root: [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }],
          s1: [{ id: 'di1', name: 'Pune', level: 'DISTRICT', code: null }],
          di1: [{ id: 'ta1', name: 'Haveli', level: 'TALUKA', code: null }],
          ta1: [{ id: 'v1', name: 'Wagholi', level: 'VILLAGE', code: null }],
        })[parentId] ?? [],
    ),
  },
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
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { DistributorsPage } = await import('./DistributorsPage');
const { toast } = await import('@/components/feedback/toast');
const { distributorsApi } = await import('@/api/profiles.api');
const distributorOptionsMock = vi.mocked(distributorsApi.options);
const { FarmersPage } = await import('./FarmersPage');
const { DistributorHierarchyPage } = await import('./DistributorHierarchyPage');

function renderPage(page: React.ReactElement, url = '/') {
  const router = createMemoryRouter(
    [
      { path: '/', element: page },
      { path: '/profiles/farmers/:id', element: <p>Farmer record page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastFarmerQuery = () => listFarmers.mock.calls.at(-1)![0] as Record<string, unknown>;

describe('<DistributorsPage>', () => {
  beforeEach(() => setAccountStatus.mockReset().mockResolvedValue({ ...distributor, accountStatus: 'ACTIVE' }));

  it('shows account and profile status separately and activates the account', async () => {
    const user = userEvent.setup();
    renderPage(<DistributorsPage />);
    expect(await screen.findByText('Green Agro')).toBeInTheDocument();
    expect(screen.getByText('SCT Main Company')).toBeInTheDocument();
    expect(screen.getAllByText('Pending Activation').length).toBeGreaterThan(1);
    expect(screen.getByText('Not Started')).toBeInTheDocument();
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    expect(within(actions).queryByRole('button', { name: 'Change parent' })).not.toBeInTheDocument(); // top tier
    // Activation is the Status switch now, not a row action.
    expect(within(actions).queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Activate Green Agro' });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Activate' }));
    expect(setAccountStatus).toHaveBeenCalledWith('d1', 'ACTIVE', undefined);
  });

  it('suspends an active account from the Status switch with a reason; Deactivate stays a row action', async () => {
    vi.mocked(distributorsApi.list).mockResolvedValueOnce({ success: true, data: [{ ...distributor, accountStatus: 'ACTIVE' }], meta });
    setAccountStatus.mockResolvedValue({ ...distributor, accountStatus: 'SUSPENDED', statusReason: 'Unpaid dues' });
    const user = userEvent.setup();
    renderPage(<DistributorsPage />);
    const toggle = await screen.findByRole('switch', { name: 'Suspend Green Agro' });
    expect(toggle).toBeChecked();
    const actions = screen.getByRole('group', { name: 'Actions for Green Agro' });
    expect(within(actions).queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Deactivate' })).toBeInTheDocument();
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await within(dialog).findByText('Give a reason (at least 3 characters).')).toBeInTheDocument();
    expect(setAccountStatus).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Unpaid dues');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(setAccountStatus).toHaveBeenCalledWith('d1', 'SUSPENDED', 'Unpaid dues');
    expect(await screen.findByRole('switch', { name: 'Reactivate Green Agro' })).not.toBeChecked();
  });

  it('reactivates a deactivated account from the Status switch with a reason', async () => {
    vi.mocked(distributorsApi.list).mockResolvedValueOnce({
      success: true,
      data: [{ ...distributor, accountStatus: 'DEACTIVATED' }],
      meta,
    });
    const user = userEvent.setup();
    renderPage(<DistributorsPage />);
    await user.click(await screen.findByRole('switch', { name: 'Reactivate Green Agro' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(/Reason/), 'Dues cleared');
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate' }));
    expect(setAccountStatus).toHaveBeenCalledWith('d1', 'ACTIVE', 'Dues cleared');
  });

  it('shows the status without a switch to admins who cannot change it', async () => {
    perms = ['distributors:list', 'distributors:view'];
    try {
      renderPage(<DistributorsPage />);
      expect(await screen.findByText('Green Agro')).toBeInTheDocument();
      expect(screen.queryByRole('switch')).not.toBeInTheDocument();
      expect(screen.getAllByText('Pending Activation').length).toBeGreaterThan(1);
    } finally {
      perms = 'all';
    }
  });

  it('has no Deleted switch, and ?show=deleted still lists live distributors', async () => {
    const listMock = vi.mocked(distributorsApi.list);
    listMock.mockClear();
    renderPage(<DistributorsPage />, '/?show=deleted');
    expect(await screen.findByText('Green Agro')).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Deleted' })).not.toBeInTheDocument();
    expect(listMock.mock.calls.at(-1)![0]).not.toHaveProperty('deleted');
    expect(listMock.mock.calls.at(-1)![0]).not.toHaveProperty('show');
    const actions = screen.getByRole('group', { name: 'Actions for Green Agro' });
    expect(within(actions).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });
});

describe('<DistributorHierarchyPage>', () => {
  it('shows the tree under the SCT Main Company and expands a branch', async () => {
    const node = (id: string, name: string, parentId: string | null, subs: number) => ({
      id,
      code: id.toUpperCase(),
      businessName: name,
      ownerName: 'O',
      parentId,
      accountStatus: 'ACTIVE',
      verificationStatus: 'APPROVED',
      tier: { id: 't', code: 'T', name: 'Tier', sortOrder: 1 },
      subordinateCount: subs,
      farmerCount: 0,
    });
    tree.mockResolvedValue({ root: 'SCT Vedic Main Company', nodes: [node('a', 'Alpha', null, 1), node('b', 'Beta', 'a', 0)] });
    const user = userEvent.setup();
    renderPage(<DistributorHierarchyPage />);
    expect(await screen.findByText('SCT Vedic Main Company')).toBeInTheDocument();
    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.queryByText('Beta')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Expand Alpha' }));
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Change parent/ })).toBeInTheDocument();
  });
});

describe('<FarmersPage>', () => {
  beforeEach(() => {
    perms = 'all';
    createFarmer.mockReset().mockResolvedValue({});
    updateFarmer.mockReset().mockResolvedValue({});
    listFarmers.mockReset().mockResolvedValue({ data: [farmer], meta });
    getFarmer.mockReset().mockResolvedValue(fullRecord);
    setFarmerStatus.mockReset().mockResolvedValue({ ...farmer, status: 'SUSPENDED', statusReason: 'Moved away' });
    distributorOptionsMock.mockClear();
    vi.mocked(toast.error).mockClear();
    exportCsv.mockReset().mockResolvedValue('Farmer ID,Name\r\nFRM-000001,Ganesh Jadhav\r\n');
    upload.mockReset().mockResolvedValue('fp/2026/photo.jpg');
  });

  it('adds a farmer after choosing the village from State down, with the record fields', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    await user.click(await screen.findByRole('button', { name: /New farmer/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('First name'), 'Ganesh');
    await user.type(within(dialog).getByLabelText('Mobile'), '+91 98765 00002');
    chooseValue(await within(dialog).findByLabelText('State'), 's1');
    chooseValue(await within(dialog).findByLabelText('District'), 'di1');
    chooseValue(await within(dialog).findByLabelText('Taluka'), 'ta1');
    chooseValue(await within(dialog).findByLabelText('Village'), 'v1');
    await user.upload(screen.getByLabelText('Photo (optional)'), new File(['x'], 'ganesh.jpg', { type: 'image/jpeg' }));
    expect(upload).toHaveBeenCalledWith('FARMER_PHOTO', expect.any(File));
    expect(await screen.findByAltText('Photo (optional) preview')).toHaveAttribute('src', 'blob:preview');
    await user.selectOptions(screen.getByLabelText('Mobile is on WhatsApp'), 'yes');
    await user.selectOptions(screen.getByLabelText('App language'), 'mr');
    await user.type(screen.getByLabelText('Address / landmark (optional)'), 'Near the temple');
    await user.type(screen.getByLabelText('Farm address (optional)'), 'Gat 12, Wagholi');
    await user.click(screen.getByRole('button', { name: 'Add farmer' }));
    expect(createFarmer).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Ganesh',
        mobile: '9876500002',
        villageId: 'v1',
        photoKey: 'fp/2026/photo.jpg',
        whatsappConfirmed: true,
        language: 'mr',
        address: 'Near the temple',
        farmAddress: 'Gat 12, Wagholi',
      }),
    );
  });

  it('after adding a farmer, reloads page 1 newest first so the new farmer shows at the top', async () => {
    const user = userEvent.setup();
    renderPage(<FarmersPage />, '/?page=2&sortBy=firstName&sortOrder=asc');
    await screen.findByText('Ganesh Jadhav');
    expect(lastFarmerQuery()).toMatchObject({ page: 2, sortBy: 'firstName', sortOrder: 'asc' });
    await user.click(screen.getByRole('button', { name: /New farmer/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('First name'), 'Ganesh');
    await user.type(within(dialog).getByLabelText('Mobile'), '9876500002');
    chooseValue(await within(dialog).findByLabelText('State'), 's1');
    chooseValue(await within(dialog).findByLabelText('District'), 'di1');
    chooseValue(await within(dialog).findByLabelText('Taluka'), 'ta1');
    chooseValue(await within(dialog).findByLabelText('Village'), 'v1');
    const before = listFarmers.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Add farmer' }));
    expect(createFarmer).toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(listFarmers.mock.calls.length).toBeGreaterThan(before);
      expect(lastFarmerQuery()).toMatchObject({ page: 1, sortBy: 'createdAt', sortOrder: 'desc' });
    });
  });

  it('edits only the record fields that changed, after loading the full record', async () => {
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    await user.click(within(actions).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    expect(getFarmer).toHaveBeenCalledWith('f1');
    await vi.waitFor(() => expect(within(dialog).getByLabelText('Address / landmark (optional)')).toHaveValue('Near the temple'));
    expect(within(dialog).getByLabelText('App language')).toHaveValue('mr');
    await user.selectOptions(within(dialog).getByLabelText('Mobile is on WhatsApp'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const body = updateFarmer.mock.calls[0]![1] as Record<string, unknown>;
    expect(updateFarmer).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({ whatsappConfirmed: false, firstName: 'Ganesh', expectedUpdatedAt: farmer.updatedAt }),
    );
    expect(body).not.toHaveProperty('address');
    expect(body).not.toHaveProperty('language');
    // Untouched Officer / Distributor are not re-sent, so a reassignment made meanwhile is not undone.
    expect(body).not.toHaveProperty('officerId');
    expect(body).not.toHaveProperty('distributorId');
  });

  it('sends a changed officer and uses the record version when it is newer than the list row', async () => {
    getFarmer.mockResolvedValue({ ...fullRecord, firstName: 'Ganu', updatedAt: '2026-12-08T06:00:00.000Z' });
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    await user.click(within(actions).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(within(dialog).getByLabelText('First name')).toHaveValue('Ganu'));
    chooseValue(within(dialog).getByLabelText('SCT officer (optional)'), 'o1');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(updateFarmer).toHaveBeenCalledWith(
      'f1',
      expect.objectContaining({ officerId: 'o1', firstName: 'Ganu', expectedUpdatedAt: '2026-12-08T06:00:00.000Z' }),
    );
    expect(updateFarmer.mock.calls[0]![1]).not.toHaveProperty('distributorId');
  });

  it('a 409 that is not a stale copy (mobile taken) keeps the edits and offers no Reload', async () => {
    const message = 'Mobile 9876543210 already belongs to Farmer FRM-000009';
    updateFarmer.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', message));
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    await user.click(within(actions).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(within(dialog).getByLabelText('Address / landmark (optional)')).toHaveValue('Near the temple'));
    const first = within(dialog).getByLabelText('First name');
    await user.clear(first);
    await user.type(first, 'Ganpat');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('First name')).toHaveValue('Ganpat');
  });

  it('shows the 409 when the farmer changed meanwhile, and Reload refetches it and resets the form', async () => {
    const message = 'This farmer was changed by someone else. Reload and try again.';
    updateFarmer.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', message));
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    await user.click(within(actions).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    await vi.waitFor(() => expect(within(dialog).getByLabelText('Address / landmark (optional)')).toHaveValue('Near the temple'));
    const first = within(dialog).getByLabelText('First name');
    await user.clear(first);
    await user.type(first, 'Ganpat');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(updateFarmer.mock.calls[0]![1]).toMatchObject({ expectedUpdatedAt: farmer.updatedAt });

    // Someone else changed the officer and the address.
    getFarmer.mockResolvedValue({
      ...fullRecord,
      officerId: 'o1',
      officer: { id: 'o1', code: 'OFF-000001', name: 'Asha Kale' },
      address: 'Behind the school',
      updatedAt: '2026-12-08T07:00:00.000Z',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await vi.waitFor(() => expect(within(dialog).getByLabelText('Address / landmark (optional)')).toHaveValue('Behind the school'));
    expect(getFarmer).toHaveBeenCalledTimes(2);
    expect(within(dialog).getByLabelText('First name')).toHaveValue('Ganesh');
    expect(valueOf(within(dialog).getByLabelText('SCT officer (optional)'))).toBe('o1');
    expect(within(dialog).queryByText(message)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const body = updateFarmer.mock.calls[1]![1] as Record<string, unknown>;
    expect(body).toMatchObject({ firstName: 'Ganesh', expectedUpdatedAt: '2026-12-08T07:00:00.000Z' });
    expect(body).not.toHaveProperty('officerId');
  });

  it('filters by any location level and by distributor (incl. None) with locations:list and distributors:list', async () => {
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    await screen.findByText('Ganesh Jadhav');
    const location = screen.getByRole('group', { name: 'Location' });
    chooseValue(await within(location).findByLabelText('State'), 's1');
    chooseValue(await within(location).findByLabelText('District'), 'di1');
    expect(lastFarmerQuery()).toMatchObject({ locationId: 'di1' });
    chooseValue(await within(location).findByLabelText('Taluka'), 'ta1');
    expect(lastFarmerQuery()).toMatchObject({ locationId: 'ta1' });
    chooseValue(await within(location).findByLabelText('Village'), 'v1');
    expect(lastFarmerQuery()).toMatchObject({ locationId: 'v1' });
    chooseValue(screen.getByLabelText('Distributor'), 'none');
    expect(lastFarmerQuery()).toMatchObject({ locationId: 'v1', distributorId: 'none' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(lastFarmerQuery()).not.toHaveProperty('locationId');
    expect(lastFarmerQuery()).not.toHaveProperty('distributorId');
    expect(valueOf(within(screen.getByRole('group', { name: 'Location' })).getByLabelText('State'))).toBe('');
  });

  it('hides the location and distributor filters without locations:list and distributors:list', async () => {
    perms = ['farmers:list'];
    renderPage(<FarmersPage />);
    await screen.findByText('Ganesh Jadhav');
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Distributor')).not.toBeInTheDocument();
    expect(distributorOptionsMock).not.toHaveBeenCalled();
  });

  it('filters by officer None, New only and registration dates, and shows the New badge', async () => {
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(within(row).getByText('New')).toBeInTheDocument();

    chooseValue(screen.getByLabelText('Officer'), 'none');
    expect(lastFarmerQuery()).toMatchObject({ officerId: 'none' });
    await user.click(screen.getByRole('checkbox', { name: 'New only' }));
    expect(lastFarmerQuery()).toMatchObject({ officerId: 'none', isNew: 'true' });
    fireEvent.change(screen.getByLabelText('Registered from'), { target: { value: '2026-12-01' } });
    fireEvent.change(screen.getByLabelText('Registered to'), { target: { value: '2026-12-09' } });
    await vi.waitFor(() =>
      expect(lastFarmerQuery()).toMatchObject({
        officerId: 'none',
        isNew: 'true',
        registeredFrom: '2026-12-01',
        registeredTo: '2026-12-09',
      }),
    );
    await user.click(screen.getByRole('checkbox', { name: 'New only' }));
    expect(lastFarmerQuery()).not.toHaveProperty('isNew');
  });

  it('exports the filtered list as a CSV file with farmers:export', async () => {
    const createUrl = vi.fn((_b: Blob) => 'blob:csv');
    URL.createObjectURL = createUrl as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    await screen.findByText('Ganesh Jadhav');
    chooseValue(screen.getByLabelText('Officer'), 'none');
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    expect(exportCsv).toHaveBeenCalledWith(expect.objectContaining({ officerId: 'none', sortBy: 'createdAt', sortOrder: 'desc' }));
    expect(exportCsv.mock.calls[0]![0]).not.toHaveProperty('page');
    expect(createUrl).toHaveBeenCalledTimes(1);
    const blob = createUrl.mock.calls[0]![0];
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('text/csv;charset=utf-8');
    expect(await blob.text()).toContain('FRM-000001,Ganesh Jadhav');
    expect(click).toHaveBeenCalled();
    click.mockRestore();
  });

  it('shows the server message when the export fails', async () => {
    exportCsv.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Missing permission: farmers:export'));
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    await screen.findByText('Ganesh Jadhav');
    await user.click(screen.getByRole('button', { name: /Export CSV/ }));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalledWith('Export failed: Missing permission: farmers:export'));
  });

  it('opens the farmer record on row click with farmers:view', async () => {
    const user = userEvent.setup();
    const router = renderPage(<FarmersPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    expect(await screen.findByText('Farmer record page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profiles/farmers/f1');
  });

  it('has no Export CSV and no record link without those permissions', async () => {
    perms = ['farmers:list', 'farmers:edit'];
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    await user.click(await screen.findByText('Ganesh Jadhav'));
    expect(screen.queryByText('Farmer record page')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export CSV/ })).not.toBeInTheDocument();
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    expect(within(actions).getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Open record' })).not.toBeInTheDocument();
  });

  it('suspends with a reason from the Status switch; Suspend / Reactivate are no longer row actions', async () => {
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(within(row).getByText('Active')).toBeInTheDocument();
    const actions = within(row).getByRole('group', { name: 'Actions for Ganesh Jadhav' });
    expect(within(actions).queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Turn login off' })).toBeInTheDocument();
    const toggle = within(row).getByRole('switch', { name: 'Suspend Ganesh Jadhav' });
    expect(toggle).toHaveAttribute('aria-checked', 'true');
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('The farmer stays on record with the same Farmer ID.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await within(dialog).findByText('Give a reason (at least 3 characters).')).toBeInTheDocument();
    expect(setFarmerStatus).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText(/Reason/), 'Moved away');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(setFarmerStatus).toHaveBeenCalledWith('f1', { status: 'SUSPENDED', reason: 'Moved away' });
    expect(await within(row).findByRole('switch', { name: 'Reactivate Ganesh Jadhav' })).toHaveAttribute('aria-checked', 'false');
  });

  it('reactivates a suspended farmer from the Status switch', async () => {
    listFarmers.mockResolvedValue({ data: [{ ...farmer, status: 'SUSPENDED', statusReason: 'Moved away' }], meta });
    setFarmerStatus.mockResolvedValue({ ...farmer, status: 'ACTIVE' });
    const user = userEvent.setup();
    renderPage(<FarmersPage />);
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(within(row).getByText('Suspended')).toHaveAttribute('title', 'Moved away');
    await user.click(within(row).getByRole('switch', { name: 'Reactivate Ganesh Jadhav' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Mark the farmer active again.')).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/Reason/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate' }));
    expect(setFarmerStatus).toHaveBeenCalledWith('f1', { status: 'ACTIVE' });
    expect(await within(row).findByRole('switch', { name: 'Suspend Ganesh Jadhav' })).toHaveAttribute('aria-checked', 'true');
  });

  it('shows the status without a switch without farmers:edit', async () => {
    perms = ['farmers:list'];
    renderPage(<FarmersPage />);
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(within(row).getByText('Active')).toBeInTheDocument();
    expect(within(row).queryByRole('switch')).not.toBeInTheDocument();
  });

  it('disables the Status switch for a farmer that is neither active nor suspended', async () => {
    listFarmers.mockResolvedValue({ data: [{ ...farmer, status: 'DEACTIVATED' }], meta });
    renderPage(<FarmersPage />);
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(within(row).getByRole('switch', { name: 'Reactivate Ganesh Jadhav' })).toBeDisabled();
  });

  it('has no Deleted switch, and ?show=deleted still lists the live farmers', async () => {
    renderPage(<FarmersPage />, '/?show=deleted');
    const row = (await screen.findByText('Ganesh Jadhav')).closest('tr')!;
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(lastFarmerQuery()).not.toHaveProperty('deleted');
    expect(lastFarmerQuery()).not.toHaveProperty('show');
    expect(within(row).getByRole('switch', { name: 'Suspend Ganesh Jadhav' })).toBeInTheDocument();
    const actions = within(row).getByRole('group', { name: 'Actions for Ganesh Jadhav' });
    expect(within(actions).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /New farmer/ })).toBeInTheDocument();
  });

  it('offers Open record in the row menu with farmers:view', async () => {
    perms = ['farmers:list', 'farmers:view'];
    const user = userEvent.setup();
    const router = renderPage(<FarmersPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Ganesh Jadhav' });
    await user.click(within(actions).getByRole('button', { name: 'Open record' }));
    expect(router.state.location.pathname).toBe('/profiles/farmers/f1');
  });
});

describe('farmerManagementApi.exportCsv', () => {
  it('returns the CSV text and still parses JSON error bodies (no responseType text)', async () => {
    const { http } = await import('@/api/client');
    const { farmerManagementApi: real } = await vi.importActual<typeof import('@/api/farmerManagement.api')>('@/api/farmerManagement.api');
    const { AxiosError } = await import('axios');
    const seen: { responseType?: string; params?: unknown }[] = [];
    const csv = '﻿Farmer ID,Name\r\nFRM-000001,Ganesh Jadhav\r\n';
    let fail = false;
    const adapter = async (cfg: import('axios').InternalAxiosRequestConfig) => {
      seen.push({ responseType: cfg.responseType, params: cfg.params });
      const response = {
        data: fail
          ? JSON.stringify({ success: false, error: { code: 'VALIDATION_ERROR', message: 'registeredFrom is after registeredTo' } })
          : csv,
        status: fail ? 422 : 200,
        statusText: '',
        headers: { 'content-type': fail ? 'application/json' : 'text/csv' },
        config: cfg,
      };
      if (fail) throw new AxiosError('fail', 'ERR_BAD_REQUEST', cfg, null, response);
      return response;
    };
    const before = http.defaults.adapter;
    http.defaults.adapter = adapter;
    try {
      expect(await real.exportCsv({ officerId: 'none' })).toBe(csv);
      expect(seen[0]).toMatchObject({ params: { officerId: 'none', format: 'csv' } });
      expect(seen[0]!.responseType).toBeUndefined();
      fail = true;
      await expect(real.exportCsv({})).rejects.toMatchObject({
        status: 422,
        code: 'VALIDATION_ERROR',
        message: 'registeredFrom is after registeredTo',
      });
    } finally {
      http.defaults.adapter = before;
    }
  });
});
