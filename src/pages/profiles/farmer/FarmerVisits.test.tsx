import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { FarmerDetail } from '@/api/farmerManagement.api';
import type {
  FarmerVisitRequest,
  FarmerVisitRequestDetail,
  FarmerVisits,
  FarmVisit,
  FarmVisitDetail,
  OfficerVisit,
} from '@/api/visits.api';
import type { OfficerVisitDetailModalProps } from '@/pages/field/OfficerVisitDetailModal';

const farmer = {
  id: 'f1',
  code: 'FRM-000001',
  mobile: '9876500002',
  status: 'ACTIVE',
  statusReason: null,
  loginEnabled: true,
  userId: 'u1',
  user: { id: 'u1', username: 'ganesh', name: 'Ganesh Pawar' },
  createdAt: '2026-12-01T05:00:00.000Z',
  updatedAt: '2026-12-05T05:00:00.000Z',
  deletedAt: null,
  name: 'Ganesh Pawar',
  firstName: 'Ganesh',
  lastName: 'Pawar',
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
  photoKey: null,
  whatsappConfirmed: false,
  whatsappConfirmedAt: null,
  address: null,
  farmAddress: null,
  consentAt: null,
  language: 'mr',
  isNew: false,
  lastLoginAt: null,
} as FarmerDetail;

const ref = { id: 'f1', code: 'FRM-000001', name: 'Ganesh Pawar', mobile: '9876500002', villagePath: 'Wagholi, Haveli, Pune' };
const distributor = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Wagholi Krushi',
  ownerName: 'Ramesh Jadhav',
  tier: { id: 't1', name: 'Sr. FSC' },
  mobile: '9876500020',
  accountStatus: 'ACTIVE' as const,
};
const officer = { id: 'o1', code: 'OFF-000001', name: 'Sachin Patil', designation: null, status: 'ACTIVE' as const };
const request: FarmerVisitRequest = {
  id: 'r1',
  farmer: ref,
  distributor,
  visitDate: '2026-12-12',
  visitDay: 'Saturday',
  note: 'Please check the yellow leaves',
  status: 'SCHEDULED',
  scheduledOn: '2026-12-08T04:00:00.000Z',
  farmerDoneAt: null,
  distributorDoneAt: null,
  notCompletedAt: null,
  cancelledAt: null,
  cancelledBy: null,
  cancelReason: null,
};
const requestDetail: FarmerVisitRequestDetail = { ...request, farmerDone: null, distributorDone: null };
const visit: FarmVisit = {
  id: 'v1',
  visitedAt: '2026-12-09T08:02:00.000Z',
  distributor,
  farmer: ref,
  purpose: { id: 'p1', name: 'Crop Inspection' },
  photoCount: 1,
  thumbnailKey: 'uploads/fv/1.jpg',
  distanceFromFarmM: 120,
  locationFlag: 'OK',
  farmerRequestId: null,
  taskId: null,
  linkedTaskId: null,
};
const visitDetail: FarmVisitDetail = {
  ...visit,
  remarks: 'All good on the farm.',
  photos: [
    {
      fileKey: 'uploads/fv/1.jpg',
      latitude: 18.58,
      longitude: 73.97,
      accuracyM: 9,
      capturedAt: '2026-12-09T08:00:00.000Z',
      distanceFromFarmM: 120,
    },
  ],
  location: { latitude: 18.58, longitude: 73.97, accuracyM: 9, address: null },
  farmLocation: { latitude: 18.5801, longitude: 73.9701 },
  mismatchThresholdM: 500,
  task: null,
  farmerRequest: null,
};
const officerVisit: OfficerVisit = {
  id: 'ov1',
  visitedAt: '2026-12-07T06:00:00.000Z',
  officer,
  visitType: 'ADMIN_ASSIGNED',
  farmer: ref,
  enquiry: null,
  assignedVisitId: 'a1',
  purpose: { id: 'op1', name: 'Critical Farmer Follow-up' },
  criticalFollowUp: true,
  locationFlag: 'LOCATION_MISMATCH',
  distanceFromFarmM: 1500,
  photoCount: 2,
  thumbnailKey: null,
  hasAdminRemarks: true,
};
const all: FarmerVisits = { requests: [request], distributorVisits: [visit], officerVisits: [officerVisit] };

