import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { Distributor } from '@/api/profiles.api';
import type { ChangeRequest, DistributorFullProfile, VerificationQueueItem } from '@/api/verification.api';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false };
const profile: DistributorFullProfile = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Green Agro',
  ownerName: 'Sunil More',
  mobile: '9876500001',
  email: null,
  gstin: '27ABCDE1234F1Z5',
  accountStatus: 'ACTIVE',
  loginEnabled: true,
  verificationStatus: 'PENDING_VERIFICATION',
  verificationRemarks: null,
  submittedAt: '2026-12-01T10:00:00.000Z',
  approvedAt: null,
  approvedBy: null,
  updatedAt: '2026-12-01T10:00:00.000Z',
  tier: { id: 't1', code: 'DSC', name: 'DSC', areaLevel: 'DIVISION' },
  parent: null,
  dateOfBirth: '1990-05-10',
  familyMobile: '9876500009',
  selfPhotoKey: 'uploads/dsp/self.jpg',
  shopPhotoKey: null,
  additionalPhotoKeys: ['uploads/dop/a.jpg'],
  licenseNumber: 'MH-FERT-2021-1234',
  licenseDocKey: 'uploads/dld/licence.pdf',
  addressLine: 'Shop 4, Market Yard',
  pinCode: '412207',
  mapAddress: 'Market Yard, Wagholi',
  village: { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune, Maharashtra' },
  latitude: 18.58,
  longitude: 73.98,
  landArea: 2.5,
  landUnit: { id: 'u1', name: 'Acre' },
  crops: [{ id: 'c1', name: 'Onion' }],
  isSctVedicUser: true,
  fieldOfficerAppointed: true,
  offices: [],
  fieldOfficers: [{ id: 'fo1', name: 'Ravi Patil', mobile: '9876500020' }],
  missing: ['shopPhotoKey'],
  history: [{ id: 'h1', action: 'SUBMITTED', remarks: null, actorName: 'Sunil More', createdAt: '2026-12-01T10:00:00.000Z' }],
  pendingChangeRequestId: null,
};
const item: VerificationQueueItem = {
  id: 'd1',
  code: 'DST-000001',
  businessName: 'Green Agro',
  ownerName: 'Sunil More',
  mobile: '9876500001',
  tier: { id: 't1', code: 'DSC', name: 'DSC' },
  parent: null,
  verificationStatus: 'PENDING_VERIFICATION',
  verificationRemarks: null,
  submittedAt: '2026-12-01T10:00:00.000Z',
  approvedAt: null,
  accountStatus: 'ACTIVE',
  village: { id: 'v1', name: 'Wagholi' },
  hasPendingChangeRequest: true,
};
const request: ChangeRequest = {
  id: 'cr1',
  status: 'PENDING',
  note: 'Moved to a bigger shop',
  remarks: null,
  distributor: { id: 'd1', code: 'DST-000001', businessName: 'Green Agro', ownerName: 'Sunil More', mobile: '9876500001' },
  fields: ['businessName', 'villageId', 'latitude', 'longitude'],
  changes: { businessName: 'Green Agro Traders', villageId: 'v2', latitude: 18.6, longitude: 74 },
  previous: { businessName: 'Green Agro', villageId: 'v1', latitude: 18.58, longitude: 73.98 },
  current: { businessName: 'Green Agro', villageId: 'v1', latitude: 18.58, longitude: 73.98 },
  profileUpdatedAt: '2026-12-01T12:00:00.000Z',
  villages: [
    { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune, Maharashtra' },
    { id: 'v2', name: 'Lonikand', path: 'Lonikand, Haveli, Pune, Maharashtra' },
  ],
  decidedBy: null,
  decidedAt: null,
  createdAt: '2026-12-02T09:00:00.000Z',
  updatedAt: '2026-12-02T09:00:00.000Z',
};

const queue = vi.fn();
const get = vi.fn();
const approve = vi.fn();
const reject = vi.fn();
const crList = vi.fn();
const crGet = vi.fn();
const crApprove = vi.fn();
const crReject = vi.fn();
const correct = vi.fn();
const openFile = vi.fn();
vi.mock('@/api/verification.api', async (orig) => ({
  ...(await orig<typeof import('@/api/verification.api')>()),
  verificationApi: {
    queue: (...a: unknown[]) => queue(...a),
    get: (...a: unknown[]) => get(...a),
    approve: (...a: unknown[]) => approve(...a),
    reject: (...a: unknown[]) => reject(...a),
  },
  changeRequestsApi: {
    list: (...a: unknown[]) => crList(...a),
    get: (...a: unknown[]) => crGet(...a),
    approve: (...a: unknown[]) => crApprove(...a),
    reject: (...a: unknown[]) => crReject(...a),
  },
  distributorsBusinessApi: { correct: (...a: unknown[]) => correct(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: vi.fn(async () => 'uploads/dop/new.jpg'),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: (...a: unknown[]) => openFile(...a) },
}));
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  tiersApi: { list: vi.fn(async () => [{ id: 't1', name: 'DSC' }]) },
}));
vi.mock('@/api/masters.api', async (orig) => ({
  ...(await orig<typeof import('@/api/masters.api')>()),
  mastersApi: { list: vi.fn(async () => [{ id: 'u1', type: 'land_unit', name: 'Acre', isActive: true }]) },
}));
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: vi.fn(async () => [{ id: 'c1', name: 'Onion', isActive: true }]) },
}));
vi.mock('@/api/locations.api', async (orig) => ({
  ...(await orig<typeof import('@/api/locations.api')>()),
  locationsApi: { options: vi.fn(async () => []) },
}));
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
  areas: [],
  subordinateCount: 0,
  farmerCount: 0,
  accountStatus: 'ACTIVE',
  verificationStatus: 'APPROVED',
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
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  distributorsApi: { list: vi.fn(async () => ({ data: [distributor], meta })), options: vi.fn(async () => []) },
  officersApi: { options: vi.fn(async () => []) },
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

