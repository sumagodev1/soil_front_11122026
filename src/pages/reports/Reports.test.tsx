import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { ReportExport, ReportOptions, ReportResult, ReportTypeInfo } from '@/api/reports.api';

const registrations: ReportTypeInfo = {
  type: 'FARMER_REGISTRATIONS',
  app: 'farmer',
  title: 'Registrations',
  description: 'Farmer registrations by date, district, taluka, officer or distributor.',
  sectionKeys: ['farmers:list'],
  date: { label: 'Registered on', required: true },
  maxRangeMonths: 12,
  filters: [
    {
      key: 'groupBy',
      label: 'Group by',
      kind: 'select',
      required: true,
      defaultValue: 'date',
      options: [
        { value: 'date', label: 'Date' },
        { value: 'district', label: 'District' },
        { value: 'officer', label: 'Officer' },
      ],
    },
    { key: 'locationId', label: 'Location', kind: 'location' },
    { key: 'officerId', label: 'Officer', kind: 'officer' },
    {
      key: 'status',
      label: 'Status',
      kind: 'multi',
      options: [
        { value: 'ACTIVE', label: 'Active' },
        { value: 'INACTIVE', label: 'Inactive' },
      ],
    },
  ],
  columns: [
    { key: 'group', label: 'Group', kind: 'text' },
    { key: 'registrations', label: 'Registrations', kind: 'number' },
  ],
  formats: ['csv', 'xlsx'],
  canExport: true,
};
const prices: ReportTypeInfo = {
  type: 'PRODUCT_PRICES',
  app: 'farmer',
  title: 'Product information',
  description: 'Products and packs with the prices in force today.',
  sectionKeys: ['products:list'],
  date: null,
  maxRangeMonths: null,
  filters: [
    { key: 'productId', label: 'Product', kind: 'product' },
    { key: 'tierId', label: 'Role', kind: 'tier' },
    {
      key: 'status',
      label: 'Status',
      kind: 'select',
      options: [
        { value: 'active', label: 'Active' },
        { value: 'inactive', label: 'Inactive' },
      ],
    },
  ],
  columns: [{ key: 'code', label: 'Code', kind: 'text' }],
  formats: ['csv', 'xlsx'],
  canExport: true,
};
const options: ReportOptions = {
  tiers: [
    { id: 't1', name: 'Sr. FSC', isActive: true },
    { id: 't2', name: 'Old role', isActive: false },
  ],
  designations: [],
  crops: [],
  products: [
    { id: 'p1', name: 'Vedic Gold', code: 'VG-01', isActive: true },
    { id: 'p2', name: 'Retired mix', code: 'RM-09', isActive: false },
  ],
  masters: {
    complaint_type: [],
    query_type: [],
    task_priority: [],
    task_category: [],
    distributor_task_type: [],
    visit_purpose_officer: [],
    visit_purpose_distributor: [],
  },
};
const result: ReportResult = {
  type: 'FARMER_REGISTRATIONS',
  app: 'farmer',
  title: 'Registrations',
  period: { from: '2026-12-01', to: '2026-12-11' },
  columns: [
    { key: 'name', label: 'Farmer', kind: 'text' },
    { key: 'amount', label: 'Amount', kind: 'money' },
    { key: 'share', label: 'Share', kind: 'percent' },
    { key: 'time', label: 'Total time', kind: 'duration' },
    { key: 'app', label: 'From app', kind: 'boolean' },
    { key: 'status', label: 'Status', kind: 'status', labels: { ACTIVE: 'Active', INACTIVE: 'Inactive' } },
    { key: 'day', label: 'Registered on', kind: 'date' },
    { key: 'at', label: 'Last active', kind: 'datetime' },
  ],
  summary: [
    { key: 'total', label: 'Total registrations', value: 1234, kind: 'number' },
    { key: 'value', label: 'Value', value: 98765.5, kind: 'money' },
    { key: 'rate', label: 'Compliance %', value: 66.66, kind: 'percent' },
  ],
  rows: [
    {
      id: 'r1',
      name: 'Ramesh Patil',
      amount: 1234.5,
      share: 12.345,
      time: 3900,
      app: true,
      status: 'ACTIVE',
      day: '2026-12-05',
      at: '2026-12-05T05:00:00.000Z',
    },
    { id: 'r2', name: 'Suresh Jadhav', amount: null, share: 0, time: 0, app: false, status: 'INACTIVE', day: null, at: null },
  ],
  generatedAt: '2026-12-11T06:00:00.000Z',
};
const meta = { page: 1, limit: 20, total: 45, totalPages: 3 };

