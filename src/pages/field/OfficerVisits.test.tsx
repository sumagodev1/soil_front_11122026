import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { AssignedVisit, AssignTargets, FieldOfficer, OfficerVisit, OfficerVisitDetail, OfficerVisitOptions } from '@/api/visits.api';
import { istWeekStart } from './officerVisitParts';
import { istToday } from './taskParts';
import { chooseValue, optionLabels } from '@/test/select';

const meta = { page: 1, limit: 20, total: 2, totalPages: 1 };
const officerRef = {
  id: 'of1',
  code: 'OFF-000001',
  name: 'Asha Patil',
  designation: { id: 'des1', name: 'Field Officer' },
  status: 'ACTIVE' as const,
};
const farmer = { id: 'fa1', code: 'FRM-000001', name: 'Ramesh Jadhav', mobile: '9876543210', villagePath: 'Wagholi, Haveli, Pune' };
const enquiry = {
  id: 'en1',
  personName: 'Sunil More',
  mobile: '9123456780',
  village: 'Lonikand',
  areaPath: 'Haveli, Pune',
  status: 'OPEN' as const,
};
const farmerVisit: OfficerVisit = {
  id: 'v1',
  visitedAt: '2026-12-10T05:00:00.000Z',
  officer: officerRef,
  visitType: 'EXISTING_FARMER',
  farmer,
  enquiry: null,
  assignedVisitId: null,
  purpose: { id: 'pu1', name: 'Crop Inspection' },
  criticalFollowUp: true,
  locationFlag: 'LOCATION_MISMATCH',
  distanceFromFarmM: 1250,
  photoCount: 2,
  thumbnailKey: 'fv/1.jpg',
  hasAdminRemarks: false,
};
const enquiryVisit: OfficerVisit = {
  ...farmerVisit,
  id: 'v2',
  visitType: 'ADMIN_ASSIGNED',
  farmer: null,
  enquiry,
  assignedVisitId: 'a2',
  criticalFollowUp: false,
  locationFlag: 'NOT_APPLICABLE',
  distanceFromFarmM: null,
  photoCount: 1,
  hasAdminRemarks: true,
};
const visitDetail: OfficerVisitDetail = {
  ...farmerVisit,
  activitiesPerformed: 'Checked the sugarcane plot for pests.',
  visitOutcome: 'Advised a spray next week.',
  nextFollowUpDate: '2026-12-20',
  remarks: 'Farmer was cooperative.',
  photos: [
    {
      fileKey: 'fv/1.jpg',
      latitude: 18.58,
      longitude: 73.98,
      accuracyM: 11,
      capturedAt: '2026-12-10T04:58:00.000Z',
      distanceFromFarmM: 1250,
    },
  ],
  location: { latitude: 18.58, longitude: 73.98, accuracyM: 11, address: 'Near the temple, Wagholi' },
  farmLocation: { latitude: 18.57, longitude: 73.97 },
  mismatchThresholdM: 500,
  adminRemarks: null,
  adminRemarksBy: null,
  adminRemarksAt: null,
  updatedAt: '2026-12-10T05:00:00.000Z',
};
const assignedRow: AssignedVisit = {
  id: 'a1',
  officer: officerRef,
  targetType: 'FARMER',
  farmer,
  enquiry: null,
  dueDate: '2026-12-15',
  instructions: 'Check the drip irrigation set-up.',
  status: 'ASSIGNED',
  assignedBy: { id: 'u1', name: 'Super Admin' },
  assignedAt: '2026-12-09T05:00:00.000Z',
  completedAt: null,
  completedVisitId: null,
  notCompletedAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
  updatedAt: '2026-12-09T05:00:00.000Z',
};
const completedAssigned: AssignedVisit = {
  ...assignedRow,
  id: 'a2',
  targetType: 'ENQUIRY',
  farmer: null,
  enquiry,
  instructions: 'Explain the soil testing service.',
  status: 'COMPLETED',
  completedAt: '2026-12-10T05:00:00.000Z',
  completedVisitId: 'v2',
};
const options: OfficerVisitOptions = {
  purposes: [
    { id: 'pu1', name: 'Crop Inspection', isActive: true },
    { id: 'pu2', name: 'Old Purpose', isActive: false },
  ],
  designations: [{ id: 'des1', name: 'Field Officer' }],
  districts: [{ id: 'd1', name: 'Pune', path: 'Pune, Pune Division, Maharashtra' }],
};
const fieldOfficers: FieldOfficer[] = [
  { id: 'of1', code: 'OFF-000001', name: 'Asha Patil', status: 'ACTIVE', designation: null, districts: [], hasLogin: true },
  { id: 'of2', code: 'OFF-000002', name: 'Vikas Shinde', status: 'ACTIVE', designation: null, districts: [], hasLogin: false },
];
const targets: AssignTargets = {
  farmers: [{ ...farmer, priority: 'CRITICAL' }],
  enquiries: [enquiry],
};

