import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type {
  ActivityEvent,
  AssignmentChange,
  AssignmentOptions,
  FarmerActivity,
  FarmerDetail,
  FarmerDocument,
  FarmerVideo,
  PrivateNote,
} from '@/api/farmerManagement.api';
import { chooseValue, optionLabels } from '@/test/select';

const farmer: FarmerDetail = {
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
  dateOfBirth: '1980-05-10',
  villageId: 'v1',
  village: { id: 'v1', name: 'Wagholi', code: null },
  villagePath: 'Wagholi, Haveli, Pune, Maharashtra',
  officerId: 'o1',
  officer: { id: 'o1', code: 'OFF-0001', name: 'Ravi Patil' },
  distributorId: 'd1',
  distributor: { id: 'd1', code: 'DST-000001', businessName: 'Green Agro' },
  farmLatitude: 18.5,
  farmLongitude: 73.9,
  source: 'APP',
  photoKey: 'uploads/farmer/photo.jpg',
  whatsappConfirmed: true,
  whatsappConfirmedAt: '2026-12-01T05:00:00.000Z',
  address: 'Near the temple',
  farmAddress: 'Gat 12, Wagholi',
  consentAt: '2026-12-01T05:00:00.000Z',
  language: 'mr',
  isNew: true,
  lastLoginAt: null,
};
const history: AssignmentChange[] = [
  {
    id: 'a1',
    kind: 'OFFICER',
    from: { id: 'o0', code: 'OFF-0000', name: 'Sunil More' },
    to: { id: 'o1', code: 'OFF-0001', name: 'Ravi Patil' },
    reason: 'Officer moved district',
    source: 'REASSIGN',
    batchId: null,
    changedBy: { id: 'a', name: 'Asha Admin' },
    createdAt: '2026-12-04T05:00:00.000Z',
  },
];
const options: AssignmentOptions = {
  village: { id: 'v1', name: 'Wagholi', path: 'Wagholi, Haveli, Pune, Maharashtra' },
  officers: [
    { id: 'o1', code: 'OFF-0001', name: 'Ravi Patil', districts: ['Pune'], anyDistrict: false },
    { id: 'o2', code: 'OFF-0002', name: 'Meena Joshi', districts: [], anyDistrict: true },
  ],
  distributors: [{ id: 'd1', code: 'DST-000001', businessName: 'Green Agro', tier: { code: 'SR_FSC', name: 'Sr. FSC' } }],
};
const doc = (over: Partial<FarmerDocument>): FarmerDocument => ({
  id: 'doc1',
  type: 'FARM_PHOTO',
  fileKey: 'uploads/farm/a.jpg',
  fileName: 'a.jpg',
  mimeType: 'image/jpeg',
  sizeBytes: 1000,
  uploadDate: '2026-12-05',
  reportDate: null,
  labName: null,
  purchaseDate: null,
  note: null,
  uploadedBy: null,
  uploadedByFarmer: true,
  hiddenByFarmerAt: null,
  createdAt: '2026-12-05T05:00:00.000Z',
  ...over,
});
const activityPage: FarmerActivity = {
  summary: {
    registeredAt: '2026-12-01T05:00:00.000Z',
    source: 'APP',
    firstLoginAt: null,
    lastLoginAt: null,
    plantationDate: null,
    schedule: null,
    education: null,
  },
  events: [
    { id: 'audit:1', type: 'REGISTERED', at: '2026-12-01T05:00:00.000Z', title: 'Registered in the Farmer App', actor: null, data: {} },
  ],
  /** Opaque cursor "<ISO at>|<event id>": passed back unchanged as `before`. */
  nextBefore: '2026-12-01T05:00:00.000Z|audit:1',
};
const note = (over: Partial<PrivateNote>): PrivateNote => ({
  id: 'n1',
  body: 'Prefers calls after 6 pm',
  createdBy: { id: 'a', name: 'Asha Admin' },
  createdAt: '2026-12-02T05:00:00.000Z',
  updatedBy: null,
  updatedAt: '2026-12-02T05:00:00.000Z',
  edited: false,
  canEdit: true,
  ...over,
});
const video: FarmerVideo = {
  id: 'vid1',
  url: 'https://www.youtube.com/watch?v=abcdefghijk',
  videoId: 'abcdefghijk',
  title: 'Drip irrigation basics',
  thumbnailUrl: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
  addedBy: { id: 'a', name: 'Asha Admin' },
  createdAt: '2026-12-03T05:00:00.000Z',
  updatedAt: '2026-12-03T05:00:00.000Z',
};

