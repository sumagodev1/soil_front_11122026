import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { OfficerField, OfficerFieldPermissions } from '@/api/officerFieldPermissions.api';

const field = (key: string, label: string, group: OfficerField['group'], enabled: boolean): OfficerField => ({
  key,
  label,
  type: 'text',
  group,
  groupLabel: { PERSONAL: 'Personal details', ADDRESS: 'Address & location', FARM: 'Farm details' }[group],
  enabled,
});

const loaded = (): OfficerFieldPermissions => {
  const fields = [
    field('firstName', 'First name', 'PERSONAL', true),
    field('lastName', 'Last name', 'PERSONAL', false),
    field('mobile', 'Mobile', 'PERSONAL', false),
    field('address', 'Address', 'ADDRESS', true),
    field('farmLocation', 'Farm location', 'ADDRESS', false),
    field('farmName', 'Farm name', 'FARM', false),
    field('landArea', 'Land area', 'FARM', true),
  ];
  return {
    fields,
    enabledKeys: fields.filter((f) => f.enabled).map((f) => f.key),
    updatedAt: '2026-12-01T10:00:00.000Z',
    updatedBy: { id: 'u1', name: 'Asha Admin' },
  };
};

const get = vi.fn();
const update = vi.fn();
const success = vi.fn();
let perms = new Set<string>();

vi.mock('@/api/officerFieldPermissions.api', () => ({
  officerFieldPermissionsApi: { get: (...a: unknown[]) => get(...a), update: (...a: unknown[]) => update(...a) },
}));
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({ can: (k: string) => perms.has(k), isSuperAdmin: false, scopeOf: () => 'ALL' }),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: (...a: unknown[]) => success(...a), error: vi.fn(), info: vi.fn() } }));

const { OfficerFieldPermissionsPage } = await import('./OfficerFieldPermissionsPage');

const renderPage = () => render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <OfficerFieldPermissionsPage /> }])} />);

describe('<OfficerFieldPermissionsPage>', () => {
  beforeEach(() => {
    perms = new Set(['masters:list', 'masters:edit']);
    get.mockReset().mockResolvedValue(loaded());
    update.mockReset();
    success.mockReset();
  });

  it('renders the groups with the loaded selection and the last change', async () => {
    renderPage();
    expect(await screen.findByRole('heading', { name: 'Officer Field Permissions' })).toBeInTheDocument();
    const personal = await screen.findByRole('region', { name: 'Personal details' });
    expect(screen.getByRole('region', { name: 'Address & location' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Farm details' })).toBeInTheDocument();
    expect(within(personal).getByLabelText('First name')).toBeChecked();
    expect(within(personal).getByLabelText('Last name')).not.toBeChecked();
    expect(screen.getByLabelText('Land area')).toBeChecked();
    expect(screen.getByText('3 of 7 fields editable')).toBeInTheDocument();
    expect(screen.getByText(/Last changed .* by Asha Admin/)).toBeInTheDocument();
    expect(screen.queryByText('Officers cannot edit any farmer field.')).not.toBeInTheDocument();
  });

  it('enables Save only when the selection differs, and Reset restores it', async () => {
    const user = userEvent.setup();
    renderPage();
    const save = await screen.findByRole('button', { name: 'Save' });
    expect(save).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Reset' })).toBeDisabled();
    await user.click(screen.getByLabelText('Mobile'));
    expect(save).toBeEnabled();
    await user.click(screen.getByLabelText('Mobile'));
    expect(save).toBeDisabled();
    await user.click(screen.getByLabelText('Farm name'));
    expect(screen.getByText('4 of 7 fields editable')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reset' }));
    expect(screen.getByLabelText('Farm name')).not.toBeChecked();
    expect(save).toBeDisabled();
  });

  it('saves the selection in catalog order with the reason, after confirmation', async () => {
    const user = userEvent.setup();
    const after = loaded();
    after.enabledKeys = ['firstName', 'mobile', 'address', 'farmName', 'landArea'];
    update.mockResolvedValue(after);
    renderPage();
    // Toggled out of catalog order on purpose.
    await user.click(await screen.findByLabelText('Farm name'));
    await user.click(screen.getByLabelText('Mobile'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Now editable:/).parentElement).toHaveTextContent('Mobile, Farm name');
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'Officers verify mobiles');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith({
      enabledKeys: ['firstName', 'mobile', 'address', 'farmName', 'landArea'],
      reason: 'Officers verify mobiles',
    });
    expect(success).toHaveBeenCalledWith('Field permissions saved');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByText('5 of 7 fields editable')).toBeInTheDocument();
  });

  it('Select all / Clear act on one group; an empty selection shows the note and can be saved', async () => {
    const user = userEvent.setup();
    update.mockImplementation(async (input: { enabledKeys: string[] }) => ({ ...loaded(), enabledKeys: input.enabledKeys }));
    renderPage();
    const personal = await screen.findByRole('region', { name: 'Personal details' });
    await user.click(within(personal).getByRole('button', { name: 'Select all' }));
    expect(within(personal).getByLabelText('Last name')).toBeChecked();
    expect(within(personal).getByLabelText('Mobile')).toBeChecked();
    expect(within(personal).getByRole('button', { name: 'Select all' })).toBeDisabled();
    expect(screen.getByLabelText('Farm name')).not.toBeChecked();

    for (const name of ['Personal details', 'Address & location', 'Farm details']) {
      await user.click(within(screen.getByRole('region', { name })).getByRole('button', { name: 'Clear' }));
    }
    expect(screen.getByText('0 of 7 fields editable')).toBeInTheDocument();
    expect(screen.getByText('Officers cannot edit any farmer field.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith({ enabledKeys: [] });
  });

  it('is read-only without masters:edit', async () => {
    perms = new Set(['masters:list']);
    renderPage();
    expect(await screen.findByLabelText('First name')).toBeDisabled();
    expect(screen.getByLabelText('Mobile')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Reset' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select all' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
  });

  it('shows the load error', async () => {
    get.mockReset().mockRejectedValue(new Error('Network down'));
    renderPage();
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });
});