const list = vi.fn();
const counts = vi.fn();
const optionsFn = vi.fn();
const officers = vi.fn();
const exportVisits = vi.fn();
const getVisit = vi.fn();
const saveRemarks = vi.fn();
const assignedList = vi.fn();
const exportAssigned = vi.fn();
const targetsFn = vi.fn();
const create = vi.fn();
const getAssigned = vi.fn();
const cancel = vi.fn();
vi.mock('@/api/visits.api', async (orig) => ({
  ...(await orig<typeof import('@/api/visits.api')>()),
  officerVisitsApi: {
    options: () => optionsFn(),
    officers: (...a: unknown[]) => officers(...a),
    counts: () => counts(),
    list: (...a: unknown[]) => list(...a),
    export: (...a: unknown[]) => exportVisits(...a),
    get: (...a: unknown[]) => getVisit(...a),
    saveRemarks: (...a: unknown[]) => saveRemarks(...a),
  },
  assignedVisitsApi: {
    list: (...a: unknown[]) => assignedList(...a),
    export: (...a: unknown[]) => exportAssigned(...a),
    targets: (...a: unknown[]) => targetsFn(...a),
    create: (...a: unknown[]) => create(...a),
    get: (...a: unknown[]) => getAssigned(...a),
    cancel: (...a: unknown[]) => cancel(...a),
  },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn().mockResolvedValue('https://files.test/x'), open: vi.fn().mockResolvedValue(undefined) },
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

const { OfficerVisitsPage } = await import('./OfficerVisitsPage');

function renderAt(url = '/field/officer-visits') {
  const router = createMemoryRouter(
    [
      { path: '/field/officer-visits', element: <OfficerVisitsPage /> },
      { path: '/field/farmer-enquiries', element: <p>Enquiries page</p> },
      { path: '/profiles/farmers/:id', element: <p>Farmer page</p> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const lastQuery = () => list.mock.calls.at(-1)![0] as Record<string, unknown>;
const lastAssignedQuery = () => assignedList.mock.calls.at(-1)![0] as Record<string, unknown>;
const conflict = new ApiError(409, 'CONFLICT', 'This visit was changed by someone else. Reload it and try again.');

beforeEach(() => {
  perms = 'all';
  list.mockReset().mockResolvedValue({ data: [farmerVisit, enquiryVisit], meta });
  counts.mockReset().mockResolvedValue({
    visitsToday: 3,
    visitsThisWeek: 12,
    mismatchesThisWeek: 2,
    assignedOpen: 5,
    assignedNotCompleted: 1,
    openEnquiries: 7,
  });
  optionsFn.mockReset().mockResolvedValue(options);
  officers.mockReset().mockResolvedValue(fieldOfficers);
  exportVisits.mockReset().mockResolvedValue(undefined);
  exportAssigned.mockReset().mockResolvedValue(undefined);
  getVisit.mockReset().mockResolvedValue(visitDetail);
  saveRemarks.mockReset().mockImplementation(async (_id: string, body: { adminRemarks: string }) => ({
    ...visitDetail,
    adminRemarks: body.adminRemarks || null,
    adminRemarksBy: { id: 'u1', name: 'Super Admin' },
    adminRemarksAt: '2026-12-10T06:00:00.000Z',
    hasAdminRemarks: !!body.adminRemarks,
    updatedAt: '2026-12-10T06:00:00.000Z',
  }));
  assignedList.mockReset().mockResolvedValue({ data: [assignedRow, completedAssigned], meta });
  targetsFn.mockReset().mockResolvedValue(targets);
  create.mockReset().mockResolvedValue({ ...assignedRow, id: 'a9' });
  getAssigned.mockReset().mockImplementation(async (id: string) => (id === 'a2' ? completedAssigned : assignedRow));
  cancel.mockReset().mockResolvedValue({ ...assignedRow, status: 'CANCELLED', cancelledAt: '2026-12-10T06:00:00.000Z' });
  toastSuccess.mockReset();
  toastError.mockReset();
});

describe('<OfficerVisitsPage> visits tab', () => {
  it('lists visits with type, critical follow-up, location flag and distance; counts; default sort', async () => {
    renderAt();
    const row = (await screen.findByText('Ramesh Jadhav')).closest('tr')!;
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'visitedAt', sortOrder: 'desc', limit: 20 }), expect.anything());
    expect(within(row).getByText('Existing Farmer')).toBeInTheDocument();
    expect(within(row).getByText('Critical follow-up')).toBeInTheDocument();
    expect(within(row).getByText('Location Mismatch')).toBeInTheDocument();
    expect(within(row).getByText('1.3 km')).toBeInTheDocument();
    expect(within(row).getByText('Crop Inspection')).toBeInTheDocument();
    const other = screen.getByText('Sunil More').closest('tr')!;
    expect(within(other).getByText('Enquiry')).toBeInTheDocument();
    expect(within(other).getByText('Admin Assigned')).toBeInTheDocument();
    expect(within(other).getByText('Not Applicable')).toBeInTheDocument();
    expect(within(other).getByText('Added')).toBeInTheDocument();

    const chips = screen.getByRole('group', { name: 'Visit counts' });
    await waitFor(() => expect(within(chips).getByRole('button', { name: /Visits today/ })).toHaveTextContent('Visits today3'));
    expect(screen.getByRole('link', { name: '7' })).toHaveAttribute('href', '/field/farmer-enquiries?status=OPEN');
    expect(screen.queryByRole('tab', { name: 'Visits' })).toHaveAttribute('aria-selected', 'true');
  });

  it('filters and chips go to the server; an inverted range sends no request', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Ramesh Jadhav');
    await user.click(within(screen.getByRole('group', { name: 'Visit counts' })).getByRole('button', { name: /mismatches this week/i }));
    expect(lastQuery()).toMatchObject({ locationFlag: 'LOCATION_MISMATCH', from: istWeekStart(), to: istToday() });

    await user.selectOptions(screen.getByLabelText('Visit type'), 'NEW_FARMER_ENQUIRY');
    await waitFor(() =>
      expect(within(screen.getByLabelText('Purpose')).getByRole('option', { name: 'Old Purpose (inactive)' })).toBeInTheDocument(),
    );
    await user.selectOptions(screen.getByLabelText('Purpose'), 'pu2');
    await user.selectOptions(screen.getByLabelText('Critical follow-up'), 'true');
    await waitFor(() =>
      expect(optionLabels(screen.getByLabelText('Officer'))).toEqual(expect.arrayContaining([expect.stringMatching(/Vikas Shinde/)])),
    );
    chooseValue(screen.getByLabelText('Officer'), 'of2');
    chooseValue(screen.getByLabelText('Position'), 'des1');
    expect(lastQuery()).toMatchObject({
      visitType: 'NEW_FARMER_ENQUIRY',
      purposeId: 'pu2',
      criticalFollowUp: 'true',
      officerId: 'of2',
      designationId: 'des1',
    });
    expect(router.state.location.search).toContain('criticalFollowUp=true');

    const calls = list.mock.calls.length;
    fireEvent.change(screen.getByLabelText(/Visited from/), { target: { value: '2099-01-01' } });
    expect(await screen.findByText('Check the dates')).toBeInTheDocument();
    expect(list.mock.calls.length).toBe(calls);
  });

  it('Export sends the filters and the format', async () => {
    const user = userEvent.setup();
    renderAt('/field/officer-visits?visitType=EXISTING_FARMER');
    await screen.findByText('Ramesh Jadhav');
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: 'Excel (.xlsx)' }));
    expect(exportVisits).toHaveBeenCalledWith(expect.objectContaining({ visitType: 'EXISTING_FARMER', sortBy: 'visitedAt' }), 'xlsx');
    await waitFor(() => expect(toastSuccess).toHaveBeenCalledWith('Export downloaded'));
  });

  it('list permission only: no Open, Export or Assign Visit', async () => {
    perms = ['officer_visits:list'];
    renderAt();
    await screen.findByText('Ramesh Jadhav');
    expect(screen.queryByRole('button', { name: /Open visit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Export/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Assign Visit/ })).not.toBeInTheDocument();
  });
});