const get = vi.fn();
const assignmentOptions = vi.fn();
const reassign = vi.fn();
const assignments = vi.fn();
const activity = vi.fn();
const notes = vi.fn();
const addNote = vi.fn();
const editNote = vi.fn();
const noteVersions = vi.fn();
const videos = vi.fn();
const previewVideo = vi.fn();
const addVideo = vi.fn();
const editVideo = vi.fn();
const removeVideo = vi.fn();
const documents = vi.fn();
const addDocuments = vi.fn();
const forProfile = vi.fn();
const uploadFile = vi.fn();
vi.mock('@/api/farmerManagement.api', async (orig) => ({
  ...(await orig<typeof import('@/api/farmerManagement.api')>()),
  farmerManagementApi: {
    get: (...a: unknown[]) => get(...a),
    assignmentOptions: (...a: unknown[]) => assignmentOptions(...a),
    reassign: (...a: unknown[]) => reassign(...a),
    assignments: (...a: unknown[]) => assignments(...a),
    activity: (...a: unknown[]) => activity(...a),
    notes: (...a: unknown[]) => notes(...a),
    addNote: (...a: unknown[]) => addNote(...a),
    editNote: (...a: unknown[]) => editNote(...a),
    noteVersions: (...a: unknown[]) => noteVersions(...a),
    videos: (...a: unknown[]) => videos(...a),
    previewVideo: (...a: unknown[]) => previewVideo(...a),
    addVideo: (...a: unknown[]) => addVideo(...a),
    editVideo: (...a: unknown[]) => editVideo(...a),
    removeVideo: (...a: unknown[]) => removeVideo(...a),
    documents: (...a: unknown[]) => documents(...a),
    addDocuments: (...a: unknown[]) => addDocuments(...a),
  },
}));
vi.mock('@/api/content.api', async (orig) => ({
  ...(await orig<typeof import('@/api/content.api')>()),
  contentApi: { forProfile: (...a: unknown[]) => forProfile(...a) },
}));
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: (...a: unknown[]) => uploadFile(...a),
  filesApi: { url: vi.fn(async () => 'blob:x'), open: vi.fn(async () => undefined) },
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

const { FarmerDetailPage } = await import('./FarmerDetailPage');
const { formatDay } = await import('./farmerParts');

const renderAt = (url = '/profiles/farmers/f1') =>
  render(
    <RouterProvider
      router={createMemoryRouter(
        [
          { path: '/profiles/farmers/:id', element: <FarmerDetailPage /> },
          { path: '/profiles/farmers', element: <p>Farmer list</p> },
        ],
        { initialEntries: [url] },
      )}
    />,
  );

