import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Location, LocationLevel, LocationOption } from '@/api/locations.api';
import { chooseLabel, optionLabels, valueOf } from '@/test/select';

type PathItem = { id: string; name: string; level: LocationLevel };
const loc = (id: string, name: string, level: LocationLevel, path: PathItem[], extra: Partial<Location> = {}): Location => ({
  id,
  name,
  level,
  parentId: path.at(-1)?.id ?? null,
  code: null,
  latitude: null,
  longitude: null,
  isActive: true,
  childCount: 0,
  parent: null,
  path,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  ...extra,
});
const opt = (id: string, name: string, level: LocationLevel): LocationOption => ({ id, name, level, code: null });
const meta = { page: 1, limit: 20, total: 1, totalPages: 1 };

const MH: PathItem = { id: 's1', name: 'Maharashtra', level: 'STATE' };
const PUNE_DIV: PathItem = { id: 'dv1', name: 'Pune Division', level: 'DIVISION' };
const PUNE: PathItem = { id: 'd1', name: 'Pune', level: 'DISTRICT' };
const HAVELI: PathItem = { id: 't1', name: 'Haveli', level: 'TALUKA' };
const MUMBAI: PathItem = { id: 'd9', name: 'Mumbai', level: 'DISTRICT' };
const ANDHERI: PathItem = { id: 't9', name: 'Andheri', level: 'TALUKA' };

/** options(parentId, level) → active children. */
const OPTIONS: Record<string, LocationOption[]> = {
  'root:STATE': [opt('s1', 'Maharashtra', 'STATE'), opt('s2', 'Goa', 'STATE')],
  's1:DIVISION': [opt('dv1', 'Pune Division', 'DIVISION')],
  's1:DISTRICT': [opt('d9', 'Mumbai', 'DISTRICT')],
  'dv1:DISTRICT': [opt('d1', 'Pune', 'DISTRICT')],
  's2:DIVISION': [],
  's2:DISTRICT': [opt('d2', 'North Goa', 'DISTRICT')],
  'd1:TALUKA': [opt('t1', 'Haveli', 'TALUKA')],
  'd9:TALUKA': [opt('t9', 'Andheri', 'TALUKA')],
  't1:VILLAGE': [opt('v1', 'Wagholi', 'VILLAGE')],
  't9:VILLAGE': [opt('v2', 'Versova', 'VILLAGE')],
};

const WAGHOLI = loc('v1', 'Wagholi', 'VILLAGE', [MH, PUNE_DIV, PUNE, HAVELI], { code: '556677', latitude: 18.58, longitude: 73.98 });
const VERSOVA = loc('v2', 'Versova', 'VILLAGE', [MH, MUMBAI, ANDHERI]);

const list = vi.fn();
const createPath = vi.fn();
const update = vi.fn();
const get = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    options: vi.fn(async (parentId: string, level?: string) => OPTIONS[`${parentId}:${level}`] ?? []),
    create: vi.fn(),
    createPath: (...a: unknown[]) => createPath(...a),
    update: (...a: unknown[]) => update(...a),
    setStatus: vi.fn(),
    remove: vi.fn(),
    restore: vi.fn(),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { LocationsPage } = await import('./LocationsPage');
const { toast } = await import('@/components/feedback/toast');
const { locationsApi } = await import('@/api/locations.api');