describe('<OfficerVisitsPage> assigned tab', () => {
  it('switches tab with a clean URL, lists assigned visits (newest assigned first) and filters them', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-visits?visitType=EXISTING_FARMER');
    await screen.findByText('Ramesh Jadhav');
    await user.click(screen.getByRole('tab', { name: 'Assigned Visits' }));
    expect(router.state.location.search).toBe('?tab=assigned');
    const row = (await screen.findByText('Check the drip irrigation set-up.', {}, { timeout: 2000 })).closest('tr')!;
    expect(assignedList).toHaveBeenCalledWith(expect.objectContaining({ sortBy: 'assignedAt', sortOrder: 'desc' }), expect.anything());
    expect(lastAssignedQuery()).not.toHaveProperty('visitType');
    expect(within(row).getByText('Assigned')).toBeInTheDocument();

    await user.click(within(screen.getByRole('group', { name: 'Status' })).getByRole('button', { name: 'Not Completed' }));
    expect(lastAssignedQuery()).toMatchObject({ status: 'NOT_COMPLETED' });
    await user.selectOptions(screen.getByLabelText('Target type'), 'ENQUIRY');
    expect(lastAssignedQuery()).toMatchObject({ targetType: 'ENQUIRY', status: 'NOT_COMPLETED' });
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await user.click(screen.getByRole('menuitem', { name: /CSV/ }));
    expect(exportAssigned).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'ENQUIRY', status: 'NOT_COMPLETED' }), 'csv');
  });

  it('the "Assigned open" chip opens the tab filtered to Assigned + Not Completed', async () => {
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Ramesh Jadhav');
    await waitFor(() => expect(screen.getByRole('button', { name: /Assigned open/ })).toHaveTextContent('5'));
    await user.click(screen.getByRole('button', { name: /Assigned open/ }));
    await waitFor(() => expect(lastAssignedQuery()).toMatchObject({ status: 'ASSIGNED,NOT_COMPLETED' }));
  });
});