const get = vi.fn();
const assignments = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignments: (...a: unknown[]) => assignments(...a),
  },
}));
const visitsGet = vi.fn();
const farmVisitGet = vi.fn();
const requestGet = vi.fn();
vi.mock('@/api/visits.api', async (orig) => ({
  ...(await orig<typeof import('@/api/visits.api')>()),
  farmerVisitsApi: { get: (...a: unknown[]) => visitsGet(...a) },
  farmVisitsApi: { get: (...a: unknown[]) => farmVisitGet(...a) },
  farmerVisitRequestsApi: { get: (...a: unknown[]) => requestGet(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  filesApi: { url: vi.fn(async () => 'blob:photo'), open: vi.fn(async () => undefined) },
}));
// The Officer visit dialog belongs to the other engineer: a stand-in with the fixed props.
vi.mock('@/pages/field/OfficerVisitDetailModal', () => ({
  OfficerVisitDetailModal: ({ visitId, onClose }: OfficerVisitDetailModalProps) =>
    visitId ? (
      <div role="dialog" aria-label="Officer visit">
        Officer visit {visitId}
        <button type="button" onClick={onClose}>
          Close visit
        </button>
      </div>
    ) : null,
}));
let perms: string[] | 'all' = 'all';
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (k: string) => perms === 'all' || perms.includes(k),
    isSuperAdmin: perms === 'all',
    scopeOf: () => 'ALL',
  }),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { FarmerDetailPage } = await import('./FarmerDetailPage');

const renderAt = (url: string) =>
  render(
    <RouterProvider
      router={createMemoryRouter([{ path: '/profiles/farmers/:id', element: <FarmerDetailPage /> }], { initialEntries: [url] })}
    />,
  );

