import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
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
};

const list = vi.fn();
const create = vi.fn();
const update = vi.fn();
const get = vi.fn();
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: {
    list: (...a: unknown[]) => list(...a),
    get: (...a: unknown[]) => get(...a),
    options: vi.fn(async (parentId: string, level?: string) => OPTIONS[`${parentId}:${level}`] ?? []),
    create: (...a: unknown[]) => create(...a),
    update: (...a: unknown[]) => update(...a),
    setStatus: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { DistrictsPage, TalukasPage, VillagesPage } = await import('./LevelMasterPage');
const { locationsApi } = await import('@/api/locations.api');
const { toast } = await import('@/components/feedback/toast');

function renderAt(element: ReactElement) {
  const router = createMemoryRouter([{ path: '/m', element }], { initialEntries: ['/m'] });
  render(<RouterProvider router={router} />);
}
const lastQuery = () => list.mock.lastCall?.[0] as Record<string, unknown>;
/** Waits until a select lists the given option (options load asynchronously). */
const choose = async (select: HTMLElement, label: string) => {
  await waitFor(() => expect(optionLabels(select)).toContain(label));
  chooseLabel(select, label);
};

describe('<LevelMasterPage>', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue({ data: [], meta: { ...meta, total: 0 } });
    create.mockReset().mockImplementation(async (input: { name: string }) => loc('new', input.name, 'VILLAGE', []));
    update.mockReset().mockImplementation(async (id: string) => loc(id, 'x', 'VILLAGE', []));
    get.mockReset();
    vi.mocked(toast.success).mockReset();
  });

  it('lists villages with their parent columns from path, LGD code and coordinates', async () => {
    list.mockResolvedValue({
      data: [loc('v1', 'Wagholi', 'VILLAGE', [MH, PUNE_DIV, PUNE, HAVELI], { code: '556677', latitude: 18.58, longitude: 73.98 })],
      meta,
    });
    renderAt(<VillagesPage />);
    const row = (await screen.findByText('Wagholi')).closest('tr')!;
    for (const text of ['Maharashtra', 'Pune Division', 'Pune', 'Haveli', '556677', '18.58', '73.98', 'Active']) {
      expect(within(row).getByText(text)).toBeInTheDocument();
    }
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ level: 'VILLAGE' }), expect.anything());
    expect(lastQuery()).not.toHaveProperty('ancestorId');
    for (const h of ['State', 'Division', 'District', 'Taluka', 'LGD Code', 'Latitude', 'Longitude', 'Status', 'Action']) {
      expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument();
    }
    expect(screen.getAllByRole('columnheader')[0]).toHaveTextContent('Sr. No.');
  });

  it('switches a village off after confirming and back on directly; no Activate/Deactivate row action', async () => {
    const wagholi = loc('v1', 'Wagholi', 'VILLAGE', [MH, PUNE_DIV, PUNE, HAVELI]);
    list.mockResolvedValue({ data: [wagholi], meta });
    const setStatus = vi.mocked(locationsApi.setStatus);
    setStatus.mockReset().mockImplementation(async (id: string, isActive: boolean) => ({ ...wagholi, id, isActive, alsoDeactivated: 0 }));
    const user = userEvent.setup();
    renderAt(<VillagesPage />);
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

  it('shows — for a District directly under its State', async () => {
    list.mockResolvedValue({ data: [loc('d9', 'Mumbai', 'DISTRICT', [MH])], meta });
    renderAt(<DistrictsPage />);
    const row = (await screen.findByText('Mumbai')).closest('tr')!;
    expect(within(row).getByText('Maharashtra')).toBeInTheDocument();
    expect(within(row).getAllByText('—').length).toBeGreaterThanOrEqual(2); // Division and LGD code
  });

  it('cascading filters send the deepest choice as ancestorId and reset the lower selects', async () => {
    renderAt(<TalukasPage />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    const state = screen.getByRole('combobox', { name: 'Filter by State' });
    const district = screen.getByRole('combobox', { name: 'Filter by District' });
    expect(district).toBeDisabled();

    await choose(state, 'Maharashtra');
    await waitFor(() => expect(lastQuery()).toMatchObject({ level: 'TALUKA', ancestorId: 's1' }));

    // With "All Divisions", the District filter offers the State's districts under its Divisions too.
    await waitFor(() => expect(optionLabels(district)).toContain('Mumbai'));
    await choose(district, 'Pune');
    await waitFor(() => expect(lastQuery()).toMatchObject({ ancestorId: 'd1' }));

    await choose(state, 'Goa');
    await waitFor(() => expect(lastQuery()).toMatchObject({ ancestorId: 's2' }));
    expect(valueOf(district)).toBe('');
    expect(valueOf(screen.getByRole('combobox', { name: 'Filter by Division' }))).toBe('');
  });

  it('adds a Village under the chosen Taluka with LGD code and coordinates', async () => {
    const user = userEvent.setup();
    renderAt(<VillagesPage />);
    await user.click(await screen.findByRole('button', { name: /Add Village/ }));
    const dialog = await screen.findByRole('dialog');
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('Division (optional)'), 'Pune Division');
    await choose(within(dialog).getByLabelText('District'), 'Pune');
    await choose(within(dialog).getByLabelText('Taluka'), 'Haveli');
    await user.type(within(dialog).getByLabelText('Name'), 'Wagholi');
    await user.type(within(dialog).getByLabelText('LGD Code (optional)'), '556677');
    await user.type(within(dialog).getByLabelText('Latitude (optional)'), '18.58');
    await user.type(within(dialog).getByLabelText('Longitude (optional)'), '73.98');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(create).toHaveBeenCalledWith({
      parentId: 't1',
      level: 'VILLAGE',
      name: 'Wagholi',
      code: '556677',
      latitude: 18.58,
      longitude: 73.98,
    });
  });

  it('refuses a latitude without a longitude', async () => {
    const user = userEvent.setup();
    renderAt(<VillagesPage />);
    await user.click(await screen.findByRole('button', { name: /Add Village/ }));
    const dialog = await screen.findByRole('dialog');
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await choose(within(dialog).getByLabelText('District'), 'Mumbai');
    await choose(within(dialog).getByLabelText('Taluka'), 'Andheri');
    await user.type(within(dialog).getByLabelText('Name'), 'Versova');
    await user.type(within(dialog).getByLabelText('Latitude (optional)'), '19.1');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('Give both latitude and longitude, or neither')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('requires the parents above a Taluka', async () => {
    const user = userEvent.setup();
    renderAt(<TalukasPage />);
    await user.click(await screen.findByRole('button', { name: /Add Taluka/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name'), 'Haveli');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText('Choose a State')).toBeInTheDocument();
    expect(within(dialog).getByText('Choose a District')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();
  });

  it('adds a District directly under the State when no Division is chosen', async () => {
    const user = userEvent.setup();
    renderAt(<DistrictsPage />);
    await user.click(await screen.findByRole('button', { name: /Add District/ }));
    const dialog = await screen.findByRole('dialog');
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await waitFor(() => expect(optionLabels(within(dialog).getByLabelText('Division (optional)'))).toContain('Pune Division'));
    await user.type(within(dialog).getByLabelText('Name'), 'Thane');
    await user.type(within(dialog).getByLabelText('LGD Code (optional)'), '517');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(create).toHaveBeenCalledWith({ parentId: 's1', level: 'DISTRICT', name: 'Thane', code: '517' });
  });

  it('shows a duplicate-name conflict on the Name field', async () => {
    const { ApiError } = await import('@/api/errors');
    create.mockRejectedValue(new ApiError(409, 'CONFLICT', '"Thane" already exists here'));
    const user = userEvent.setup();
    renderAt(<DistrictsPage />);
    await user.click(await screen.findByRole('button', { name: /Add District/ }));
    const dialog = await screen.findByRole('dialog');
    await choose(within(dialog).getByLabelText('State'), 'Maharashtra');
    await user.type(within(dialog).getByLabelText('Name'), 'Thane');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByText('"Thane" already exists here')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
  });

  it('pre-fills the parent selects from the filters', async () => {
    get.mockResolvedValue({ ...loc('d1', 'Pune', 'DISTRICT', [MH, PUNE_DIV]), childLevels: ['TALUKA'] });
    const user = userEvent.setup();
    renderAt(<TalukasPage />);
    await choose(screen.getByRole('combobox', { name: 'Filter by State' }), 'Maharashtra');
    await choose(screen.getByRole('combobox', { name: 'Filter by District' }), 'Pune');
    await user.click(screen.getByRole('button', { name: /Add Taluka/ }));
    const dialog = await screen.findByRole('dialog');
    expect(get).toHaveBeenCalledWith('d1');
    await waitFor(() => expect(valueOf(within(dialog).getByLabelText('District'))).toBe('d1'));
    expect(valueOf(within(dialog).getByLabelText('State'))).toBe('s1');
    expect(valueOf(within(dialog).getByLabelText('Division (optional)'))).toBe('dv1');
  });

  it('edits a Village with its parent selects read-only', async () => {
    list.mockResolvedValue({
      data: [loc('v1', 'Wagholi', 'VILLAGE', [MH, PUNE_DIV, PUNE, HAVELI], { code: '556677', latitude: 18.58, longitude: 73.98 })],
      meta,
    });
    const user = userEvent.setup();
    renderAt(<VillagesPage />);
    await user.click(within(await screen.findByRole('group', { name: 'Actions for Wagholi' })).getByRole('button', { name: 'Edit' }));
    const dialog = await screen.findByRole('dialog');
    for (const [label, value] of [
      ['State', 's1'],
      ['Division (optional)', 'dv1'],
      ['District', 'd1'],
      ['Taluka', 't1'],
    ]) {
      const select = within(dialog).getByLabelText(label!);
      expect(select).toBeDisabled();
      expect(valueOf(select)).toBe(value);
    }
    const lng = within(dialog).getByLabelText('Longitude (optional)');
    await user.clear(lng);
    await user.type(lng, '74');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith('v1', { name: 'Wagholi', code: '556677', latitude: 18.58, longitude: 74 });
    expect(create).not.toHaveBeenCalled();
  });
});