const exp = (over: Partial<ReportExport> = {}): ReportExport => ({
  id: 'e1',
  app: 'farmer',
  type: 'FARMER_REGISTRATIONS',
  title: 'Registrations',
  format: 'xlsx',
  status: 'READY',
  filters: { from: '2026-12-01', to: '2026-12-11' },
  rowCount: 1200,
  fileName: 'farmer-registrations-20261201-20261211.xlsx',
  sizeBytes: 2048,
  error: null,
  requestedAt: '2026-12-11T05:00:00.000Z',
  completedAt: '2026-12-11T05:00:05.000Z',
  expiresAt: '2026-12-18T05:00:05.000Z',
  ...over,
});
const exportsPage = (rows: ReportExport[]) => ({ data: rows, meta: { page: 1, limit: 10, total: rows.length, totalPages: 1 } });

const types = vi.fn();
const getOptions = vi.fn();
const lookup = vi.fn();
const view = vi.fn();
const doExport = vi.fn();
const listExports = vi.fn();
const getExport = vi.fn();
const download = vi.fn();
vi.mock('@/api/reports.api', async (orig) => ({
  ...(await orig<typeof import('@/api/reports.api')>()),
  reportsApi: {
    types: (...a: unknown[]) => types(...a),
    options: () => getOptions(),
    lookup: (...a: unknown[]) => lookup(...a),
    view: (...a: unknown[]) => view(...a),
    export: (...a: unknown[]) => doExport(...a),
    exports: (...a: unknown[]) => listExports(...a),
    getExport: (...a: unknown[]) => getExport(...a),
    download: (...a: unknown[]) => download(...a),
  },
}));
vi.mock('@/pages/profiles/LocationFilter', () => ({
  LocationFilter: ({ onChange }: { onChange: (id: string) => void }) => (
    <button type="button" onClick={() => onChange('loc-pune')}>
      Pick Pune
    </button>
  ),
}));
/** Permissions of the signed-in admin; 'all' = Super Admin. */
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    canAll: (ks: string[]) => perms === 'all' || ks.every((k) => (perms as string[]).includes(k)),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
const toastSuccess = vi.fn();
const toastError = vi.fn();
const toastInfo = vi.fn();
vi.mock('@/components/feedback/toast', () => ({
  toast: {
    success: (...a: unknown[]) => toastSuccess(...a),
    error: (...a: unknown[]) => toastError(...a),
    info: (...a: unknown[]) => toastInfo(...a),
  },
}));

const { FarmerReportsPage, OfficerReportsPage } = await import('./ReportsPage');
const { istMonthStart, istToday, addMonths } = await import('./reportParts');
const { EXPORTS_POLL_MS } = await import('./ExportsPanel');
const { BACKGROUND_EXPORT_MESSAGE } = await import('@/api/reports.api');