describe('Farmer record: Visits tab (step 18b)', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignments.mockReset().mockResolvedValue([]);
    visitsGet.mockReset().mockResolvedValue(all);
    farmVisitGet.mockReset().mockResolvedValue(visitDetail);
    requestGet.mockReset().mockResolvedValue(requestDetail);
  });

  it('shows the tab after Meetings with farmers:view and a visit list permission; no later-steps note', async () => {
    perms = ['farmers:view', 'officer_visits:list', 'meetings:list', 'invoices:list'];
    renderAt('/profiles/farmers/f1');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    const tabs = screen.getAllByRole('tab').map((t) => t.textContent);
    expect(tabs.indexOf('Visits')).toBe(tabs.indexOf('Meetings') + 1);
    expect(tabs.indexOf('Purchases')).toBe(tabs.indexOf('Visits') + 1);
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
    expect(visitsGet).not.toHaveBeenCalled();
  });

  it('hides the tab without a visit list permission, without farmers:view, and for a deleted farmer', async () => {
    perms = ['farmers:view', 'farm_visits:view', 'officer_visits:view'];
    const first = renderAt('/profiles/farmers/f1?tab=visits');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Visits' })).not.toBeInTheDocument();
    first.unmount();

    perms = ['farm_visits:list', 'officer_visits:list'];
    const second = renderAt('/profiles/farmers/f1?tab=visits');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Visits' })).not.toBeInTheDocument();
    second.unmount();

    perms = 'all';
    get.mockResolvedValue({ ...farmer, deletedAt: '2026-12-08T05:00:00.000Z' });
    renderAt('/profiles/farmers/f1?tab=visits');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Visits' })).not.toBeInTheDocument();
    expect(visitsGet).not.toHaveBeenCalled();
  });

  it('lists the three parts and opens each kind of record', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=visits');
    const requests = await screen.findByRole('region', { name: 'Visit requests' });
    expect(visitsGet).toHaveBeenCalledWith('f1');
    expect(screen.getByRole('tab', { name: 'Visits', selected: true })).toBeInTheDocument();
    expect(screen.getByText('All distributor visits are completely FREE OF COST.')).toBeInTheDocument();
    expect(within(requests).getByText('Saturday')).toBeInTheDocument();
    expect(within(requests).getByText('Scheduled')).toBeInTheDocument();
    expect(within(requests).getByText('Please check the yellow leaves')).toBeInTheDocument();
    // The farmer column is left out on the farmer's own record.
    expect(within(requests).queryByText('FRM-000001', { exact: false })).not.toBeInTheDocument();

    const distributorVisits = screen.getByRole('region', { name: 'Distributor farm visits' });
    expect(within(distributorVisits).getByText('Crop Inspection')).toBeInTheDocument();
    expect(within(distributorVisits).getByText('120 m')).toBeInTheDocument();
    expect(within(distributorVisits).getByText('OK')).toBeInTheDocument();

    const officerVisits = screen.getByRole('region', { name: 'Officer visits' });
    expect(within(officerVisits).getByText('Sachin Patil')).toBeInTheDocument();
    expect(within(officerVisits).getByText('Admin Assigned')).toBeInTheDocument();
    expect(within(officerVisits).getByText('Critical follow-up')).toBeInTheDocument();
    expect(within(officerVisits).getByText('1.5 km')).toBeInTheDocument();
    expect(within(officerVisits).getByText('Location Mismatch')).toBeInTheDocument();
    expect(within(officerVisits).getByText('Added')).toBeInTheDocument();

    await user.click(within(requests).getByRole('button', { name: /Open visit request of Ganesh Pawar/ }));
    const req = await screen.findByRole('dialog', { name: 'Farmer visit request' });
    expect(requestGet).toHaveBeenCalledWith('r1');
    expect(await within(req).findByText('Not marked by the farmer.')).toBeInTheDocument();
    await user.click(within(req).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(within(distributorVisits).getByRole('button', { name: /Open visit to Ganesh Pawar/ }));
    const v = await screen.findByRole('dialog', { name: 'Farm visit' });
    expect(await within(v).findByText('All good on the farm.')).toBeInTheDocument();
    expect(farmVisitGet).toHaveBeenCalledWith('v1');
    await user.click(within(v).getByRole('button', { name: 'Done' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    await user.click(within(officerVisits).getByRole('button', { name: /Open officer visit of Sachin Patil/ }));
    expect(await screen.findByRole('dialog', { name: 'Officer visit' })).toHaveTextContent('Officer visit ov1');
  });

  it('hides the parts the caller may not list and the Open buttons without view permissions', async () => {
    perms = ['farmers:view', 'officer_visits:list'];
    visitsGet.mockResolvedValue({ requests: null, distributorVisits: null, officerVisits: [officerVisit] });
    renderAt('/profiles/farmers/f1?tab=visits');
    const officerVisits = await screen.findByRole('region', { name: 'Officer visits' });
    expect(screen.queryByRole('region', { name: 'Visit requests' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Distributor farm visits' })).not.toBeInTheDocument();
    expect(screen.queryByText('All distributor visits are completely FREE OF COST.')).not.toBeInTheDocument();
    expect(within(officerVisits).queryByRole('button', { name: /Open/ })).not.toBeInTheDocument();
  });

  it('shows an empty part and a load error with Retry', async () => {
    const user = userEvent.setup();
    visitsGet.mockRejectedValueOnce(new ApiError(500, 'INTERNAL', 'Something went wrong'));
    renderAt('/profiles/farmers/f1?tab=visits');
    expect(await screen.findByText('Something went wrong')).toBeInTheDocument();
    visitsGet.mockResolvedValueOnce({ requests: [], distributorVisits: [visit], officerVisits: [] });
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No visit requests')).toBeInTheDocument();
    expect(screen.getByText('No officer visits')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Distributor farm visits' })).getByText('(1)')).toBeInTheDocument();
  });
});
