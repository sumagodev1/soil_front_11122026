import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AssignmentOptions, UnassignedFarmer } from '@/api/farmerManagement.api';
import type { DistributorOption, OfficerOption } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const ganesh: UnassignedFarmer = {
  id: 'f1',
  code: 'FRM-000001',
  name: 'Ganesh Jadhav',
  mobile: '9876500002',
  villageId: 'v1',
  villagePath: 'Wagholi, Haveli, Pune, Maharashtra',
  source: 'APP',
  status: 'ACTIVE',
  isNew: true,
  createdAt: '2026-12-01T05:00:00.000Z',
  officer: null,
  distributor: { id: 'd9', code: 'DST-000009', businessName: 'Old Agro', accountStatus: 'SUSPENDED' },
  reasons: ['NO_OFFICER', 'DISTRIBUTOR_INACTIVE'],
};
const ravi: UnassignedFarmer = {
  ...ganesh,
  id: 'f2',
  code: 'FRM-000002',
  name: 'Ravi Patil',
  isNew: false,
  villagePath: 'Kesnand, Haveli, Pune, Maharashtra',
  officer: { id: 'o5', code: 'OFF-000005', name: 'Sunil More', status: 'ACTIVE' },
  distributor: null,
  reasons: ['OFFICER_OUT_OF_AREA', 'NO_DISTRIBUTOR'],
};
const officers: OfficerOption[] = [
  { id: 'o1', code: 'OFF-000001', name: 'Asha Kale', mobile: '9876500010', designation: 'Field Officer' },
  { id: 'o2', code: 'OFF-000002', name: 'Vijay Shinde', mobile: '9876500011', designation: null },
];
const distributorOptions: DistributorOption[] = [
  {
    id: 'd1',
    code: 'DST-000001',
    businessName: 'Pune Division Seeds',
    tierId: 't1',
    tier: { code: 'DSC', name: 'DSC', canAddSubordinates: true, canAddFarmers: false },
    areaIds: [],
  },
  {
    id: 'd2',
    code: 'DST-000002',
    businessName: 'Wagholi Krushi',
    tierId: 't3',
    tier: { code: 'FSC', name: 'Sr. FSC', canAddSubordinates: false, canAddFarmers: true },
    areaIds: ['v1'],
  },
];
const assignmentOptions: AssignmentOptions = {
  village: { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune, Maharashtra' },
  officers: [{ id: 'o9', code: 'OFF-000009', name: 'Meera Pawar', districts: ['Pune'], anyDistrict: false }],
  distributors: [{ id: 'd7', code: 'DST-000007', businessName: 'Haveli Agro', tier: { code: 'FSC', name: 'Sr. FSC' } }],
};

const unassigned = vi.fn();
const options = vi.fn();
const bulkAssign = vi.fn();
const officerOptions = vi.fn();
const distributorOpts = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    unassigned: (...a: unknown[]) => unassigned(...a),
    assignmentOptions: (...a: unknown[]) => options(...a),
    bulkAssign: (...a: unknown[]) => bulkAssign(...a),
  },
}));
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: { options: () => officerOptions() },
  distributorsApi: { options: () => distributorOpts() },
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
const toastSuccess = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: { success: (...a: unknown[]) => toastSuccess(...a), error: vi.fn(), info: vi.fn() },
}));

const { UnassignedFarmersPage } = await import('./UnassignedFarmersPage');
const { BulkAssignModal } = await import('./BulkAssignModal');
const { locationsApi } = await import('@/api/locations.api');
const locationOptions = vi.mocked(locationsApi.options);
const defaultLocations = locationOptions.getMockImplementation()!;

