import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Officer } from '@/api/profiles.api';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false };
const officer = (over: Partial<Officer> = {}): Officer => ({
  id: 'o1',
  code: 'OFF-000001',
  mobile: '9876500010',
  status: 'ACTIVE',
  statusReason: null,
  loginEnabled: true,
  userId: null,
  user: null,
  createdAt: '2026-12-08T05:00:00.000Z',
  updatedAt: '2026-12-08T05:00:00.000Z',
  deletedAt: null,
  name: 'Ravi Patil',
  firstName: 'Ravi',
  lastName: 'Patil',
  email: null,
  designationId: null,
  designation: null,
  districts: [],
  farmerCount: 0,
  distributorCount: 0,
  employeeId: 'EMP-1',
  photoKey: null,
  dateOfBirth: null,
  address: null,
  ...over,
});

const listOfficers = vi.fn();
const setStatus = vi.fn();
const createOfficer = vi.fn();
vi.mock('@/api/profiles.api', async (orig) => ({
  ...(await orig<typeof import('@/api/profiles.api')>()),
  officersApi: {
    list: (...a: unknown[]) => listOfficers(...a),
    setStatus: (...a: unknown[]) => setStatus(...a),
    create: (...a: unknown[]) => createOfficer(...a),
    options: vi.fn(async () => []),
    linkableUsers: vi.fn(async () => []),
  },
}));
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  designationsApi: { list: vi.fn(async () => []) },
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
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: vi.fn(async () => 'officer-photos/p1.jpg'),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { OfficersPage } = await import('./OfficersPage');

function renderPage(url: string | { pathname: string; state: unknown } = '/') {
  const router = createMemoryRouter(
    [
      { path: '/', element: <OfficersPage /> },
      { path: '/profiles/officers', element: <OfficersPage /> },
    ],
    { initialEntries: [url] },
  );
  render(<RouterProvider router={router} />);
  return router;
}
const createFor = {
  userId: 'u-9',
  firstName: 'Asha',
  lastName: 'Kale',
  email: 'asha@example.com',
  mobile: '+91 98765 43210',
  username: 'asha.k',
};
const lastQuery = () => listOfficers.mock.calls.at(-1)![0] as Record<string, unknown>;

