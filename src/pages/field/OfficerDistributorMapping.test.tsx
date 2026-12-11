import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { MappingHistoryRow, MappingOfficer, MappingRow } from '@/api/officerMapping.api';
import type { Officer, OfficerActivity } from '@/api/profiles.api';

const meta = (total: number) => ({ page: 1, limit: 20, total, totalPages: 1 });
const officers: MappingOfficer[] = [
  {
    id: 'o1',
    code: 'OFF-000001',
    name: 'Ravi Patil',
    mobile: '9876500001',
    designation: { id: 'g1', name: 'Field Officer' },
    districts: [{ id: 'dt1', name: 'Pune' }],
    distributorCount: 2,
  },
  {
    id: 'o2',
    code: 'OFF-000002',
    name: 'Sunita Jadhav',
    mobile: '9876500002',
    designation: null,
    districts: [],
    distributorCount: 1,
  },
];
const ref = (o: MappingOfficer) => ({ id: o.id, code: o.code, name: o.name, status: 'ACTIVE' as const });
const row = (
  id: string,
  name: string,
  code: string,
  officer: MappingOfficer | null,
  accountStatus: MappingRow['distributor']['accountStatus'] = 'ACTIVE',
): MappingRow => ({
  distributor: {
    id,
    code,
    businessName: name,
    ownerName: `${name} owner`,
    tier: { id: 't1', name: 'Sr. FSC' },
    mobile: '9876500020',
    accountStatus,
    areaLabel: 'Wagholi',
  },
  officer: officer ? ref(officer) : null,
  mappedAt: officer ? '2026-12-01T05:00:00.000Z' : null,
  mappedBy: officer ? { id: 'u1', name: 'Super Admin' } : null,
});
const mine = row('d1', 'Wagholi Krushi', 'DST-000001', officers[0]!);
const mineSuspended = row('d2', 'Old Agro', 'DST-000002', officers[0]!, 'SUSPENDED');
const unmapped = row('d3', 'Lonikand Seeds', 'DST-000003', null);
const others = row('d4', 'Haveli Agro', 'DST-000004', officers[1]!);
const history: MappingHistoryRow[] = [
  {
    id: 'h1',
    distributor: { id: 'd4', code: 'DST-000004', businessName: 'Haveli Agro' },
    action: 'MOVED',
    fromOfficer: ref(officers[0]!),
    toOfficer: ref(officers[1]!),
    source: 'OFFICER_DEACTIVATION',
    by: { id: 'u1', name: 'Super Admin' },
    reason: 'Officer left',
    at: '2026-12-05T05:00:00.000Z',
  },
];