function renderAt(url = '/reports/farmer') {
  const router = createMemoryRouter(
    [
      { path: '/reports/farmer', element: <FarmerReportsPage /> },
      { path: '/reports/officer', element: <OfficerReportsPage /> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastView = () => view.mock.calls.at(-1)! as [string, Record<string, unknown>];

beforeEach(() => {
  perms = 'all';
  types.mockReset().mockResolvedValue([registrations, prices]);
  getOptions.mockReset().mockResolvedValue(options);
  lookup.mockReset().mockResolvedValue([
    { id: 'o1', code: 'OFF-001', name: 'Anil More', detail: 'Field Officer' },
    { id: 'o2', code: 'OFF-002', name: 'Sunita Kale', detail: null },
  ]);
  view.mockReset().mockResolvedValue({ data: result, meta });
  doExport.mockReset().mockResolvedValue(exp());
  listExports.mockReset().mockResolvedValue(exportsPage([exp()]));
  getExport.mockReset();
  download.mockReset().mockResolvedValue(undefined);
  toastSuccess.mockReset();
  toastError.mockReset();
  toastInfo.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('<ReportScreen> report types', () => {
  it('lists the types of the family and selects the first by default', async () => {
    renderAt();
    const nav = await screen.findByRole('navigation', { name: 'Reports' });
    expect(types).toHaveBeenCalledWith('farmer');
    expect(within(nav).getByRole('button', { name: /Registrations/ })).toHaveAttribute('aria-current', 'page');
    expect(within(nav).getByText('Products and packs with the prices in force today.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Registrations' })).toBeInTheDocument();
    expect(screen.getByText(/Set the filters and select/)).toHaveTextContent('Set the filters and select View Report.');
    expect(view).not.toHaveBeenCalled();
  });

  it('opens the type of ?type= and switches with a click (filters start over)', async () => {
    const user = userEvent.setup();
    const router = renderAt('/reports/farmer?type=PRODUCT_PRICES');
    expect(await screen.findByRole('heading', { name: 'Product information' })).toBeInTheDocument();
    expect(screen.getByText('This report shows the current position (no date range).')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Registrations/ }));
    expect(router.state.location.search).toBe('?type=FARMER_REGISTRATIONS');
    expect(screen.getByRole('heading', { name: 'Registrations' })).toBeInTheDocument();
  });

  it('shows the empty state when no report is available', async () => {
    types.mockResolvedValue([]);
    renderAt();
    expect(await screen.findByText('No reports are available to you.')).toBeInTheDocument();
    expect(getOptions).not.toHaveBeenCalled();
  });

  it('shows a load error with Retry', async () => {
    const user = userEvent.setup();
    types.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Server error'));
    renderAt();
    expect(await screen.findByText('Server error')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('navigation', { name: 'Reports' })).toBeInTheDocument();
  });
});

describe('<ReportScreen> filters', () => {
  it('prefills a required range with the current IST month and preselects the required select default', async () => {
    renderAt();
    expect(await screen.findByLabelText('Registered on from')).toHaveValue(istMonthStart());
    expect(screen.getByLabelText('Registered on to')).toHaveValue(istToday());
    const groupBy = screen.getByRole('combobox', { name: 'Group by' });
    expect(groupBy).toHaveValue('date');
    // Required: no empty "All" choice.
    expect(within(groupBy).queryByRole('option', { name: 'All' })).not.toBeInTheDocument();
    expect(
      within(groupBy)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Date', 'District', 'Officer']);
    expect(screen.getByRole('group', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pick Pune' })).toBeInTheDocument();
  });

  it('renders option filters from reportsApi.options with inactive ones marked, and a non-required select with All', async () => {
    renderAt('/reports/farmer?type=PRODUCT_PRICES');
    const product = await screen.findByRole('combobox', { name: 'Product' });
    await waitFor(() => expect(within(product).getByRole('option', { name: 'Retired mix (RM-09) (inactive)' })).toBeInTheDocument());
    expect(within(product).getByRole('option', { name: 'Vedic Gold (VG-01)' })).toBeInTheDocument();
    const role = screen.getByRole('combobox', { name: 'Role' });
    expect(within(role).getByRole('option', { name: 'Old role (inactive)' })).toBeInTheDocument();
    const status = screen.getByRole('combobox', { name: 'Status' });
    expect(status).toHaveValue('');
    expect(within(status).getByRole('option', { name: 'All' })).toBeInTheDocument();
    expect(getOptions).toHaveBeenCalledTimes(1);
  });

  it('hides the location filter without locations:list', async () => {
    perms = ['reports_farmer:list', 'reports_farmer:export'];
    renderAt();
    await screen.findByRole('combobox', { name: 'Group by' });
    expect(screen.queryByRole('button', { name: 'Pick Pune' })).not.toBeInTheDocument();
  });

  it('sends the dates and every chosen filter on View Report, and Reset starts over', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Group by' }), 'district');
    await user.click(screen.getByRole('button', { name: 'Pick Pune' }));
    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Active' }));
    fireEvent.change(screen.getByLabelText('Registered on from'), { target: { value: '2026-11-01' } });
    fireEvent.change(screen.getByLabelText('Registered on to'), { target: { value: '2026-11-30' } });
    // Officer picker: debounced search over reportsApi.lookup.
    await user.click(screen.getByRole('combobox', { name: 'Officer' }));
    await user.click(await screen.findByRole('option', { name: /Anil More \(OFF-001\)/ }));
    expect(lookup).toHaveBeenCalledWith({ kind: 'officer' }, expect.anything());
    expect(screen.getByRole('combobox', { name: 'Officer' })).toHaveValue('Anil More (OFF-001)');

    await user.click(screen.getByRole('button', { name: 'View Report' }));
    await waitFor(() => expect(view).toHaveBeenCalledTimes(1));
    expect(lastView()).toEqual([
      'FARMER_REGISTRATIONS',
      {
        from: '2026-11-01',
        to: '2026-11-30',
        groupBy: 'district',
        locationId: 'loc-pune',
        officerId: 'o1',
        status: 'ACTIVE',
        page: 1,
        limit: 20,
      },
      expect.anything(),
    ]);
    // The print header names the applied filters.
    expect(await screen.findByTestId('print-filters')).toHaveTextContent(
      'Filters: Group by: District · Location: Chosen location · Officer: Anil More (OFF-001) · Status: Active',
    );

    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByRole('combobox', { name: 'Group by' })).toHaveValue('date');
    expect(screen.getByLabelText('Registered on from')).toHaveValue(istMonthStart());
    expect(screen.getByRole('combobox', { name: 'Officer' })).toHaveValue('');
    expect(screen.queryByRole('region', { name: 'Report result' })).not.toBeInTheDocument();
  });

  it('checks the range on the client: required, inverted and longer than the maximum', async () => {
    const user = userEvent.setup();
    renderAt();
    const from = await screen.findByLabelText('Registered on from');
    fireEvent.change(from, { target: { value: '' } });
    await user.click(screen.getByRole('button', { name: 'View Report' }));
    expect(screen.getByText('Choose a date range.')).toBeInTheDocument();

    fireEvent.change(from, { target: { value: '2026-12-10' } });
    expect(screen.queryByText('Choose a date range.')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Registered on to'), { target: { value: '2026-12-01' } });
    await user.click(screen.getByRole('button', { name: 'View Report' }));
    expect(screen.getByText('Registered on: from must be on or before to')).toBeInTheDocument();

    fireEvent.change(from, { target: { value: '2025-01-01' } });
    fireEvent.change(screen.getByLabelText('Registered on to'), { target: { value: addMonths('2025-01-01', 12) } });
    await user.click(screen.getByRole('button', { name: 'View Report' }));
    await waitFor(() => expect(view).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText('Registered on to'), { target: { value: '2026-01-02' } });
    await user.click(screen.getByRole('button', { name: 'View Report' }));
    expect(screen.getByText('Date range cannot be more than 12 months.')).toBeInTheDocument();
    expect(view).toHaveBeenCalledTimes(1);
    // Downloads are checked the same way.
    await user.click(screen.getByRole('button', { name: /Download Excel/ }));
    expect(doExport).not.toHaveBeenCalled();
  });

  it('shows a server 422 on the matching field', async () => {
    const user = userEvent.setup();
    view.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'query.groupBy', message: 'Choose one of the options.' }]),
    );
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'View Report' }));
    const field = await waitFor(() => {
      const el = document.querySelector('[data-filter="groupBy"]') as HTMLElement;
      expect(within(el).getByText('Choose one of the options.')).toBeInTheDocument();
      return el;
    });
    expect(field).toBeTruthy();
  });
});