function renderPage(url = '/masters/locations') {
  const router = createMemoryRouter([{ path: '/masters/locations', element: <LocationsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
}
const lastQuery = () => list.mock.lastCall?.[0] as Record<string, unknown>;
type User = ReturnType<typeof userEvent.setup>;
/** Waits until a select lists the given option (options load asynchronously). */
const choose = async (select: HTMLElement, label: string) => {
  await waitFor(() => expect(optionLabels(select)).toContain(label));
  chooseLabel(select, label);
};
const openAdd = async (user: User) => {
  await user.click(await screen.findByRole('button', { name: /Add location/ }));
  return screen.findByRole('dialog');
};

describe('<LocationsPage> — All locations (flat view)', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [WAGHOLI, VERSOVA], meta: { ...meta, total: 2 } });
    createPath.mockReset().mockImplementation(async (input: { village: string }) => ({
      village: loc('new', input.village, 'VILLAGE', []),
      created: { state: false, division: false, district: false, taluka: false },
    }));
    update.mockReset().mockImplementation(async (id: string) => loc(id, 'x', 'VILLAGE', []));
    get.mockReset();
    vi.mocked(toast.success).mockReset();
  });

  it('is the default view and lists villages with all 8 columns from the path', async () => {
    renderPage();
    const row = (await screen.findByText('Wagholi')).closest('tr')!;
    expect(screen.getByRole('tab', { name: 'All locations' })).toHaveAttribute('aria-selected', 'true');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent?.trim());
    expect(headers.slice(0, 9)).toEqual([
      'Sr. No.',
      'State',
      'Division',
      'District',
      'Taluka',
      'Village',
      'Village LGD Code',
      'Latitude',
      'Longitude',
    ]);
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Action' })).toBeInTheDocument();
    for (const text of ['Maharashtra', 'Pune Division', 'Pune', 'Haveli', '556677', '18.58', '73.98', 'Active']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('1');
    expect(within(screen.getByText('Versova').closest('tr')!).getAllByRole('cell')[0]).toHaveTextContent('2');
    // A village with no Division shows — in that column (and for its empty LGD code / coordinates).
    const versova = screen.getByText('Versova').closest('tr')!;
    expect(within(versova).getAllByText('—')).toHaveLength(4);
    expect(lastQuery()).toMatchObject({ level: 'VILLAGE' });
    expect(lastQuery()).not.toHaveProperty('ancestorId');
    expect(lastQuery()).not.toHaveProperty('parentId');
  });

  it('cascading filters send the deepest choice as ancestorId and reset the lower selects', async () => {
    renderPage();
    await screen.findByText('Wagholi');
    const state = screen.getByRole('combobox', { name: 'Filter by State' });
    const district = screen.getByRole('combobox', { name: 'Filter by District' });
    const taluka = screen.getByRole('combobox', { name: 'Filter by Taluka' });
    expect(district).toBeDisabled();
    expect(taluka).toBeDisabled();

    await choose(state, 'Maharashtra');
    await waitFor(() => expect(lastQuery()).toMatchObject({ level: 'VILLAGE', ancestorId: 's1' }));
    await choose(district, 'Pune');
    await waitFor(() => expect(lastQuery()).toMatchObject({ ancestorId: 'd1' }));
    await choose(taluka, 'Haveli');
    await waitFor(() => expect(lastQuery()).toMatchObject({ ancestorId: 't1' }));

    await choose(state, 'Goa');
    await waitFor(() => expect(lastQuery()).toMatchObject({ ancestorId: 's2' }));
    expect(valueOf(district)).toBe('');
    expect(valueOf(taluka)).toBe('');
    expect(valueOf(screen.getByRole('combobox', { name: 'Filter by Division' }))).toBe('');
  });

  it('adds a village under existing parents, posting their names', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('Division (optional)'), 'Pune Division');
    await choose(within(dialog).getByLabelText('District'), 'Pune');
    await choose(within(dialog).getByLabelText('Taluka'), 'Haveli');
    await choose(within(dialog).getByLabelText('Village'), '+ Add new Village…');
    await user.type(within(dialog).getByLabelText('New Village name'), 'Lonikand');
    await user.type(within(dialog).getByLabelText('Village LGD Code (optional)'), '556678');
    await user.type(within(dialog).getByLabelText('Latitude (optional)'), '18.6');
    await user.type(within(dialog).getByLabelText('Longitude (optional)'), '74.01');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(createPath).toHaveBeenCalledWith({
      state: 'Maharashtra',
      division: 'Pune Division',
      district: 'Pune',
      taluka: 'Haveli',
      village: 'Lonikand',
      villageCode: '556678',
      latitude: 18.6,
      longitude: 74.01,
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Village added'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('sends division null when the District sits directly under the State', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('District'), 'Mumbai');
    await choose(within(dialog).getByLabelText('Taluka'), 'Andheri');
    await choose(within(dialog).getByLabelText('Village'), '+ Add new Village…');
    await user.type(within(dialog).getByLabelText('New Village name'), 'Juhu');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(createPath).toHaveBeenCalledWith({
      state: 'Maharashtra',
      division: null,
      district: 'Mumbai',
      taluka: 'Andheri',
      village: 'Juhu',
      villageCode: null,
      latitude: null,
      longitude: null,
    });
  });

  it('"+ Add new" Taluka shows a text box and posts the typed name', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('District'), 'Mumbai');
    expect(within(dialog).queryByLabelText('New Taluka name')).not.toBeInTheDocument();
    await choose(within(dialog).getByLabelText('Taluka'), '+ Add new Taluka…');
    await user.type(within(dialog).getByLabelText('New Taluka name'), 'Borivali');
    await user.type(within(dialog).getByLabelText('Village'), 'Gorai');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(createPath).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'Maharashtra', district: 'Mumbai', taluka: 'Borivali', village: 'Gorai' }),
    );
  });

  it('a new State makes every lower level a typed name too', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), '+ Add new State…');
    expect(within(dialog).queryByLabelText('District')).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('New State name'), 'Karnataka');
    await user.type(within(dialog).getByLabelText('New District name'), 'Belagavi');
    await user.type(within(dialog).getByLabelText('New Taluka name'), 'Athani');
    await user.type(within(dialog).getByLabelText('Village'), 'Kagwad');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(createPath).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'Karnataka', division: null, district: 'Belagavi', taluka: 'Athani', village: 'Kagwad' }),
    );
  });

  it('requires the parents and refuses a latitude without a longitude', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await user.type(within(dialog).getByLabelText('Village'), 'Juhu');
    await user.type(within(dialog).getByLabelText('Latitude (optional)'), '19.1');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Give both latitude and longitude, or neither')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a State')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a District')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a Taluka')).toBeInTheDocument();
    expect(createPath).not.toHaveBeenCalled();
  });

  it('shows a server field error under the matching field', async () => {
    const { ApiError } = await import('@/api/errors');
    createPath.mockRejectedValue(
      new ApiError(409, 'CONFLICT', 'This village already exists in Andheri.', [
        { field: 'body.village', message: 'This village already exists in Andheri.' },
      ]),
    );
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('District'), 'Mumbai');
    await choose(within(dialog).getByLabelText('Taluka'), 'Andheri');
    await choose(within(dialog).getByLabelText('Village'), '+ Add new Village…');
    await user.type(within(dialog).getByLabelText('New Village name'), 'Versova');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('This village already exists in Andheri.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('New Village name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it("the Village dropdown lists the Taluka's villages; picking one fills it in and saves it", async () => {
    get.mockImplementation(async (id: string) => (id === 'v1' ? WAGHOLI : undefined));
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    expect(within(dialog).getByLabelText('Village')).toBeDisabled();
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('Division (optional)'), 'Pune Division');
    await choose(within(dialog).getByLabelText('District'), 'Pune');
    await choose(within(dialog).getByLabelText('Taluka'), 'Haveli');
    const village = within(dialog).getByLabelText('Village');
    await waitFor(() => expect(optionLabels(village)).toEqual(['Select Village', 'Wagholi', '+ Add new Village…']));
    expect(within(dialog).queryByLabelText('New Village name')).not.toBeInTheDocument();
    await choose(village, 'Wagholi');
    expect(get).toHaveBeenCalledWith('v1');
    await waitFor(() => expect(within(dialog).getByLabelText('Village LGD Code (optional)')).toHaveValue('556677'));
    expect(within(dialog).getByLabelText('Latitude (optional)')).toHaveValue('18.58');
    expect(within(dialog).getByText('Already exists: saving updates its LGD code and coordinates.')).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('Longitude (optional)'));
    await user.type(within(dialog).getByLabelText('Longitude (optional)'), '73.99');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('v1', { name: 'Wagholi', code: '556677', latitude: 18.58, longitude: 73.99 }));
    expect(createPath).not.toHaveBeenCalled();
  });

  it('asks to choose a Village, and changing the Taluka clears the choice', async () => {
    const user = userEvent.setup();
    renderPage();
    const dialog = await openAdd(user);
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('District'), 'Mumbai');
    await choose(within(dialog).getByLabelText('Taluka'), 'Andheri');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Choose a Village, or "+ Add new Village…"')).toBeInTheDocument();
    await choose(within(dialog).getByLabelText('Village'), '+ Add new Village…');
    expect(within(dialog).getByLabelText('New Village name')).toBeInTheDocument();
    await choose(within(dialog).getByLabelText('Taluka'), '+ Add new Taluka…');
    // A new Taluka has no villages yet: the name is typed straight away.
    expect(within(dialog).queryByRole('combobox', { name: 'Village' })).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText('Village')).toHaveValue('');
    expect(createPath).not.toHaveBeenCalled();
  });

  it('pre-fills the parent selects from the filters', async () => {
    get.mockResolvedValue({ ...loc('d1', 'Pune', 'DISTRICT', [MH, PUNE_DIV]), childLevels: ['TALUKA'] });
    const user = userEvent.setup();
    renderPage('/masters/locations?stateId=s1&districtId=d1');
    const dialog = await openAdd(user);
    expect(get).toHaveBeenCalledWith('d1');
    await waitFor(() => expect(valueOf(within(dialog).getByLabelText('District'))).toBe('d1'));
    expect(valueOf(within(dialog).getByLabelText('State'))).toBe('s1');
    expect(valueOf(within(dialog).getByLabelText('Division (optional)'))).toBe('dv1');
  });

  it('edits a village with its parents read-only', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(within(await screen.findByRole('group', { name: 'Actions for Wagholi' })).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    for (const [label, value] of [
      ['State', 'Maharashtra'],
      ['Division (optional)', 'Pune Division'],
      ['District', 'Pune'],
      ['Taluka', 'Haveli'],
    ]) {
      const field = within(dialog).getByLabelText(label!);
      expect(field).toBeDisabled();
      expect(field).toHaveValue(value);
    }
    const lng = within(dialog).getByLabelText('Longitude (optional)');
    await user.clear(lng);
    await user.type(lng, '74');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith('v1', { name: 'Wagholi', code: '556677', latitude: 18.58, longitude: 74 });
    expect(createPath).not.toHaveBeenCalled();
  });

  it('switches a village off after confirming and back on directly; no Activate/Deactivate row action', async () => {
    const setStatus = vi.mocked(locationsApi.setStatus);
    setStatus.mockReset().mockImplementation(async (id: string, isActive: boolean) => ({ ...WAGHOLI, id, isActive, alsoDeactivated: 0 }));
    const user = userEvent.setup();
    renderPage();
    const actions = await screen.findByRole('group', { name: 'Actions for Wagholi' });
    expect(within(actions).queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: 'Deactivate Village Wagholi' }));
    expect(setStatus).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('v1', false));
    expect(toast.success).toHaveBeenCalledWith('Wagholi deactivated');

    const on = await screen.findByRole('switch', { name: 'Activate Village Wagholi' });
    expect(on).toHaveAttribute('aria-checked', 'false');
    await user.click(on);
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('v1', true));
    expect(await screen.findByRole('switch', { name: 'Deactivate Village Wagholi' })).toHaveAttribute('aria-checked', 'true');
    expect(toast.success).toHaveBeenCalledTimes(2);
  });

  it('switches to the tree with ?view=tree', async () => {
    const user = userEvent.setup();
    list.mockImplementation(async (q: { parentId?: string }) =>
      q.parentId === 'root' ? { data: [loc('s1', 'Maharashtra', 'STATE', [], { childCount: 1 })], meta } : { data: [WAGHOLI], meta },
    );
    renderPage();
    await screen.findByText('Wagholi');
    await user.click(screen.getByRole('tab', { name: 'Browse tree' }));
    expect(await screen.findByRole('button', { name: 'Maharashtra' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Location path' })).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ parentId: 'root' });
    expect(lastQuery()).not.toHaveProperty('level');
  });

  it('has no Deleted switch or Restore action, and ?show=deleted still shows the live villages', async () => {
    renderPage('/masters/locations?show=deleted');
    const actions = await screen.findByRole('group', { name: 'Actions for Wagholi' });
    expect(within(actions).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(lastQuery()).not.toHaveProperty('deleted');
    expect(lastQuery()).not.toHaveProperty('show');
    expect(lastQuery()).toMatchObject({ level: 'VILLAGE' });
    expect(screen.getByRole('switch', { name: 'Deactivate Village Wagholi' })).toHaveAttribute('aria-checked', 'true');
  });
});