const api = { officers: vi.fn(), list: vi.fn(), save: vi.fn(), remove: vi.fn(), history: vi.fn() };
vi.mock('@/api/officerMapping.api', async (orig) => ({
  ...(await orig<typeof import('@/api/officerMapping.api')>()),
  officerMappingApi: {
    officers: () => api.officers(),
    list: (...a: unknown[]) => api.list(...a),
    save: (...a: unknown[]) => api.save(...a),
    remove: (...a: unknown[]) => api.remove(...a),
    history: (...a: unknown[]) => api.history(...a),
  },
}));
const tierList = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: (...a: unknown[]) => tierList(...a) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => [{ id: 's1', name: 'Maharashtra', level: 'STATE', code: null }]) },
}));
const activity = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { list: vi.fn(async () => ({ data: [], meta: meta(0) })) },
  officerExtrasApi: { activity: (...a: unknown[]) => activity(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: vi.fn(async () => undefined) },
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

const { OfficerDistributorMappingPage } = await import('./OfficerDistributorMappingPage');
const { OfficerActivityModal } = await import('@/pages/profiles/OfficerPanels');

function renderAt(url = '/field/officer-distributor-mapping') {
  const router = createMemoryRouter(
    [
      { path: '/field/officer-distributor-mapping', element: <OfficerDistributorMappingPage /> },
      {
        path: '/officers',
        element: (
          <OfficerActivityModal officer={{ id: 'o1', code: 'OFF-000001', name: 'Ravi Patil' } as Officer} onClose={() => undefined} />
        ),
      },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
/** List calls of the left panel (with officerId) and the right one (without). */
const assignedCalls = () => api.list.mock.calls.filter((c) => (c[0] as Record<string, unknown>).officerId);
const searchCalls = () => api.list.mock.calls.filter((c) => !(c[0] as Record<string, unknown>).officerId);
const panel = (name: string) => screen.getByRole('region', { name });

beforeEach(() => {
  perms = 'all';
  for (const fn of Object.values(api)) fn.mockReset();
  api.officers.mockResolvedValue(officers);
  api.list.mockImplementation(async (q: Record<string, unknown>) =>
    q.officerId === 'o1' ? { data: [mine, mineSuspended], meta: meta(2) } : { data: [mine, unmapped, others], meta: meta(3) },
  );
  api.save.mockResolvedValue({ assigned: 1, moved: 1, removed: 1, unchanged: 0 });
  api.remove.mockResolvedValue({ distributorId: 'd1', removed: true });
  api.history.mockResolvedValue({ data: history, meta: meta(1) });
  tierList.mockReset().mockResolvedValue([
    { id: 't1', name: 'Sr. FSC', isActive: true },
    { id: 't2', name: 'Old role', isActive: false },
  ]);
  activity.mockReset();
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<OfficerDistributorMappingPage>', () => {
  it('asks for an officer first; ?officerId= preselects it and loads both lists', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    expect(await screen.findByText('Choose an officer to see and change their distributors.')).toBeInTheDocument();
    expect(api.list).not.toHaveBeenCalled();
    const select = screen.getByLabelText('Officer');
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: 'Ravi Patil (OFF-000001) · 2 distributors' })).toBeInTheDocument(),
    );
    expect(within(select).getByRole('option', { name: 'Sunita Jadhav (OFF-000002) · 1 distributor' })).toBeInTheDocument();
    await user.selectOptions(select, 'o1');
    expect(router.state.location.search).toBe('?officerId=o1');

    const left = await screen.findByRole('region', { name: 'Assigned to this officer' });
    expect(await within(left).findByText('Wagholi Krushi')).toBeInTheDocument();
    expect(within(left).getByText('Suspended')).toBeInTheDocument();
    expect(within(left).getByText('Assigned to this officer (2)')).toBeInTheDocument();
    expect(assignedCalls()[0]![0]).toMatchObject({ officerId: 'o1', accountStatus: 'ALL', sortBy: 'businessName', sortOrder: 'asc' });
    expect(searchCalls()[0]![0]).not.toHaveProperty('accountStatus');
    const right = panel('Find distributors');
    const otherRow = (await within(right).findByText('Haveli Agro')).closest('tr')!;
    expect(within(otherRow).getByText('Current: Sunita Jadhav (OFF-000002)')).toBeInTheDocument();
    const mineRow = within(right).getByText('Wagholi Krushi').closest('tr')!;
    expect(within(mineRow).getByText('Assigned to Ravi Patil')).toBeInTheDocument();
    expect(within(mineRow).getByRole('checkbox', { name: 'Add Wagholi Krushi' })).toBeDisabled();
    expect(within(right).getByText('Not assigned')).toBeInTheDocument();
    expect(screen.getByText(/Field Officer · Pune · 9876500001/)).toBeInTheDocument();
  });

  it('leaves the mobile out of the officer line when the server does not send one', async () => {
    api.officers.mockResolvedValue([{ ...officers[0]!, mobile: undefined as unknown as string }, officers[1]!]);
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    expect(await screen.findByText('Field Officer · Pune')).toBeInTheDocument();
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it('filters the distributor search by text, role, mapping and location', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    const right = await screen.findByRole('region', { name: 'Find distributors' });
    await within(right).findByText('Haveli Agro');
    await waitFor(() => expect(within(within(right).getByLabelText('Role')).getByRole('option', { name: 'Sr. FSC' })).toBeInTheDocument());
    expect(within(within(right).getByLabelText('Role')).queryByRole('option', { name: 'Old role' })).not.toBeInTheDocument();
    await user.selectOptions(within(right).getByLabelText('Role'), 't1');
    await waitFor(() => expect(searchCalls().at(-1)![0]).toMatchObject({ tierId: 't1' }));
    await user.selectOptions(within(right).getByLabelText('Mapping'), 'unmapped');
    await waitFor(() => expect(searchCalls().at(-1)![0]).toMatchObject({ tierId: 't1', mapped: 'unmapped' }));
    await user.type(within(right).getByLabelText('Search name, code or mobile'), 'Loni{Enter}');
    await waitFor(() => expect(searchCalls().at(-1)![0]).toMatchObject({ search: 'Loni', mapped: 'unmapped' }));
    await user.selectOptions(await within(right).findByLabelText('State'), 's1');
    await waitFor(() => expect(searchCalls().at(-1)![0]).toMatchObject({ locationId: 's1' }));
    await user.click(within(right).getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => {
      const q = searchCalls().at(-1)![0] as Record<string, unknown>;
      for (const k of ['tierId', 'mapped', 'search', 'locationId']) expect(q).not.toHaveProperty(k);
    });
  });

  it('Save Changes: a move needs a confirmation, then the save is resent with confirmMoves', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    const right = await screen.findByRole('region', { name: 'Find distributors' });
    await within(right).findByText('Haveli Agro');
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await user.click(within(right).getByRole('checkbox', { name: 'Add Lonikand Seeds' }));
    await user.click(within(right).getByRole('checkbox', { name: 'Add Haveli Agro' }));
    const left = panel('Assigned to this officer');
    await user.click(within(left).getByRole('checkbox', { name: 'Remove Old Agro' }));

    const pending = panel('Pending changes');
    expect(within(pending).getByText(/to add \(1 moved from another officer\)/)).toBeInTheDocument();
    const changes = within(pending).getByRole('list', { name: 'Changes to save' });
    expect(within(changes).getByText('Add Lonikand Seeds')).toBeInTheDocument();
    expect(within(changes).getByText('Add Haveli Agro (from Sunita Jadhav)')).toBeInTheDocument();
    expect(within(changes).getByText('Remove Old Agro')).toBeInTheDocument();

    api.save.mockRejectedValueOnce(
      new ApiError(409, 'MOVE_CONFIRMATION_REQUIRED', 'Some distributors are already assigned to another officer.', [
        { field: 'assign.1', message: 'Haveli Agro is already assigned to Sunita Jadhav. Move to Ravi Patil?' },
      ]),
    );
    await user.click(within(pending).getByRole('button', { name: 'Save changes' }));
    expect(api.save).toHaveBeenCalledWith({ officerId: 'o1', assign: ['d3', 'd4'], remove: ['d2'] });
    const confirm = await screen.findByRole('dialog', { name: 'Move distributors to this officer?' });
    expect(within(confirm).getByText('Haveli Agro is already assigned to Sunita Jadhav. Move to Ravi Patil?')).toBeInTheDocument();
    const officerCalls = api.officers.mock.calls.length;
    const listCalls = api.list.mock.calls.length;
    await user.click(within(confirm).getByRole('button', { name: 'Move and save' }));
    expect(api.save).toHaveBeenLastCalledWith({ officerId: 'o1', assign: ['d3', 'd4'], remove: ['d2'], confirmMoves: true });
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Mapping saved: 1 assigned · 1 moved · 1 removed.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(panel('Pending changes')).getByText(/No changes yet/)).toBeInTheDocument();
    // Both lists and the officer counts reload.
    await waitFor(() => expect(api.list.mock.calls.length).toBe(listCalls + 2));
    expect(api.officers.mock.calls.length).toBe(officerCalls + 1);
  });

  it('a failed save shows the server message and its details; a stale save offers Reload; undo a pending change', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    const right = await screen.findByRole('region', { name: 'Find distributors' });
    await within(right).findByText('Haveli Agro');
    await user.click(within(right).getByRole('checkbox', { name: 'Add Lonikand Seeds' }));
    await user.click(within(right).getByRole('checkbox', { name: 'Add Haveli Agro' }));
    await user.click(screen.getByRole('button', { name: 'Undo change for Haveli Agro' }));
    expect(within(right).getByRole('checkbox', { name: 'Add Haveli Agro' })).not.toBeChecked();

    api.save.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Invalid input', [
        { field: 'body.assign.0', message: 'DST-000003 is not an active distributor.' },
      ]),
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(api.save).toHaveBeenCalledWith({ officerId: 'o1', assign: ['d3'], remove: [] });
    expect(await screen.findByText('DST-000003 is not an active distributor.')).toBeInTheDocument();

    api.save.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'Mappings changed while you were editing. Reload and try again.'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Mappings changed while you were editing. Reload and try again.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    expect(within(panel('Pending changes')).getByText(/No changes yet/)).toBeInTheDocument();
  });

  it('Remove now asks first, then removes the one distributor', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    const left = await screen.findByRole('region', { name: 'Assigned to this officer' });
    await user.click(await within(left).findByRole('button', { name: 'Remove Wagholi Krushi now' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove distributor?' });
    expect(within(confirm).getByText('Remove Wagholi Krushi (DST-000001) from Ravi Patil? The officer is notified.')).toBeInTheDocument();
    api.remove.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This distributor is not assigned to an officer.'));
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    expect(await within(confirm).findByText('This distributor is not assigned to an officer.')).toBeInTheDocument();
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    expect(api.remove).toHaveBeenLastCalledWith('d1');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Wagholi Krushi removed from the officer.'));
  });

  it('with officer_distributor_map:list only: the lists are read only', async () => {
    perms = ['officer_distributor_map:list'];
    renderAt('/field/officer-distributor-mapping?officerId=o1');
    const left = await screen.findByRole('region', { name: 'Assigned to this officer' });
    await within(left).findByText('Wagholi Krushi');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Save changes|Remove .* now/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Pending changes' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Role')).not.toBeInTheDocument();
    expect(tierList).not.toHaveBeenCalled();
  });

  it('an officer who is not active cannot be given distributors', async () => {
    renderAt('/field/officer-distributor-mapping?officerId=o9');
    expect(await screen.findByText('This officer is not active. Distributors cannot be assigned to them.')).toBeInTheDocument();
    const right = panel('Find distributors');
    await within(right).findByText('Lonikand Seeds');
    expect(within(right).queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('History tab: the changes with their source, filtered by officer, action, source and dates', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-distributor-mapping?officerId=o1');
    await user.click(await screen.findByRole('tab', { name: 'History' }));
    expect(router.state.location.search).toBe('?officerId=o1&tab=history');
    const r = (await screen.findByText('Haveli Agro')).closest('tr')!;
    expect(within(r).getByText('Moved')).toBeInTheDocument();
    expect(within(r).getByText('Officer deactivation')).toBeInTheDocument();
    expect(within(r).getByText(/Ravi Patil \(OFF-000001\)/)).toBeInTheDocument();
    expect(within(r).getByText(/Sunita Jadhav \(OFF-000002\)/)).toBeInTheDocument();
    expect(within(r).getByText('Officer left')).toBeInTheDocument();
    expect(api.history.mock.calls[0]![0]).not.toHaveProperty('sortBy');

    await user.selectOptions(screen.getByLabelText('Action'), 'MOVED');
    await waitFor(() => expect(api.history.mock.calls.at(-1)![0]).toMatchObject({ action: 'MOVED' }));
    await user.selectOptions(screen.getByLabelText('Source'), 'DISTRIBUTOR_FORM');
    await waitFor(() => expect(api.history.mock.calls.at(-1)![0]).toMatchObject({ source: 'DISTRIBUTOR_FORM' }));
    await waitFor(() =>
      expect(
        within(screen.getByLabelText('Officer (old or new)')).getByRole('option', { name: 'Sunita Jadhav (OFF-000002)' }),
      ).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Officer (old or new)'), 'o2');
    await waitFor(() => expect(api.history.mock.calls.at(-1)![0]).toMatchObject({ officerId: 'o2', action: 'MOVED' }));
    const range = screen.getByRole('group', { name: 'Changed' });
    await user.type(within(range).getByLabelText('Changed to'), '2026-12-01');
    const calls = api.history.mock.calls.length;
    await user.type(within(range).getByLabelText('Changed from'), '2026-12-09');
    expect(await screen.findByText('Changed: from must be on or before to')).toBeInTheDocument();
    expect(api.history.mock.calls.length).toBe(calls);
  });
});

describe('Officer activity panel', () => {
  it('links to the mapping screen for the officer (officer_distributor_map:list)', async () => {
    activity.mockResolvedValue({
      profile: {
        id: 'o1',
        code: 'OFF-000001',
        name: 'Ravi Patil',
        photoKey: null,
        employeeId: null,
        designation: null,
        mobile: '9876500001',
        dateOfBirth: null,
        status: 'ACTIVE',
        loginEnabled: true,
        districts: [],
        address: null,
      },
      distributors: [],
      farmers: { total: 0, recent: [] },
      reassignments: [],
      history: [],
      unreadNotifications: 0,
    } as unknown as OfficerActivity);
    const router = renderAt('/officers');
    const link = await screen.findByRole('link', { name: 'Manage distributors' });
    expect(link).toHaveAttribute('href', '/field/officer-distributor-mapping?officerId=o1');
    await userEvent.setup().click(link);
    await waitFor(() => expect(router.state.location.pathname).toBe('/field/officer-distributor-mapping'));
    expect(router.state.location.search).toBe('?officerId=o1');
  });

  it('has no link without officer_distributor_map:list', async () => {
    perms = ['officers:view'];
    activity.mockResolvedValue({
      profile: {
        id: 'o1',
        code: 'OFF-000001',
        name: 'Ravi Patil',
        photoKey: null,
        mobile: '1',
        status: 'ACTIVE',
        loginEnabled: true,
        districts: [],
      },
      distributors: [],
      farmers: { total: 0, recent: [] },
      reassignments: [],
      history: [],
      unreadNotifications: 0,
    });
    renderAt('/officers');
    await screen.findByText('Unread notifications');
    expect(screen.queryByRole('link', { name: 'Manage distributors' })).not.toBeInTheDocument();
  });
});