describe('<ReportScreen> result', () => {
  it('renders the summary, the result columns and formatted cells', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'View Report' }));
    const dl = await screen.findByLabelText('Summary');
    expect(within(dl).getByText('Total registrations').nextSibling).toHaveTextContent('1,234');
    expect(within(dl).getByText('Value').nextSibling).toHaveTextContent('₹98,765.50');
    expect(within(dl).getByText('Compliance %').nextSibling).toHaveTextContent('66.7%');

    const table = within(screen.getByRole('region', { name: 'Report result' })).getByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Farmer', 'Amount', 'Share', 'Total time', 'From app', 'Status', 'Registered on', 'Last active']);
    const r1 = within(table).getByText('Ramesh Patil').closest('tr')!;
    const cells = within(r1)
      .getAllByRole('cell')
      .map((c) => c.textContent);
    expect(cells.slice(0, 7)).toEqual(['Ramesh Patil', '₹1,234.50', '12.3%', '1h 5m', 'Yes', 'Active', '05 Dec 2026']);
    expect(cells[7]).toMatch(/05 Dec 2026, 10:30\s?am/i);
    const r2 = within(table).getByText('Suresh Jadhav').closest('tr')!;
    expect(
      within(r2)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['Suresh Jadhav', '—', '0.0%', '0h 0m', 'No', 'Inactive', '—', '—']);
    expect(screen.getByText(/Period: 01 Dec 2026 – 11 Dec 2026/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print \/ Save as PDF/ })).toBeEnabled();
  });

  it('pages and changes the page size (20 / 50 / 100)', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'View Report' }));
    await screen.findByText('Ramesh Patil');
    await user.click(screen.getByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(lastView()[1]).toMatchObject({ page: 2, limit: 20 }));
    const size = screen.getByRole('combobox', { name: 'Rows per page' });
    expect(
      within(size)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['20', '50', '100']);
    await user.selectOptions(size, '50');
    await waitFor(() => expect(lastView()[1]).toMatchObject({ page: 1, limit: 50 }));
  });

  it('shows the empty message when nothing matches', async () => {
    const user = userEvent.setup();
    view.mockResolvedValue({ data: { ...result, rows: [], summary: [] }, meta: { page: 1, limit: 20, total: 0, totalPages: 0 } });
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'View Report' }));
    expect(await screen.findByText('No records for these filters.')).toBeInTheDocument();
  });

  it('prints the on-screen page', async () => {
    const user = userEvent.setup();
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    renderAt();
    expect(await screen.findByRole('button', { name: /Print \/ Save as PDF/ })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'View Report' }));
    await screen.findByText('Ramesh Patil');
    await user.click(screen.getByRole('button', { name: /Print \/ Save as PDF/ }));
    expect(print).toHaveBeenCalled();
  });
});