describe('<OfficersPage>', () => {
  beforeEach(() => {
    perms = 'all';
    listOfficers.mockReset().mockResolvedValue({ data: [officer()], meta });
    setStatus.mockReset().mockImplementation(async (_id: string, change: Record<string, unknown>) => officer(change as Partial<Officer>));
  });

  it('suspends an active officer from the Status switch, with a reason', async () => {
    const user = userEvent.setup();
    renderPage();
    const toggle = await screen.findByRole('switch', { name: 'Suspend Ravi Patil' });
    expect(toggle).toBeChecked();
    const actions = screen.getByRole('group', { name: 'Actions for Ravi Patil' });
    expect(within(actions).queryByRole('button', { name: 'Suspend' })).not.toBeInTheDocument();
    expect(within(actions).queryByRole('button', { name: 'Reactivate' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Deactivate & reassign' })).toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Turn login off' })).toBeInTheDocument();

    await user.click(toggle);
    const dialog = await screen.findByRole('dialog', { name: 'Suspend: Ravi Patil' });
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await within(dialog).findByText('Give a reason (at least 3 characters).')).toBeInTheDocument();
    expect(setStatus).not.toHaveBeenCalled();
    await user.type(within(dialog).getByLabelText('Reason'), 'On long leave');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(setStatus).toHaveBeenCalledWith('o1', { status: 'SUSPENDED', reason: 'On long leave' });
    expect(await screen.findByRole('switch', { name: 'Reactivate Ravi Patil' })).not.toBeChecked();
  });

  it('reactivates a suspended officer from the switch without a reason, and a deactivated one with a reason', async () => {
    listOfficers.mockResolvedValue({
      data: [
        officer({ status: 'SUSPENDED', statusReason: 'Leave' }),
        officer({ id: 'o2', code: 'OFF-000002', name: 'Meena Shah', status: 'DEACTIVATED' }),
      ],
      meta: { ...meta, total: 2 },
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('switch', { name: 'Reactivate Ravi Patil' }));
    let dialog = await screen.findByRole('dialog', { name: 'Reactivate: Ravi Patil' });
    expect(within(dialog).queryByLabelText('Reason')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate' }));
    expect(setStatus).toHaveBeenCalledWith('o1', { status: 'ACTIVE' });

    await user.click(await screen.findByRole('switch', { name: 'Reactivate Meena Shah' }));
    dialog = await screen.findByRole('dialog', { name: 'Reactivate: Meena Shah' });
    await user.type(within(dialog).getByLabelText('Reason'), 'Back from leave');
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate' }));
    expect(setStatus).toHaveBeenLastCalledWith('o2', { status: 'ACTIVE', reason: 'Back from leave' });
  });

  it('keeps the switch off and disabled for a status the old actions could not change', async () => {
    listOfficers.mockResolvedValue({ data: [officer({ status: 'PENDING' })], meta });
    renderPage();
    expect(await screen.findByRole('switch', { name: 'Reactivate Ravi Patil' })).toBeDisabled();
    expect(screen.getByText('Pending approval')).toBeInTheDocument();
  });

  it('shows the status without a switch without officers:edit', async () => {
    perms = ['officers:list'];
    renderPage();
    const row = (await screen.findByText('Ravi Patil')).closest('tr')!;
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    expect(within(row).getByText('Active')).toBeInTheDocument();
  });

  it('has no Deleted switch, and ?show=deleted still lists the live officers', async () => {
    renderPage('/?show=deleted');
    expect(await screen.findByText('Ravi Patil')).toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(lastQuery()).not.toHaveProperty('deleted');
    expect(lastQuery()).not.toHaveProperty('show');
    const actions = screen.getByRole('group', { name: 'Actions for Ravi Patil' });
    expect(within(actions).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  describe('Create officer profile from Access Control → Users (router state createFor)', () => {
    beforeEach(() => {
      createOfficer.mockReset().mockResolvedValue(officer({ id: 'o9', userId: 'u-9' }));
      if (!URL.createObjectURL) URL.createObjectURL = () => 'blob:photo';
    });

    it('opens New officer prefilled with the login user, sends userId on save and clears the state', async () => {
      const user = userEvent.setup();
      const router = renderPage({ pathname: '/profiles/officers', state: { createFor } });
      const dialog = await screen.findByRole('dialog', { name: 'New officer' });
      expect(within(dialog).getByText(/will be linked\./)).toHaveTextContent('Login user asha.k will be linked.');
      expect(within(dialog).getByLabelText(/First name/)).toHaveValue('Asha');
      expect(within(dialog).getByLabelText(/Last name/)).toHaveValue('Kale');
      expect(within(dialog).getByLabelText(/Email/)).toHaveValue('asha@example.com');
      expect(within(dialog).getByLabelText(/Mobile/)).toHaveValue('9876543210');
      // The state is cleared so a refresh does not reopen the form.
      expect(router.state.location.state).toBeNull();
      expect(router.state.location.pathname).toBe('/profiles/officers');

      await user.upload(within(dialog).getByLabelText('Photo'), new File(['x'], 'p.jpg', { type: 'image/jpeg' }));
      expect(await within(dialog).findByAltText('Photo preview')).toBeInTheDocument();
      await user.type(within(dialog).getByLabelText(/Employee ID/), 'EMP-77');
      await user.type(within(dialog).getByLabelText(/Date of birth/), '1990-01-15');
      await user.type(within(dialog).getByLabelText(/Address/), '12 Main Road, Pune');
      await user.click(within(dialog).getByRole('button', { name: 'Create officer' }));
      expect(createOfficer).toHaveBeenCalledTimes(1);
      expect(createOfficer.mock.calls[0]![0]).toMatchObject({
        userId: 'u-9',
        firstName: 'Asha',
        lastName: 'Kale',
        email: 'asha@example.com',
        mobile: '9876543210',
        employeeId: 'EMP-77',
        photoKey: 'officer-photos/p1.jpg',
      });
    });

    it('groups the form into Photo, Personal details, Contact and Work sections', async () => {
      renderPage({ pathname: '/profiles/officers', state: { createFor } });
      const dialog = await screen.findByRole('dialog', { name: 'New officer' });
      const [photo, personal, contact, work] = ['Photo', 'Personal details', 'Contact', 'Work'].map((name) =>
        within(dialog).getByRole('group', { name }),
      ) as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
      // In this order, top to bottom.
      for (const [a, b] of [
        [photo, personal],
        [personal, contact],
        [contact, work],
      ] as const)
        expect(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(within(photo).getByLabelText('Photo')).toHaveAttribute('type', 'file');
      expect(within(photo).getByText('JPG or PNG. A clear face photo.')).toBeInTheDocument();
      for (const f of [/First name/, /Last name/, /Date of birth/, /Employee ID/])
        expect(within(personal).getByLabelText(f)).toBeInTheDocument();
      for (const f of [/Mobile/, /Email/, /Address/]) expect(within(contact).getByLabelText(f)).toBeInTheDocument();
      expect(within(work).getByText(/will be linked\./)).toBeInTheDocument();
      expect(within(work).getByText('Districts covered')).toBeInTheDocument();
    });

    it('takes a dropped photo, and after Remove the photo is required again', async () => {
      const user = userEvent.setup();
      renderPage({ pathname: '/profiles/officers', state: { createFor } });
      const dialog = await screen.findByRole('dialog', { name: 'New officer' });
      const box = within(dialog).getByRole('button', { name: 'Photo: drag and drop or browse' });
      fireEvent.drop(box, { dataTransfer: { files: [new File(['x'], 'face.png', { type: 'image/png' })] } });
      expect(await within(dialog).findByAltText('Photo preview')).toBeInTheDocument();

      await user.click(within(dialog).getByRole('button', { name: 'Remove Photo' }));
      expect(within(dialog).queryByAltText('Photo preview')).not.toBeInTheDocument();
      await user.type(within(dialog).getByLabelText(/Employee ID/), 'EMP-77');
      await user.type(within(dialog).getByLabelText(/Date of birth/), '1990-01-15');
      await user.type(within(dialog).getByLabelText(/Address/), '12 Main Road, Pune');
      await user.click(within(dialog).getByRole('button', { name: 'Create officer' }));
      expect(within(dialog).getByText('Upload a photo (JPG or PNG)')).toBeInTheDocument();
      expect(createOfficer).not.toHaveBeenCalled();
    });

    it('leaves the mobile empty when the user phone is not a valid 10-digit mobile', async () => {
      renderPage({ pathname: '/profiles/officers', state: { createFor: { ...createFor, mobile: '12345' } } });
      const dialog = await screen.findByRole('dialog', { name: 'New officer' });
      expect(within(dialog).getByLabelText(/Mobile/)).toHaveValue('');
      expect(within(dialog).getByLabelText(/First name/)).toHaveValue('Asha');
    });

    it('does not link the login user to a later plain New officer', async () => {
      const user = userEvent.setup();
      renderPage({ pathname: '/profiles/officers', state: { createFor } });
      let dialog = await screen.findByRole('dialog', { name: 'New officer' });
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
      await user.click(await screen.findByRole('button', { name: /New officer/ }));
      dialog = await screen.findByRole('dialog', { name: 'New officer' });
      expect(within(dialog).queryByText(/will be linked/)).not.toBeInTheDocument();
      expect(within(dialog).getByLabelText(/First name/)).toHaveValue('');
    });

    it('does not open the form without permission to create officers, and still clears the state', async () => {
      perms = ['officers:list'];
      const router = renderPage({ pathname: '/profiles/officers', state: { createFor } });
      expect(await screen.findByText('Ravi Patil')).toBeInTheDocument();
      expect(screen.queryByRole('dialog', { name: 'New officer' })).not.toBeInTheDocument();
      expect(router.state.location.state).toBeNull();
    });
  });
});