describe('<FarmerDetailPage>', () => {
  beforeEach(() => {
    perms = 'all';
    get.mockReset().mockResolvedValue(farmer);
    assignmentOptions.mockReset().mockResolvedValue(options);
    reassign.mockReset().mockResolvedValue({ ...farmer, officerId: 'o2', officer: { id: 'o2', code: 'OFF-0002', name: 'Meena Joshi' } });
    assignments.mockReset().mockResolvedValue(history);
    activity.mockReset().mockResolvedValue(activityPage);
    notes.mockReset().mockResolvedValue([]);
    addNote.mockReset();
    editNote.mockReset();
    noteVersions.mockReset().mockResolvedValue([]);
    videos.mockReset().mockResolvedValue([video]);
    previewVideo.mockReset();
    addVideo.mockReset();
    editVideo.mockReset();
    removeVideo.mockReset().mockResolvedValue({ data: null });
    documents.mockReset().mockResolvedValue([]);
    addDocuments.mockReset().mockResolvedValue([doc({ id: 'new' })]);
    forProfile.mockReset().mockResolvedValue({ hasLogin: true, items: [] });
    uploadFile.mockReset().mockResolvedValue('uploads/soil/r.pdf');
    toastSuccess.mockReset();
  });

  it('shows every tab and Reassign to a Super Admin', async () => {
    renderAt();
    expect(await screen.findByRole('heading', { name: 'Ganesh Pawar' })).toBeInTheDocument();
    for (const name of [
      'Profile',
      'Location & documents',
      'Farms & plantations',
      'Schedule',
      'Education',
      'Activity',
      'Private notes',
      'My videos',
    ])
      expect(screen.getByRole('tab', { name })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Profile', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reassign/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Farmers/ })).toHaveAttribute('href', '/profiles/farmers');
    expect(screen.queryByText(/Later steps/)).not.toBeInTheDocument();
  });

  it('hides Private notes without farmer_notes:view, Education without edu_farmer:view and Reassign without farmers:edit', async () => {
    perms = ['farmers:view'];
    renderAt('/profiles/farmers/f1?tab=notes');
    await screen.findByRole('heading', { name: 'Ganesh Pawar' });
    expect(screen.queryByRole('tab', { name: 'Private notes' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: 'Education' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'My videos' })).toBeInTheDocument();
    // A hidden tab in the URL falls back to the profile.
    expect(screen.getByRole('tab', { name: 'Profile', selected: true })).toBeInTheDocument();
    expect(notes).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /Reassign/ })).not.toBeInTheDocument();
  });

  it('shows the notes and education tabs with their own permissions', async () => {
    perms = ['farmers:view', 'farmer_notes:view', 'edu_farmer:view'];
    renderAt('/profiles/farmers/f1?tab=education');
    expect(await screen.findByRole('tab', { name: 'Education', selected: true })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Private notes' })).toBeInTheDocument();
    await waitFor(() => expect(forProfile).toHaveBeenCalledWith('farmer', 'f1'));
    expect(await screen.findByText('Nothing to complete')).toBeInTheDocument();
  });

  it('renders the record fields and the assignment history', async () => {
    renderAt();
    const personal = await screen.findByRole('region', { name: 'Personal details' });
    expect(within(personal).getByText('FRM-000001')).toBeInTheDocument();
    expect(within(personal).getByText('Marathi')).toBeInTheDocument();
    const contact = screen.getByRole('region', { name: 'Contact' });
    expect(within(contact).getByText(/^Yes, confirmed/)).toBeInTheDocument();
    expect(within(contact).getByText('Near the temple')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'App account' })).getByText('Never')).toBeInTheDocument(); // last login
    // Header card: photo and key facts.
    expect(screen.getByRole('button', { name: 'Open Farmer photo full size' })).toBeInTheDocument();
    expect(within(screen.getByLabelText('Key facts')).getByText('Never logged in')).toBeInTheDocument();
    expect(screen.getByText('New')).toBeInTheDocument();
    expect(screen.getByText('Self-registered')).toBeInTheDocument();
    const assigned = screen.getByRole('region', { name: 'Assigned to' });
    expect(within(assigned).getByText('Ravi Patil (OFF-0001)')).toBeInTheDocument();
    expect(within(assigned).getByText('Green Agro (DST-000001)')).toBeInTheDocument();
    const hist = screen.getByRole('region', { name: 'Assignment history' });
    expect(await within(hist).findByText(/Sunil More \(OFF-0000\)/)).toBeInTheDocument();
    expect(within(hist).getByText('“Officer moved district”')).toBeInTheDocument();
    expect(within(hist).getByText(/Reassigned · Asha Admin/)).toBeInTheDocument();
    expect(assignments).toHaveBeenCalledWith('f1');
  });

  it('labels an Officer / Distributor change the farmer made in the Farmer App', async () => {
    assignments.mockResolvedValue([
      {
        ...history[0],
        id: 'a2',
        kind: 'DISTRIBUTOR',
        from: { id: 'd0', code: 'DST-000000', name: 'Old Agro' },
        to: { id: 'd1', code: 'DST-000001', name: 'Green Agro' },
        reason: null,
        source: 'FARMER_APP',
        changedBy: { id: 'u1', name: 'Ganesh Pawar' },
      },
    ]);
    renderAt();
    const hist = await screen.findByRole('region', { name: 'Assignment history' });
    expect(await within(hist).findByText(/Farmer App · Ganesh Pawar/)).toBeInTheDocument();
    expect(within(hist).queryByText(/FARMER_APP/)).not.toBeInTheDocument();
  });

  it('reassigns with a reason and the record version, then reloads the history', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: /Reassign/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Reassign Ganesh Pawar' });
    expect(assignmentOptions).toHaveBeenCalledWith('f1');
    const officer = await within(dialog).findByLabelText('Officer');
    expect(optionLabels(officer)).toContain('Ravi Patil (OFF-0001) (current)');

    // Nothing chosen and no reason.
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }));
    expect(within(dialog).getByText('Choose a new officer or distributor')).toBeInTheDocument();
    expect(within(dialog).getByText('Reason: at least 5 characters')).toBeInTheDocument();

    chooseValue(officer, 'o2');
    await user.type(within(dialog).getByLabelText('Reason'), 'odd');
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }));
    expect(within(dialog).getByText('Reason: at least 5 characters')).toBeInTheDocument();
    expect(reassign).not.toHaveBeenCalled();

    await user.type(within(dialog).getByLabelText('Reason'), ' area change');
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }));
    await waitFor(() =>
      expect(reassign).toHaveBeenCalledWith('f1', { officerId: 'o2', reason: 'odd area change', expectedUpdatedAt: farmer.updatedAt }),
    );
    expect(toastSuccess).toHaveBeenCalledWith('Ganesh Pawar: reassigned');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(screen.getByRole('region', { name: 'Assigned to' })).getByText('Meena Joshi (OFF-0002)')).toBeInTheDocument();
    await waitFor(() => expect(assignments).toHaveBeenCalledTimes(2));
  });

  it('shows a 409 with Reload on reassign', async () => {
    const user = userEvent.setup();
    reassign.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The farmer was changed meanwhile. Reload and try again.'));
    renderAt();
    await user.click(await screen.findByRole('button', { name: /Reassign/ }));
    const dialog = await screen.findByRole('dialog');
    chooseValue(await within(dialog).findByLabelText('Officer'), 'o2');
    await user.type(within(dialog).getByLabelText('Reason'), 'Area change');
    await user.click(within(dialog).getByRole('button', { name: 'Reassign' }));
    expect(await within(dialog).findByText(/changed meanwhile/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(within(dialog).queryByText(/changed meanwhile/)).not.toBeInTheDocument();
  });

  it('groups documents by upload date, marks farmer-hidden ones and filters by type', async () => {
    const user = userEvent.setup();
    documents.mockResolvedValue([
      doc({ id: 'p1', fileName: 'field.jpg', hiddenByFarmerAt: '2026-12-06T05:00:00.000Z' }),
      doc({ id: 'p2', fileName: 'crop.jpg' }),
      doc({
        id: 's1',
        type: 'SOIL_REPORT',
        fileKey: 'uploads/soil/r.pdf',
        fileName: 'report.pdf',
        uploadDate: '2026-11-20',
        labName: 'Pune Lab',
      }),
    ]);
    renderAt('/profiles/farmers/f1?tab=location');
    const recent = await screen.findByRole('region', { name: `Uploaded ${formatDay('2026-12-05')}` });
    expect(within(recent).getByText('field.jpg')).toBeInTheDocument();
    expect(within(recent).getByText('crop.jpg')).toBeInTheDocument();
    expect(within(recent).getAllByText('Hidden by farmer')).toHaveLength(1);
    const older = screen.getByRole('region', { name: `Uploaded ${formatDay('2026-11-20')}` });
    expect(within(older).getByText('Lab: Pune Lab')).toBeInTheDocument();
    expect(within(older).getByRole('button', { name: 'Open document' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Open in Google Maps/ })).toBeInTheDocument();
    expect(screen.getByText('Gat 12, Wagholi')).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText('Document type'), 'SOIL_REPORT');
    await waitFor(() => expect(documents).toHaveBeenLastCalledWith('f1', 'SOIL_REPORT'));
  });

  it('uploads documents through the upload helper (farmers:edit)', async () => {
    const user = userEvent.setup();
    renderAt('/profiles/farmers/f1?tab=location');
    await user.click(await screen.findByRole('button', { name: /Upload/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Upload documents' });
    const file = new File(['%PDF'], 'report.pdf', { type: 'application/pdf' });
    await user.upload(within(dialog).getByLabelText('Files'), file);
    expect(within(dialog).getByText('report.pdf')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Lab name'), 'Pune Lab');
    await user.click(within(dialog).getByRole('button', { name: 'Upload' }));
    await waitFor(() =>
      expect(addDocuments).toHaveBeenCalledWith('f1', {
        type: 'SOIL_REPORT',
        fileKeys: ['uploads/soil/r.pdf'],
        reportDate: null,
        labName: 'Pune Lab',
        note: null,
      }),
    );
    expect(uploadFile).toHaveBeenCalledWith('SOIL_REPORT', file);
    expect(toastSuccess).toHaveBeenCalledWith('1 file added');
    await waitFor(() => expect(documents).toHaveBeenCalledTimes(2));
  });

  it('hides the upload without farmers:edit', async () => {
    perms = ['farmers:view'];
    renderAt('/profiles/farmers/f1?tab=location');
    await screen.findByRole('region', { name: 'Documents' });
    await waitFor(() => expect(documents).toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: /Upload/ })).not.toBeInTheDocument();
  });

  it('shows the journey summary with null states and loads older events with the opaque nextBefore cursor', async () => {
    const user = userEvent.setup();
    activity.mockResolvedValueOnce(activityPage).mockResolvedValueOnce({
      ...activityPage,
      events: [
        // Already shown on the first page: appended only once (defensive de-duplication by id).
        activityPage.events[0]!,
        {
          id: 'assign:1',
          type: 'OFFICER_CHANGED',
          at: '2026-11-30T05:00:00.000Z',
          title: 'Officer set to Ravi Patil',
          actor: null,
          data: {},
        },
      ],
      nextBefore: null,
    });
    renderAt('/profiles/farmers/f1?tab=activity');
    const summary = await screen.findByRole('region', { name: 'Journey summary' });
    // No plantation yet: plantation date, compliance and the three activity counts.
    expect(within(summary).getAllByText('No plantation yet')).toHaveLength(5);
    expect(within(summary).getAllByText('No app login')).toHaveLength(2);
    expect(within(summary).getByText('Never')).toBeInTheDocument();
    expect(activity).toHaveBeenCalledWith('f1', { limit: 50 });

    const timeline = screen.getByRole('region', { name: 'Timeline' });
    expect(within(timeline).getByText('Registered in the Farmer App')).toBeInTheDocument();
    await user.click(within(timeline).getByRole('button', { name: 'Load older' }));
    expect(await within(timeline).findByText('Officer set to Ravi Patil')).toBeInTheDocument();
    // The cursor goes back exactly as received, never re-formatted as a date.
    expect(activity).toHaveBeenLastCalledWith('f1', { before: '2026-12-01T05:00:00.000Z|audit:1', limit: 50 });
    expect(within(timeline).getAllByText('Registered in the Farmer App')).toHaveLength(1);
    expect(within(timeline).getAllByRole('listitem')).toHaveLength(2);
    expect(within(timeline).queryByRole('button', { name: 'Load older' })).not.toBeInTheDocument();
  });

  it('shows education counts when the farmer has a login', async () => {
    activity.mockResolvedValue({
      ...activityPage,
      summary: {
        ...activityPage.summary,
        plantationDate: '2026-10-20',
        schedule: { completed: 3, missed: 1, upcoming: 2, compliancePercent: 75 },
        education: {
          videos: { total: 4, completed: 1, inProgress: 2, notStarted: 1 },
          articles: { total: 2, completed: 2, inProgress: 0, notStarted: 0 },
        },
      },
      nextBefore: null,
    });
    renderAt('/profiles/farmers/f1?tab=activity');
    const summary = await screen.findByRole('region', { name: 'Journey summary' });
    expect(within(summary).getByText('1 of 4 completed')).toBeInTheDocument();
    expect(within(summary).getByText('2 of 2 completed')).toBeInTheDocument();
    expect(within(summary).getByText('75%')).toBeInTheDocument();
    const stat = (label: string) => within(summary).getByText(label).nextElementSibling;
    expect(stat('Plantation date')).toHaveTextContent(formatDay('2026-10-20'));
    expect(within(summary).getByText('Earliest active plantation')).toBeInTheDocument();
    expect(stat('Completed activities')).toHaveTextContent('3');
    expect(stat('Missed activities')).toHaveTextContent('1');
    expect(stat('Upcoming activities')).toHaveTextContent('2');
    expect(within(summary).queryByText('No plantation yet')).not.toBeInTheDocument();
  });

  it('falls back when only harvested plantations remain and nothing is due yet', async () => {
    activity.mockResolvedValue({
      ...activityPage,
      summary: {
        ...activityPage.summary,
        plantationDate: null,
        schedule: { completed: 0, missed: 0, upcoming: 0, compliancePercent: null },
      },
      nextBefore: null,
    });
    renderAt('/profiles/farmers/f1?tab=activity');
    const summary = await screen.findByRole('region', { name: 'Journey summary' });
    expect(within(summary).getByText('Plantation date').nextElementSibling).toHaveTextContent('No active plantation');
    expect(within(summary).getByText('Compliance').nextElementSibling).toHaveTextContent('—');
    expect(within(summary).getByText('Nothing due yet')).toBeInTheDocument();
    expect(within(summary).getByText('Completed activities').nextElementSibling).toHaveTextContent('0');
    expect(within(summary).queryByText('No plantation yet')).not.toBeInTheDocument();
  });

  it('renders the schedule event types on the timeline', async () => {
    const ev = (id: string, type: ActivityEvent['type'], title: string): ActivityEvent => ({
      id,
      type,
      at: '2026-12-09T05:00:00.000Z',
      title,
      actor: null,
      data: {},
    });
    activity.mockResolvedValue({
      ...activityPage,
      events: [
        ev('e1', 'PLANTATION_REGISTERED', 'Registered Tomato on Home field'),
        ev('e2', 'LATE_REGISTRATION', 'Late registration: 3 activities missed before registration'),
        ev('e3', 'ACTIVITY_COMPLETED', 'Completed First irrigation'),
        ev('e4', 'ACTIVITY_MISSED', 'Missed Fertiliser dose'),
        ev('e5', 'FOLLOW_UP_REMARK', 'Follow-up remark on Fertiliser dose'),
        ev('e6', 'PLANTATION_CORRECTED', 'Plantation date corrected'),
        ev('e7', 'PLANTATION_HARVESTED', 'Tomato marked harvested'),
      ],
      nextBefore: null,
    });
    renderAt('/profiles/farmers/f1?tab=activity');
    const timeline = await screen.findByRole('region', { name: 'Timeline' });
    const badge = (title: string) => within(timeline).getByText(title).closest('li')!.querySelector('span')!;
    expect(badge('Registered Tomato on Home field')).toHaveTextContent('Plantation');
    expect(badge('Late registration: 3 activities missed before registration')).toHaveTextContent('Late registration');
    expect(badge('Completed First irrigation')).toHaveTextContent('Activity done');
    expect(badge('Missed Fertiliser dose')).toHaveTextContent('Missed');
    expect(badge('Follow-up remark on Fertiliser dose')).toHaveTextContent('Follow-up');
    expect(badge('Plantation date corrected')).toHaveTextContent('Correction');
    expect(badge('Tomato marked harvested')).toHaveTextContent('Harvested');
  });

  it('adds and edits private notes; canEdit false hides Edit; shows versions', async () => {
    const user = userEvent.setup();
    notes.mockResolvedValue([
      note({ id: 'n1', edited: true, updatedBy: { id: 'a', name: 'Asha Admin' }, updatedAt: '2026-12-03T05:00:00.000Z' }),
      note({ id: 'n2', body: 'Written by another admin', canEdit: false }),
    ]);
    addNote.mockResolvedValue(note({ id: 'n3', body: 'Called about the soil report' }));
    editNote.mockResolvedValue(note({ id: 'n1', body: 'Prefers calls after 7 pm', edited: true }));
    noteVersions.mockResolvedValue([
      { id: 'ver1', body: 'Prefers calls in the morning', editedBy: { id: 'a', name: 'Asha Admin' }, editedAt: '2026-12-03T05:00:00.000Z' },
    ]);
    renderAt('/profiles/farmers/f1?tab=notes');

    const other = (await screen.findByText('Written by another admin')).closest('li')!;
    expect(within(other).queryByRole('button', { name: 'Edit note' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('New note'), 'Called about the soil report');
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    await waitFor(() => expect(addNote).toHaveBeenCalledWith('f1', 'Called about the soil report'));
    expect(await screen.findByText('Called about the soil report')).toBeInTheDocument();
    expect(screen.getByLabelText('New note')).toHaveValue('');

    const mine = screen.getByText('Prefers calls after 6 pm').closest('li')!;
    await user.click(within(mine).getByRole('button', { name: 'Edit note' }));
    const box = within(mine).getByLabelText('Edit note', { selector: 'textarea' });
    await user.clear(box);
    await user.type(box, 'Prefers calls after 7 pm');
    await user.click(within(mine).getByRole('button', { name: 'Save note' }));
    await waitFor(() =>
      expect(editNote).toHaveBeenCalledWith('f1', 'n1', {
        body: 'Prefers calls after 7 pm',
        expectedUpdatedAt: '2026-12-03T05:00:00.000Z',
      }),
    );
    expect(await screen.findByText('Prefers calls after 7 pm')).toBeInTheDocument();

    const edited = screen.getByText('Prefers calls after 7 pm').closest('li')!;
    await user.click(within(edited).getByRole('button', { name: 'Earlier versions' }));
    const dialog = await screen.findByRole('dialog', { name: 'Earlier versions' });
    expect(await within(dialog).findByText('Prefers calls in the morning')).toBeInTheDocument();
    expect(noteVersions).toHaveBeenCalledWith('f1', 'n1');
  });

  it('hides the add-note box without farmer_notes:create', async () => {
    perms = ['farmers:view', 'farmer_notes:view'];
    notes.mockResolvedValue([note({ canEdit: false })]);
    renderAt('/profiles/farmers/f1?tab=notes');
    expect(await screen.findByText('Prefers calls after 6 pm')).toBeInTheDocument();
    expect(screen.queryByLabelText('New note')).not.toBeInTheDocument();
  });

  it('shows a 409 with Reload when a note changed meanwhile', async () => {
    const user = userEvent.setup();
    notes.mockResolvedValue([note({})]);
    editNote.mockRejectedValueOnce(new ApiError(409, 'CONFLICT', 'The note was edited meanwhile'));
    renderAt('/profiles/farmers/f1?tab=notes');
    const item = (await screen.findByText('Prefers calls after 6 pm')).closest('li')!;
    await user.click(within(item).getByRole('button', { name: 'Edit note' }));
    await user.type(within(item).getByLabelText('Edit note', { selector: 'textarea' }), '!');
    await user.click(within(item).getByRole('button', { name: 'Save note' }));
    expect(await within(item).findByText('The note was edited meanwhile')).toBeInTheDocument();
    await user.click(within(item).getByRole('button', { name: 'Reload' }));
    await waitFor(() => expect(notes).toHaveBeenCalledTimes(2));
  });

  it('previews then adds a video, shows the server URL error on the field and removes with confirm', async () => {
    const user = userEvent.setup();
    previewVideo
      .mockRejectedValueOnce(
        new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [
          { field: 'body.url', message: 'Enter a youtube.com or youtu.be video link' },
        ]),
      )
      .mockResolvedValueOnce({
        videoId: 'zyxwvutsrqp',
        url: 'https://www.youtube.com/watch?v=zyxwvutsrqp',
        title: 'Soil testing at home',
        thumbnailUrl: 'https://i.ytimg.com/vi/zyxwvutsrqp/hqdefault.jpg',
      });
    addVideo.mockResolvedValue({ ...video, id: 'vid2', videoId: 'zyxwvutsrqp', title: 'Soil testing, step by step' });
    renderAt('/profiles/farmers/f1?tab=videos');
    expect(await screen.findByText('Drip irrigation basics')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Add video/ }));
    const link = screen.getByLabelText('YouTube link');
    await user.type(link, 'https://vimeo.com/123');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(await screen.findByText('Enter a youtube.com or youtu.be video link')).toBeInTheDocument();
    expect(link).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Add video' })).toBeDisabled();

    await user.clear(link);
    await user.type(link, 'https://youtu.be/zyxwvutsrqp');
    await user.click(screen.getByRole('button', { name: 'Preview' }));
    expect(previewVideo).toHaveBeenLastCalledWith('https://youtu.be/zyxwvutsrqp');
    const title = await screen.findByLabelText('Title');
    expect(title).toHaveValue('Soil testing at home');
    expect(screen.getByRole('img', { name: 'Video thumbnail' })).toHaveAttribute('src', 'https://i.ytimg.com/vi/zyxwvutsrqp/hqdefault.jpg');
    await user.clear(title);
    await user.type(title, 'Soil testing, step by step');
    await user.click(screen.getByRole('button', { name: 'Add video' }));
    await waitFor(() =>
      expect(addVideo).toHaveBeenCalledWith('f1', {
        url: 'https://www.youtube.com/watch?v=zyxwvutsrqp',
        title: 'Soil testing, step by step',
      }),
    );
    expect(await screen.findByText('Soil testing, step by step')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Remove Drip irrigation basics' }));
    const confirm = await screen.findByRole('dialog', { name: 'Remove video' });
    expect(removeVideo).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(removeVideo).toHaveBeenCalledWith('f1', 'vid1'));
    await waitFor(() => expect(screen.queryByText('Drip irrigation basics')).not.toBeInTheDocument());
  });

  it('edits a video title', async () => {
    const user = userEvent.setup();
    editVideo.mockResolvedValue({ ...video, title: 'Drip irrigation, part 1' });
    renderAt('/profiles/farmers/f1?tab=videos');
    await user.click(await screen.findByRole('button', { name: 'Edit title of Drip irrigation basics' }));
    const box = screen.getByLabelText('Video title');
    await user.clear(box);
    await user.type(box, 'Drip irrigation, part 1');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(editVideo).toHaveBeenCalledWith('f1', 'vid1', { title: 'Drip irrigation, part 1' }));
    expect(await screen.findByText('Drip irrigation, part 1')).toBeInTheDocument();
  });

  it('lists videos read-only without farmers:edit', async () => {
    perms = ['farmers:view'];
    renderAt('/profiles/farmers/f1?tab=videos');
    expect(await screen.findByText('Drip irrigation basics')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Add video/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove/ })).not.toBeInTheDocument();
  });

  it('shows Not Found for an unknown farmer', async () => {
    get.mockRejectedValue(new ApiError(404, 'NOT_FOUND', 'Farmer not found'));
    renderAt('/profiles/farmers/nope');
    expect(await screen.findByText(/not found/i)).toBeInTheDocument();
    expect(assignments).not.toHaveBeenCalled();
  });
});