describe('<ReportScreen> downloads', () => {
  it('downloads a READY export at once', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: /Download Excel/ }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('e1'));
    expect(doExport).toHaveBeenCalledWith('FARMER_REGISTRATIONS', {
      format: 'xlsx',
      filters: { from: istMonthStart(), to: istToday(), groupBy: 'date' },
    });
    expect(toastSuccess).toHaveBeenCalledWith('Download started');
    expect(screen.getByText(/Large files are prepared in the background/)).toBeInTheDocument();
  });

  it('announces a QUEUED export and refreshes My downloads', async () => {
    const user = userEvent.setup();
    doExport.mockResolvedValue(exp({ id: 'e2', status: 'QUEUED', rowCount: null, fileName: null, expiresAt: null, format: 'csv' }));
    renderAt();
    await screen.findByRole('region', { name: 'My downloads' });
    await waitFor(() => expect(listExports).toHaveBeenCalledTimes(1));
    expect(listExports).toHaveBeenCalledWith({ app: 'farmer', page: 1, limit: 10 }, expect.anything());
    await user.click(screen.getByRole('button', { name: /Download CSV/ }));
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith(BACKGROUND_EXPORT_MESSAGE));
    expect(download).not.toHaveBeenCalled();
    await waitFor(() => expect(listExports).toHaveBeenCalledTimes(2));
  });

  it('a new export takes My downloads back to page 1, where it is on top', async () => {
    const user = userEvent.setup();
    listExports.mockResolvedValue({ data: [exp()], meta: { page: 1, limit: 10, total: 15, totalPages: 2 } });
    doExport.mockResolvedValue(exp({ id: 'e2', status: 'QUEUED', rowCount: null, fileName: null, expiresAt: null, format: 'csv' }));
    renderAt();
    const panel = await screen.findByRole('region', { name: 'My downloads' });
    await user.click(await within(panel).findByRole('button', { name: 'Next page' }));
    await waitFor(() => expect(listExports).toHaveBeenLastCalledWith({ app: 'farmer', page: 2, limit: 10 }, expect.anything()));
    await user.click(screen.getByRole('button', { name: /Download CSV/ }));
    await waitFor(() => expect(toastInfo).toHaveBeenCalledWith(BACKGROUND_EXPORT_MESSAGE));
    await waitFor(() => expect(listExports).toHaveBeenLastCalledWith({ app: 'farmer', page: 1, limit: 10 }, expect.anything()));
  });

  it('shows export errors as a toast', async () => {
    const user = userEvent.setup();
    doExport.mockRejectedValue(new ApiError(422, 'VALIDATION_ERROR', 'There is nothing to export for these filters.'));
    renderAt();
    await user.click(await screen.findByRole('button', { name: /Download CSV/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('There is nothing to export for these filters.'));
  });

  it('has no download buttons or My downloads without the export permission', async () => {
    perms = ['reports_farmer:list', 'farmers:list'];
    types.mockResolvedValue([{ ...registrations, canExport: false }]);
    renderAt();
    expect(await screen.findByRole('button', { name: 'View Report' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Download Excel/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Download CSV/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Large files are prepared/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Print \/ Save as PDF/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'My downloads' })).not.toBeInTheDocument();
    expect(listExports).not.toHaveBeenCalled();
  });
});