describe('Assign Visit', () => {
  it('validates, loads the officer targets and creates the assigned visit', async () => {
    const user = userEvent.setup();
    const router = renderAt();
    await screen.findByText('Ramesh Jadhav');
    await user.click(screen.getByRole('button', { name: /Assign Visit/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign Visit' });
    expect(officers).toHaveBeenCalledWith({ activeOnly: true });

    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    expect(within(dialog).getByText('Choose an active officer.')).toBeInTheDocument();
    expect(within(dialog).getByText('Instructions is required.')).toBeInTheDocument();
    expect(create).not.toHaveBeenCalled();

    await waitFor(() =>
      expect(optionLabels(within(dialog).getByLabelText('Officer'))).toEqual(
        expect.arrayContaining([expect.stringMatching(/Vikas Shinde/)]),
      ),
    );
    chooseValue(within(dialog).getByLabelText('Officer'), 'of2');
    expect(within(dialog).getByText(/no app login yet/)).toBeInTheDocument();
    await waitFor(() => expect(targetsFn).toHaveBeenCalledWith({ officerId: 'of2' }));
    await user.click(await within(dialog).findByRole('button', { name: /Ramesh Jadhav/ }));
    expect(within(dialog).getByText('Critical')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: '2000-01-01' } });
    await user.type(within(dialog).getByLabelText('Instructions'), 'Short');
    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    expect(within(dialog).getByText('Due date cannot be in the past.')).toBeInTheDocument();
    expect(within(dialog).getByText('Instructions: at least 10 characters.')).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: '2099-01-01' } });
    await user.type(within(dialog).getByLabelText('Instructions'), ' and check the drip.');
    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith({
        officerId: 'of2',
        farmerId: 'fa1',
        enquiryId: null,
        dueDate: '2099-01-01',
        instructions: 'Short and check the drip.',
      }),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Visit assigned. The officer is notified.');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // Saved from the Visits tab: the Assigned Visits tab shows the new visit.
    expect(router.state.location.search).toBe('?tab=assigned');
  });

  it('enquiry target and server field errors', async () => {
    create.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'body.enquiryId', message: 'Choose an open enquiry of the selected officer.' },
      ]),
    );
    const user = userEvent.setup();
    renderAt();
    await screen.findByText('Ramesh Jadhav');
    await user.click(screen.getByRole('button', { name: /Assign Visit/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign Visit' });
    await waitFor(() =>
      expect(optionLabels(within(dialog).getByLabelText('Officer'))).toEqual(expect.arrayContaining([expect.stringMatching(/Asha Patil/)])),
    );
    chooseValue(within(dialog).getByLabelText('Officer'), 'of1');
    await user.click(within(dialog).getByRole('radio', { name: 'Farmer enquiry' }));
    await user.click(await within(dialog).findByRole('button', { name: /Sunil More/ }));
    fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: '2099-01-01' } });
    await user.type(within(dialog).getByLabelText('Instructions'), 'Meet the person and explain.');
    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    expect(await within(dialog).findByText('Choose an open enquiry of the selected officer.')).toBeInTheDocument();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ officerId: 'of1', farmerId: null, enquiryId: 'en1' }));
  });

  it('saved on the Assigned tab: back to page 1, newest assigned first, so the new visit is the top row', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-visits?tab=assigned&page=2&sortBy=dueDate&sortOrder=asc');
    await screen.findByText('Check the drip irrigation set-up.', {}, { timeout: 2000 });
    expect(lastAssignedQuery()).toMatchObject({ page: 2, sortBy: 'dueDate', sortOrder: 'asc' });

    await user.click(screen.getByRole('button', { name: /Assign Visit/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Assign Visit' });
    await waitFor(() =>
      expect(optionLabels(within(dialog).getByLabelText('Officer'))).toEqual(
        expect.arrayContaining([expect.stringMatching(/Vikas Shinde/)]),
      ),
    );
    chooseValue(within(dialog).getByLabelText('Officer'), 'of2');
    await user.click(await within(dialog).findByRole('button', { name: /Ramesh Jadhav/ }));
    fireEvent.change(within(dialog).getByLabelText('Due date'), { target: { value: '2099-01-01' } });
    await user.type(within(dialog).getByLabelText('Instructions'), 'Check the drip irrigation.');
    await user.click(within(dialog).getByRole('button', { name: 'Assign Visit' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await waitFor(() => expect(lastAssignedQuery()).toMatchObject({ page: 1, sortBy: 'assignedAt', sortOrder: 'desc' }));
    expect(router.state.location.search).toBe('?tab=assigned');
  });
});

describe('Visit detail', () => {
  it('?open= shows the visit proof and saves Admin Remarks with expectedUpdatedAt', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-visits?open=v1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit to Ramesh Jadhav' });
    expect(getVisit).toHaveBeenCalledWith('v1');
    expect(within(dialog).getByText('Checked the sugarcane plot for pests.')).toBeInTheDocument();
    expect(within(dialog).getByText('Near the temple, Wagholi')).toBeInTheDocument();
    expect(within(dialog).getByText('1.3 km from the farm')).toBeInTheDocument();
    expect(within(dialog).getByText('500 m (setting when saved)')).toBeInTheDocument();
    expect(within(dialog).getByRole('list', { name: 'Visit photos' })).toBeInTheDocument();
    expect(within(dialog).getByText('No admin remarks.')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Add admin remarks' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Admin remarks' }), 'Please share the soil report.');
    await user.click(within(dialog).getByRole('button', { name: 'Save remarks' }));
    await waitFor(() =>
      expect(saveRemarks).toHaveBeenCalledWith('v1', {
        adminRemarks: 'Please share the soil report.',
        expectedUpdatedAt: '2026-12-10T05:00:00.000Z',
      }),
    );
    expect(await within(dialog).findByText('Please share the soil report.')).toBeInTheDocument();
    expect(toastSuccess).toHaveBeenCalledWith('Admin remarks saved.');

    await user.click(within(dialog).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('');
  });

  it('a stale save shows the 409 with Reload; without edit there is no editor', async () => {
    saveRemarks.mockRejectedValueOnce(conflict);
    const user = userEvent.setup();
    renderAt('/field/officer-visits?open=v1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit to Ramesh Jadhav' });
    await user.click(within(dialog).getByRole('button', { name: 'Add admin remarks' }));
    await user.type(within(dialog).getByRole('textbox', { name: 'Admin remarks' }), 'Note');
    await user.click(within(dialog).getByRole('button', { name: 'Save remarks' }));
    expect(await within(dialog).findByText(/changed by someone else/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(getVisit).toHaveBeenCalledTimes(2));
  });

  it('without officer_visits:edit there is no remarks editor', async () => {
    perms = ['officer_visits:list', 'officer_visits:view'];
    renderAt('/field/officer-visits?open=v1');
    const dialog = await screen.findByRole('dialog', { name: 'Visit to Ramesh Jadhav' });
    expect(within(dialog).queryByRole('button', { name: /admin remarks/ })).not.toBeInTheDocument();
  });

  it('?open= without officer_visits:view: a toast and the parameter is removed', async () => {
    perms = ['officer_visits:list'];
    const router = renderAt('/field/officer-visits?open=v1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this visit'));
    expect(router.state.location.search).toBe('');
    expect(getVisit).not.toHaveBeenCalled();
  });

  it('a 403 on load closes the dialog with the access toast', async () => {
    getVisit.mockRejectedValueOnce(new ApiError(403, 'FORBIDDEN', 'Forbidden'));
    renderAt('/field/officer-visits?open=v1');
    await waitFor(() => expect(toastError).toHaveBeenCalledWith('You do not have access to this visit'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('Assigned visit detail', () => {
  it('?assigned= opens it; Cancel asks for an optional reason and cancels', async () => {
    const user = userEvent.setup();
    const router = renderAt('/field/officer-visits?tab=assigned&assigned=a1');
    const dialog = await screen.findByRole('dialog', { name: 'Assigned visit: Ramesh Jadhav' });
    expect(getAssigned).toHaveBeenCalledWith('a1');
    expect(within(dialog).getByText('Check the drip irrigation set-up.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel assigned visit' }));
    const confirm = await screen.findByRole('dialog', { name: 'Cancel assigned visit?' });
    await user.type(within(confirm).getByLabelText('Reason (optional)'), 'Farmer travelling');
    await user.click(within(confirm).getByRole('button', { name: 'Cancel visit' }));
    await waitFor(() => expect(cancel).toHaveBeenCalledWith('a1', { reason: 'Farmer travelling' }));
    expect(toastSuccess).toHaveBeenCalledWith('Assigned visit cancelled. The officer is notified.');
    const back = await screen.findByRole('dialog', { name: 'Assigned visit: Ramesh Jadhav' });
    expect(within(back).getByText('Cancelled', { selector: 'span' })).toBeInTheDocument();
    expect(within(back).queryByRole('button', { name: 'Cancel assigned visit' })).not.toBeInTheDocument();
    await user.click(within(back).getByRole('button', { name: 'Done' }));
    expect(router.state.location.search).toBe('?tab=assigned');
  });

  it('a completed assigned visit opens its completing visit', async () => {
    getVisit.mockResolvedValue({ ...visitDetail, id: 'v2', farmer: null, enquiry, visitType: 'ADMIN_ASSIGNED', assignedVisitId: 'a2' });
    const user = userEvent.setup();
    renderAt('/field/officer-visits?tab=assigned&assigned=a2');
    const dialog = await screen.findByRole('dialog', { name: 'Assigned visit: Sunil More' });
    expect(within(dialog).queryByRole('button', { name: 'Cancel assigned visit' })).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'View completing visit' }));
    expect(await screen.findByRole('dialog', { name: 'Visit to Sunil More' })).toBeInTheDocument();
    expect(getVisit).toHaveBeenCalledWith('v2');
  });
});