function renderPage() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <UnassignedFarmersPage /> },
      { path: '/profiles/farmers/:id', element: <p>Farmer record page</p> },
    ],
    { initialEntries: ['/'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => unassigned.mock.calls.at(-1)![0] as Record<string, unknown>;

describe('<UnassignedFarmersPage>', () => {
  beforeEach(() => {
    perms = 'all';
    unassigned.mockReset().mockResolvedValue({ data: [ganesh, ravi], meta });
    options.mockReset().mockResolvedValue(assignmentOptions);
    bulkAssign.mockReset().mockResolvedValue({ batchId: 'b1', updated: 2, skipped: 0 });
    officerOptions.mockReset().mockResolvedValue(officers);
    distributorOpts.mockReset().mockResolvedValue(distributorOptions);
    toastSuccess.mockReset();
    locationOptions.mockClear().mockImplementation(defaultLocations);
  });

  it('lists farmers with their reasons, newest first, and sends the filters', async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('Ganesh Jadhav')).toBeInTheDocument();
    expect(unassigned).toHaveBeenCalledWith(
      expect.objectContaining({ missing: 'any', sortBy: 'createdAt', sortOrder: 'desc', page: 1, limit: 20 }),
      expect.anything(),
    );
    const row = screen.getByText('Ganesh Jadhav').closest('tr')!;
    expect(within(row).getByText('No officer')).toBeInTheDocument();
    expect(within(row).getByText('Distributor inactive')).toBeInTheDocument();
    expect(within(row).getByText('New')).toBeInTheDocument();
    expect(within(row).getByText('Suspended')).toBeInTheDocument(); // the distributor's account status
    const other = screen.getByText('Ravi Patil').closest('tr')!;
    expect(within(other).getByText('Officer outside district')).toBeInTheDocument();
    expect(within(other).getByText('No distributor')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Officer missing' }));
    expect(lastQuery()).toMatchObject({ missing: 'officer' });
    expect(screen.getByRole('button', { name: 'Officer missing', pressed: true })).toBeInTheDocument();

    await user.selectOptions(await screen.findByLabelText('State'), 's1');
    expect(lastQuery()).toMatchObject({ locationId: 's1' });
    await user.selectOptions(await screen.findByLabelText('District'), 'di1');
    expect(lastQuery()).toMatchObject({ locationId: 'di1', missing: 'officer' });

    await user.selectOptions(screen.getByLabelText('Source'), 'APP');
    expect(lastQuery()).toMatchObject({ source: 'APP', locationId: 'di1' });

    await user.type(screen.getByLabelText('Search name, mobile or Farmer ID'), 'Ganesh{Enter}');
    expect(lastQuery()).toMatchObject({ search: 'Ganesh', source: 'APP' });

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    const cleared = lastQuery();
    expect(cleared).toMatchObject({ missing: 'any' });
    expect(cleared).not.toHaveProperty('locationId');
    expect(cleared).not.toHaveProperty('source');
    expect(cleared).not.toHaveProperty('search');
  });

  it('bulk assigns the selected farmers and sends officer, distributor and reason', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    expect(screen.getByRole('button', { name: /Bulk assign/ })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Select Ganesh Jadhav' }));
    await user.click(screen.getByRole('checkbox', { name: 'Select Ravi Patil' }));
    expect(screen.getByText('2 selected')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select all on this page' })).toBeChecked();
    await user.click(screen.getByRole('button', { name: /Bulk assign/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Assign 2 farmers' });
    const distributorSelect = await within(dialog).findByLabelText('Distributor');
    // Only tiers that may add farmers are offered.
    expect(within(distributorSelect).queryByRole('option', { name: /Pune Division Seeds/ })).not.toBeInTheDocument();
    expect(options).not.toHaveBeenCalled();

    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    expect(within(dialog).getByText('Choose an officer, a distributor or both')).toBeInTheDocument();
    expect(bulkAssign).not.toHaveBeenCalled();

    await user.selectOptions(within(dialog).getByLabelText('Officer'), 'o1');
    await user.selectOptions(distributorSelect, 'd2');
    await user.type(within(dialog).getByLabelText('Reason'), 'Officer moved to Haveli');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    expect(bulkAssign).toHaveBeenCalledWith({
      farmerIds: ['f1', 'f2'],
      officerId: 'o1',
      distributorId: 'd2',
      reason: 'Officer moved to Haveli',
    });
    expect(toastSuccess).toHaveBeenCalledWith('2 farmers assigned');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('2 selected')).not.toBeInTheDocument();
    expect(unassigned.mock.calls.length).toBeGreaterThan(1); // reloaded
  });

  it('shows which farmers the server refused, by name', async () => {
    bulkAssign.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Some farmers cannot be assigned', [
        { field: 'body.farmerIds.1', message: 'The officer does not cover Kesnand' },
      ]),
    );
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    await user.click(screen.getByRole('checkbox', { name: 'Select all on this page' }));
    await user.click(screen.getByRole('button', { name: /Bulk assign/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign 2 farmers' });
    await user.selectOptions(await within(dialog).findByLabelText('Officer'), 'o2');
    await user.type(within(dialog).getByLabelText('Reason'), 'Cover the new district');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));

    const alert = await within(dialog).findByRole('alert');
    expect(alert).toHaveTextContent('Nothing was changed');
    expect(within(alert).getByText('Ravi Patil (FRM-000002)')).toBeInTheDocument();
    expect(alert).toHaveTextContent('The officer does not cover Kesnand');
    expect(alert).not.toHaveTextContent('Ganesh Jadhav');
    expect(bulkAssign).toHaveBeenCalledWith({ farmerIds: ['f1', 'f2'], officerId: 'o2', reason: 'Cover the new district' });
    expect(screen.getByRole('dialog')).toBeInTheDocument(); // stays open
  });

  it('assigns one farmer from the options that cover its village', async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    await user.click(screen.getByRole('button', { name: 'Actions for Ganesh Jadhav' }));
    await user.click(await screen.findByRole('menuitem', { name: /Assign/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign Ganesh Jadhav' });
    expect(options).toHaveBeenCalledWith('f1');
    expect(officerOptions).not.toHaveBeenCalled();
    expect(distributorOpts).not.toHaveBeenCalled();
    expect(await within(dialog).findByText('Wagholi, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /Haveli Agro \(Sr\. FSC\)/ })).toBeInTheDocument();

    await user.selectOptions(within(dialog).getByLabelText('Officer'), 'o9');
    await user.type(within(dialog).getByLabelText('Reason'), 'Registered with no officer');
    await user.click(within(dialog).getByRole('button', { name: 'Assign' }));
    expect(bulkAssign).toHaveBeenCalledWith({ farmerIds: ['f1'], officerId: 'o9', reason: 'Registered with no officer' });
    expect(toastSuccess).toHaveBeenCalledWith('Ganesh Jadhav assigned');
  });

  it('opens the record on row click with farmers:view', async () => {
    perms = ['farmers:list', 'farmers:view'];
    const user = userEvent.setup();
    const router = renderPage();
    await user.click(await screen.findByText('Ravi Patil'));
    expect(await screen.findByText('Farmer record page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/profiles/farmers/f2');
  });

  it('hides selection, assigning and the record link without the permissions', async () => {
    perms = ['farmers:list'];
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByText('Ravi Patil'));
    expect(screen.queryByText('Farmer record page')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bulk assign/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Actions for Ravi Patil' })).not.toBeInTheDocument();
  });
  it('offers single-row Assign but no selection, Bulk assign or location filter with farmers:edit alone', async () => {
    perms = ['farmers:list', 'farmers:edit'];
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Bulk assign/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Location' })).not.toBeInTheDocument();
    expect(locationOptions).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Actions for Ganesh Jadhav' }));
    await user.click(await screen.findByRole('menuitem', { name: /Assign/ }));
    await screen.findByRole('dialog', { name: 'Assign Ganesh Jadhav' });
    expect(options).toHaveBeenCalledWith('f1');
    expect(officerOptions).not.toHaveBeenCalled();
    expect(distributorOpts).not.toHaveBeenCalled();
  });

  it('offers selection and Bulk assign only with officers:list and distributors:list as well', async () => {
    perms = ['farmers:list', 'farmers:edit', 'officers:list'];
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    expect(screen.queryByRole('button', { name: /Bulk assign/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('BulkAssignModal never fetches a list the user cannot read', async () => {
    perms = ['farmers:edit', 'officers:list'];
    render(<BulkAssignModal farmers={[ganesh, ravi]} onClose={() => undefined} onDone={() => undefined} />);
    const dialog = await screen.findByRole('dialog', { name: 'Assign 2 farmers' });
    expect(await within(dialog).findByRole('option', { name: /Asha Kale/ })).toBeInTheDocument();
    expect(officerOptions).toHaveBeenCalled();
    expect(distributorOpts).not.toHaveBeenCalled();
    expect(within(dialog).getByText(/needs distributors:list/)).toBeInTheDocument();
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('drops a superseded child-options response in the location filter', async () => {
    const pending: Record<string, (v: Awaited<ReturnType<typeof locationsApi.options>>) => void> = {};
    locationOptions.mockImplementation((parentId?: string) => {
      if (parentId === 'root')
        return Promise.resolve([
          { id: 's1', name: 'Maharashtra', level: 'STATE', code: null },
          { id: 's2', name: 'Goa', level: 'STATE', code: null },
        ] as never);
      return new Promise((resolve) => {
        pending[parentId!] = resolve;
      });
    });
    const user = userEvent.setup();
    renderPage();
    await screen.findByText('Ganesh Jadhav');
    const state = await screen.findByLabelText('State');
    await user.selectOptions(state, 's1');
    await user.selectOptions(state, 's2');
    expect(lastQuery()).toMatchObject({ locationId: 's2' });
    await waitFor(() => expect(pending.s1 && pending.s2).toBeTruthy());
    // The newer choice answers first, the older one last.
    await act(async () => pending.s2!([{ id: 'g1', name: 'North Goa', level: 'DISTRICT', code: null }] as never));
    await act(async () => pending.s1!([{ id: 'di1', name: 'Pune', level: 'DISTRICT', code: null }] as never));
    const district = await screen.findByLabelText('District');
    expect(within(district).getByRole('option', { name: 'North Goa' })).toBeInTheDocument();
    expect(within(district).queryByRole('option', { name: 'Pune' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('State')).toHaveValue('s2');
  });
});