describe('<ExportsPanel>', () => {
  it('lists own downloads with status, failure reason and a Download button for ready files', async () => {
    const user = userEvent.setup();
    listExports.mockResolvedValue(
      exportsPage([
        exp(),
        exp({ id: 'e3', status: 'FAILED', error: 'You no longer have access to this report.', fileName: null, rowCount: null }),
        exp({ id: 'e4', status: 'EXPIRED', format: 'csv', fileName: 'old.csv' }),
      ]),
    );
    renderAt();
    const panel = await screen.findByRole('region', { name: 'My downloads' });
    const ready = (await within(panel).findByText('farmer-registrations-20261201-20261211.xlsx')).closest('tr')!;
    expect(within(ready).getByText('Ready')).toBeInTheDocument();
    expect(within(ready).getByText('Excel')).toBeInTheDocument();
    expect(within(ready).getByText('1,200')).toBeInTheDocument();
    expect(within(panel).getByText('You no longer have access to this report.')).toBeInTheDocument();
    const expired = within(panel).getByText('old.csv').closest('tr')!;
    expect(within(expired).getByText('Expired')).toBeInTheDocument();
    expect(within(expired).queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();

    await user.click(within(ready).getByRole('button', { name: /Download Registrations/ }));
    await waitFor(() => expect(download).toHaveBeenCalledWith('e1'));
    expect(toastSuccess).toHaveBeenCalledWith('Download started');

    download.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'This file has expired. Prepare the report again.'));
    const calls = listExports.mock.calls.length;
    await user.click(within(ready).getByRole('button', { name: /Download Registrations/ }));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('This file has expired. Prepare the report again.'));
    await waitFor(() => expect(listExports.mock.calls.length).toBe(calls + 1));
  });

  it('polls every 10 s while an export is waiting and stops once none is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    listExports
      .mockResolvedValueOnce(exportsPage([exp({ status: 'QUEUED', fileName: null, rowCount: null })]))
      .mockResolvedValueOnce(exportsPage([exp({ status: 'PROCESSING', fileName: null, rowCount: null })]))
      .mockResolvedValue(exportsPage([exp()]));
    renderAt();
    expect(await screen.findByText('Waiting')).toBeInTheDocument();
    expect(listExports).toHaveBeenCalledTimes(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EXPORTS_POLL_MS);
    });
    expect(await screen.findByText('Preparing')).toBeInTheDocument();
    expect(listExports).toHaveBeenCalledTimes(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EXPORTS_POLL_MS);
    });
    expect(await screen.findByText('Ready')).toBeInTheDocument();
    expect(listExports).toHaveBeenCalledTimes(3);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EXPORTS_POLL_MS * 3);
    });
    expect(listExports).toHaveBeenCalledTimes(3);
  });

  it('highlights the ?export= download from the bell', async () => {
    listExports.mockResolvedValue(exportsPage([exp(), exp({ id: 'e9', title: 'Registrations again', fileName: 'again.xlsx' })]));
    renderAt('/reports/farmer?export=e9');
    const row = (await screen.findByText('again.xlsx')).closest('tr')!;
    expect(row.className).toMatch(/ring-accent-300/);
    expect(screen.getByText('farmer-registrations-20261201-20261211.xlsx').closest('tr')!.className).not.toMatch(/ring-accent-300/);
    expect(getExport).not.toHaveBeenCalled();
  });

  it('fetches a ?export= download that is not on the page, and says when it is gone', async () => {
    getExport.mockResolvedValueOnce(exp({ id: 'old', title: 'Older report', fileName: 'older.xlsx' }));
    const router = renderAt('/reports/farmer?export=old');
    const row = (await screen.findByText('older.xlsx')).closest('tr')!;
    expect(getExport).toHaveBeenCalledWith('old');
    expect(row.className).toMatch(/ring-accent-300/);
    expect(router.state.location.search).toBe('?export=old');

    getExport.mockRejectedValueOnce(new ApiError(404, 'NOT_FOUND', 'Export not found.'));
    await act(async () => {
      await router.navigate('/reports/farmer?export=gone');
    });
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('This download is no longer available.'));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('uses the officer family on the officer page', async () => {
    types.mockResolvedValue([{ ...registrations, type: 'OFFICER_TASKS', app: 'officer', title: 'Officer task' }]);
    renderAt('/reports/officer');
    expect(await screen.findByRole('heading', { name: 'Officer task' })).toBeInTheDocument();
    expect(types).toHaveBeenCalledWith('officer');
    await waitFor(() => expect(listExports).toHaveBeenCalledWith({ app: 'officer', page: 1, limit: 10 }, expect.anything()));
  });
});