const { DistributorVerificationPage } = await import('./DistributorVerificationPage');
const { DistributorsPage } = await import('./DistributorsPage');
const { ProfileReviewModal } = await import('./DistributorVerificationDialogs');

const renderAt = (el: React.ReactNode, url = '/') =>
  render(<RouterProvider router={createMemoryRouter([{ path: '/', element: el }], { initialEntries: [url] })} />);

async function openReview(user: ReturnType<typeof userEvent.setup>) {
  renderAt(<DistributorVerificationPage />);
  await user.click(await screen.findByText('Green Agro'));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText('Shop 4, Market Yard');
  return dialog;
}

describe('<DistributorVerificationPage>', () => {
  beforeEach(() => {
    perms = 'all';
    queue.mockReset().mockResolvedValue({ data: [item], meta });
    get.mockReset().mockResolvedValue(profile);
    approve.mockReset().mockResolvedValue({ ...profile, verificationStatus: 'APPROVED' });
    reject.mockReset().mockResolvedValue({ ...profile, verificationStatus: 'REJECTED' });
    crList.mockReset().mockResolvedValue({ data: [request], meta });
    crGet.mockReset().mockResolvedValue(request);
    crApprove.mockReset().mockResolvedValue({ ...request, status: 'APPROVED' });
    crReject.mockReset().mockResolvedValue({ ...request, status: 'REJECTED' });
    openFile.mockReset().mockResolvedValue(undefined);
    toastSuccess.mockReset();
  });

  it('lists profiles waiting for verification by default', async () => {
    renderAt(<DistributorVerificationPage />);
    expect(screen.getByRole('heading', { name: 'Profile Verification' })).toBeInTheDocument();
    expect(await screen.findByText('Green Agro')).toBeInTheDocument();
    expect(queue).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_VERIFICATION', sortBy: 'submittedAt' }),
      expect.anything(),
    );
    expect(screen.getByText('Change request pending')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pending Verification', pressed: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Profiles to verify', selected: true })).toBeInTheDocument();
  });

  it('shows the profile by sections with the missing-field warning, map link and licence document', async () => {
    const user = userEvent.setup();
    const dialog = await openReview(user);
    for (const s of [
      'Personal & contact',
      'Business & licence',
      'GST',
      'Address & map',
      'Offices',
      'Photos',
      'Agricultural details',
      'Field officers',
      'Verification history',
    ])
      expect(within(dialog).getByRole('region', { name: s })).toBeInTheDocument();
    expect(within(dialog).getByText(/Missing required fields: Shop front photo/)).toBeInTheDocument();
    expect(within(dialog).getByText(/age \d+/)).toBeInTheDocument();
    expect(within(dialog).getByText('Wagholi, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: /Open in Google Maps/ })).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=18.58,73.98',
    );
    expect(within(dialog).getByText(/Ravi Patil/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Open document' }));
    expect(openFile).toHaveBeenCalledWith('uploads/dld/licence.pdf');
  });

  it('rejects only with remarks, sending the version the admin saw', async () => {
    const user = userEvent.setup();
    const dialog = await openReview(user);
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    expect(within(dialog).getByText(/Give the reason \(5–500 characters\)/)).toBeInTheDocument();
    expect(reject).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Reason for rejection'), 'Licence copy is unreadable');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    expect(reject).toHaveBeenCalledWith('d1', { remarks: 'Licence copy is unreadable', expectedUpdatedAt: profile.updatedAt });
    expect(toastSuccess).toHaveBeenCalledWith('Green Agro: profile rejected');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(queue).toHaveBeenCalledTimes(2); // list refreshed
  });

  it('hides Approve without distributors:approve', async () => {
    perms = ['distributors:list', 'distributors:view', 'distributors:reject'];
    const user = userEvent.setup();
    const dialog = await openReview(user);
    expect(within(dialog).queryByRole('button', { name: 'Approve profile' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Reject' })).toBeInTheDocument();
  });

  it('approves; a 409 shows the server message and Reload fetches the profile again', async () => {
    approve.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The profile changed after you opened it.'));
    const user = userEvent.setup();
    const dialog = await openReview(user);
    await user.click(within(dialog).getByRole('button', { name: 'Approve profile' }));
    expect(approve).toHaveBeenCalledWith('d1', { expectedUpdatedAt: profile.updatedAt });
    expect(await within(dialog).findByText('The profile changed after you opened it.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(get).toHaveBeenCalledTimes(2);
    await user.click(within(dialog).getByRole('button', { name: 'Approve profile' }));
    expect(approve).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenCalledWith('Green Agro: profile approved');
  });

  it('shows no decision buttons once a profile is decided', async () => {
    get.mockResolvedValue({ ...profile, verificationStatus: 'APPROVED', approvedAt: '2026-12-03T10:00:00.000Z', approvedBy: 'Asha Admin' });
    const user = userEvent.setup();
    const dialog = await openReview(user);
    expect(within(dialog).queryByRole('button', { name: 'Approve profile' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });

  it('shows a change request as when-requested / current / requested values and approves it', async () => {
    const user = userEvent.setup();
    renderAt(<DistributorVerificationPage />, '/?tab=changes');
    expect(await screen.findByText('Firm name, Village, Map pin')).toBeInTheDocument();
    expect(crList).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING' }), expect.anything());
    const actions = await screen.findByRole('group', { name: 'Actions for the request of Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Review' }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Field', 'When requested', 'Current value', 'Requested value']);
    const firm = within(dialog).getByRole('rowheader', { name: 'Firm name' }).closest('tr')!;
    expect(within(firm).getAllByText('Green Agro')).toHaveLength(2); // when requested + current
    expect(within(firm).getByText('Green Agro Traders')).toBeInTheDocument();
    const village = within(dialog).getByRole('rowheader', { name: 'Village' }).closest('tr')!;
    expect(within(village).getAllByText('Wagholi, Haveli, Pune, Maharashtra')).toHaveLength(2);
    expect(within(village).getByText('Lonikand, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    const pin = within(dialog).getByRole('rowheader', { name: 'Map pin' }).closest('tr')!;
    expect(within(pin).getAllByRole('link', { name: /Open in Google Maps/ })[2]).toHaveAttribute(
      'href',
      'https://www.google.com/maps?q=18.6,74',
    );
    expect(within(dialog).getByText('Moved to a bigger shop')).toBeInTheDocument();
    expect(within(dialog).queryByText(/The profile changed after this request was made/)).not.toBeInTheDocument();
    expect(within(dialog).queryByText('Changed since the request')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve changes' }));
    expect(crApprove).toHaveBeenCalledWith('cr1', {
      expectedUpdatedAt: request.updatedAt,
      expectedProfileUpdatedAt: request.profileUpdatedAt,
    });
    expect(toastSuccess).toHaveBeenCalledWith('Green Agro: change request approved');
  });

  it('rejects a change request with remarks; no buttons without the permissions', async () => {
    const user = userEvent.setup();
    renderAt(<DistributorVerificationPage />, '/?tab=changes');
    await user.click(await screen.findByText('Firm name, Village, Map pin'));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await user.type(within(dialog).getByLabelText('Reason for rejection'), 'Abc');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    expect(crReject).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Reason for rejection'), ' – licence not renewed');
    await user.click(within(dialog).getByRole('button', { name: 'Confirm rejection' }));
    expect(crReject).toHaveBeenCalledWith('cr1', {
      remarks: 'Abc – licence not renewed',
      expectedUpdatedAt: request.updatedAt,
      expectedProfileUpdatedAt: request.profileUpdatedAt,
    });
  });

  it('flags fields corrected after the request was made and sends the profile version the admin saw', async () => {
    const drifted: ChangeRequest = {
      ...request,
      fields: ['businessName', 'licenseDocKey', 'villageId'],
      changes: { businessName: 'Green Agro Traders', licenseDocKey: 'uploads/dld/new.pdf', villageId: 'v2' },
      previous: { businessName: 'Green Agro', licenseDocKey: 'uploads/dld/licence.pdf', villageId: 'v1' },
      current: { businessName: 'Green Agro (Solapur)', licenseDocKey: 'uploads/dld/licence.pdf', villageId: 'v3' },
      villages: [...request.villages, { id: 'v3', name: 'Kesnand', path: 'Kesnand, Haveli, Pune, Maharashtra' }],
      profileUpdatedAt: '2026-12-03T08:00:00.000Z',
    };
    crList.mockResolvedValue({ data: [drifted], meta });
    crApprove.mockRejectedValueOnce(
      new ApiError(
        409,
        'CONFLICT',
        "The distributor's profile changed since you opened this request. Reload it and check the current values.",
      ),
    );
    crGet.mockResolvedValue({ ...drifted, profileUpdatedAt: '2026-12-04T08:00:00.000Z' });
    const user = userEvent.setup();
    renderAt(<DistributorVerificationPage />, '/?tab=changes');
    await user.click(await screen.findByText('Firm name, Licence document, Village'));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('The profile changed after this request was made — check the current values before approving.'),
    ).toBeInTheDocument();
    const firm = within(dialog).getByRole('rowheader', { name: 'Firm name' }).closest('tr')!;
    const current = within(firm).getAllByRole('cell')[1]!; // when requested | current | requested
    expect(within(current).getByText('Green Agro (Solapur)')).toBeInTheDocument();
    expect(within(current).getByText('Changed since the request')).toBeInTheDocument();
    const village = within(dialog).getByRole('rowheader', { name: 'Village' }).closest('tr')!;
    expect(within(village).getByText('Kesnand, Haveli, Pune, Maharashtra')).toBeInTheDocument();
    expect(within(village).getByText('Changed since the request')).toBeInTheDocument();
    // Unchanged since the request: no badge; documents open from every column.
    const doc = within(dialog).getByRole('rowheader', { name: 'Licence document' }).closest('tr')!;
    expect(within(doc).queryByText('Changed since the request')).not.toBeInTheDocument();
    expect(within(doc).getAllByRole('button', { name: 'Open document' })).toHaveLength(3);

    await user.click(within(dialog).getByRole('button', { name: 'Approve changes' }));
    expect(crApprove).toHaveBeenLastCalledWith('cr1', {
      expectedUpdatedAt: request.updatedAt,
      expectedProfileUpdatedAt: '2026-12-03T08:00:00.000Z',
    });
    expect(await within(dialog).findByText(/The distributor's profile changed since you opened this request/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(crGet).toHaveBeenCalledWith('cr1');
    await user.click(within(dialog).getByRole('button', { name: 'Approve changes' }));
    expect(crApprove).toHaveBeenLastCalledWith('cr1', {
      expectedUpdatedAt: request.updatedAt,
      expectedProfileUpdatedAt: '2026-12-04T08:00:00.000Z',
    });
    expect(toastSuccess).toHaveBeenCalledWith('Green Agro: change request approved');
  });

  it('offers no Review (menu or row click) without distributors:view', async () => {
    perms = ['distributors:list', 'distributors:approve', 'distributors:reject'];
    const user = userEvent.setup();
    renderAt(<DistributorVerificationPage />);
    await user.click(await screen.findByText('Green Agro'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Actions for Green Agro' })).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();

    await user.click(screen.getByRole('tab', { name: 'Change requests' }));
    await user.click(await screen.findByText('Firm name, Village, Map pin'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Actions for the request of Green Agro' })).not.toBeInTheDocument();
  });

  it('ignores a late profile answer for a row selected earlier', async () => {
    let resolveA!: (p: DistributorFullProfile) => void;
    get.mockImplementation((id: string) =>
      id === 'd1' ? new Promise((r) => (resolveA = r)) : Promise.resolve({ ...profile, id: 'd2', businessName: 'Blue Seeds' }),
    );
    const user = userEvent.setup();
    const { rerender } = render(<ProfileReviewModal distributor={{ id: 'd1', businessName: 'Green Agro' }} onClose={() => {}} />);
    rerender(<ProfileReviewModal distributor={{ id: 'd2', businessName: 'Blue Seeds' }} onClose={() => {}} />);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Business profile: Blue Seeds/)).toBeInTheDocument();
    await within(dialog).findByText('Shop 4, Market Yard');
    await act(async () => resolveA(profile));
    expect(within(dialog).queryByText(/Green Agro/)).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve profile' }));
    expect(approve).toHaveBeenCalledWith('d2', { expectedUpdatedAt: profile.updatedAt });
  });

  it('change request: decisions hidden for a viewer', async () => {
    perms = ['distributors:list', 'distributors:view'];
    const user = userEvent.setup();
    renderAt(<DistributorVerificationPage />, '/?tab=changes');
    await user.click(await screen.findByText('Firm name, Village, Map pin'));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('button', { name: 'Approve changes' })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Reject' })).not.toBeInTheDocument();
  });
});

describe('<DistributorsPage> business profile actions', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue({ ...profile, verificationStatus: 'APPROVED' });
    correct.mockReset().mockResolvedValue(profile);
    toastSuccess.mockReset();
  });

  it('corrects the business profile, sending only the changed fields', async () => {
    const user = userEvent.setup();
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Correct business profile' }));
    const dialog = await screen.findByRole('dialog');
    const family = await within(dialog).findByLabelText('Family mobile');
    await user.clear(family);
    await user.type(family, '98765 00011');
    await user.click(within(dialog).getByRole('button', { name: /Add office/ }));
    expect(within(dialog).queryByRole('button', { name: /Add office/ })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Office 1 name'), 'Main office');
    await user.type(within(dialog).getByLabelText('Office 1 address'), 'Station Road, Pune');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenCalledWith('d1', {
      familyMobile: '9876500011',
      offices: [{ name: 'Main office', address: 'Station Road, Pune' }],
      expectedUpdatedAt: profile.updatedAt,
    });
    expect(toastSuccess).toHaveBeenCalledWith('Green Agro: business profile corrected');
  });

  it('allows one office only; older profiles with more still show them and must be trimmed before saving offices', async () => {
    get.mockResolvedValue({
      ...profile,
      verificationStatus: 'APPROVED',
      offices: [
        { id: 'o1', name: 'Main office', address: 'Station Road, Pune' },
        { id: 'o2', name: 'Branch', address: 'Market Yard, Wagholi' },
      ],
    });
    const user = userEvent.setup();
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Correct business profile' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByDisplayValue('Branch')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: /Add office/ })).not.toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Office 2 name'), ' 2');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(within(dialog).getByText('Only one office can be added')).toBeInTheDocument();
    expect(correct).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Remove office 2' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenCalledWith('d1', {
      offices: [{ name: 'Main office', address: 'Station Road, Pune' }],
      expectedUpdatedAt: profile.updatedAt,
    });
  });

  it('checks the changed fields before sending and shows server field errors', async () => {
    correct.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
        { field: 'fieldOfficers.0.mobile', message: 'Already used by another Distributor' },
      ]),
    );
    const user = userEvent.setup();
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Correct business profile' }));
    const dialog = await screen.findByRole('dialog');
    const family = await within(dialog).findByLabelText('Family mobile');
    await user.clear(family);
    await user.type(family, '9876500001');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(within(dialog).getByText('Must differ from the registered mobile')).toBeInTheDocument();
    expect(correct).not.toHaveBeenCalled();
    await user.clear(family);
    const mobile = within(dialog).getByLabelText('Field officer 1 mobile');
    await user.clear(mobile);
    await user.type(mobile, '9876500030');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenCalledWith('d1', {
      familyMobile: null,
      fieldOfficers: [{ name: 'Ravi Patil', mobile: '9876500030' }],
      expectedUpdatedAt: profile.updatedAt,
    });
    expect(await within(dialog).findByText('Already used by another Distributor')).toBeInTheDocument();
  });

  async function openCorrect(user: ReturnType<typeof userEvent.setup>) {
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Correct business profile' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Family mobile');
    return dialog;
  }

  it('accepts land areas with up to 2 decimals that are not exact in floating point (1.1), and rejects 3 decimals', async () => {
    const user = userEvent.setup();
    const dialog = await openCorrect(user);
    const area = within(dialog).getByLabelText('Land area (optional)');
    await user.clear(area);
    await user.type(area, '1.123');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(within(dialog).getByText('More than 0, at most 100000, up to 2 decimals')).toBeInTheDocument();
    expect(correct).not.toHaveBeenCalled();
    await user.clear(area);
    await user.type(area, '1.1');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenCalledWith('d1', { landArea: 1.1, landUnitId: 'u1', expectedUpdatedAt: profile.updatedAt });
  });

  it('a 409 on save shows the server message and Reload loads the profile again', async () => {
    correct.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The profile changed after you opened it. Reload it and try again.'));
    get.mockResolvedValueOnce({ ...profile, verificationStatus: 'APPROVED' }).mockResolvedValueOnce({
      ...profile,
      verificationStatus: 'APPROVED',
      ownerName: 'Sunil R. More',
      updatedAt: '2026-12-05T10:00:00.000Z',
    });
    const user = userEvent.setup();
    const dialog = await openCorrect(user);
    const gstin = within(dialog).getByLabelText('GSTIN (optional)');
    await user.clear(gstin);
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenCalledWith('d1', { gstin: null, expectedUpdatedAt: profile.updatedAt });
    expect(await within(dialog).findByText('The profile changed after you opened it. Reload it and try again.')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    expect(await within(dialog).findByDisplayValue('Sunil R. More')).toBeInTheDocument();
    expect(get).toHaveBeenCalledTimes(2);
    expect(within(dialog).queryByRole('button', { name: 'Reload' })).not.toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('GSTIN (optional)'));
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    expect(correct).toHaveBeenLastCalledWith('d1', { gstin: null, expectedUpdatedAt: '2026-12-05T10:00:00.000Z' });
  });

  it('shows each photo once, inside its full-width upload box: the saved photo first, then the newly chosen one', async () => {
    const user = userEvent.setup();
    const dialog = await openCorrect(user);
    // Saved self photo: previewed inside the box (no separate thumbnail beside it).
    const saved = await within(dialog).findByAltText(/^Self photo.* preview$/);
    expect(saved).toHaveAttribute('src', 'blob:x');
    expect(saved.className).toContain('rounded-full');
    expect(within(dialog).queryByRole('button', { name: 'Open Self photo full size' })).not.toBeInTheDocument();
    expect(within(dialog).getAllByRole('img', { name: /Self photo/ })).toHaveLength(1);
    // No shop photo yet: an empty drop box, no "not uploaded" thumbnail.
    expect(within(dialog).queryByLabelText('Shop front photo: not uploaded')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^Shop front photo.*: drag and drop or browse$/ })).toBeInTheDocument();
    // Choosing a new self photo replaces the preview with the local copy, still one image.
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:new');
    try {
      await user.upload(
        within(dialog).getByLabelText(/^Self photo/, { selector: 'input' }),
        new File(['x'], 'me.png', { type: 'image/png' }),
      );
      await waitFor(() => expect(within(dialog).getByAltText(/^Self photo.* preview$/)).toHaveAttribute('src', 'blob:new'));
      expect(within(dialog).getAllByRole('img', { name: /Self photo/ })).toHaveLength(1);
      expect(within(dialog).getByText('me.png')).toBeInTheDocument();
    } finally {
      create.mockRestore();
    }
  });

  it('shows a server error keyed body.familyMobile next to the Family mobile field', async () => {
    correct.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'body.familyMobile', message: 'Already registered' }]),
    );
    const user = userEvent.setup();
    const dialog = await openCorrect(user);
    const family = within(dialog).getByLabelText('Family mobile');
    await user.clear(family);
    await user.type(family, '9876500012');
    await user.click(within(dialog).getByRole('button', { name: 'Save corrections' }));
    await within(dialog).findByText('Family mobile: Already registered');
    expect(family).toHaveAccessibleDescription('Already registered');
    expect(family).toHaveAttribute('aria-invalid', 'true');
  });

  it('opens the business profile read-only for an approved Distributor and hides the actions without permission', async () => {
    const user = userEvent.setup();
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    await user.click(within(actions).getByRole('button', { name: 'Business profile' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('MH-FERT-2021-1234')).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Approve profile' })).not.toBeInTheDocument();
  });

  it('hides Business profile / Correct without distributors:view / edit', async () => {
    perms = ['distributors:list'];
    renderAt(<DistributorsPage />);
    const actions = await screen.findByRole('group', { name: 'Actions for Green Agro' });
    expect(within(actions).getByRole('button', { name: 'Areas' })).toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Business profile' })).not.toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Correct business profile' })).not.toBeInTheDocument();
  });
});
