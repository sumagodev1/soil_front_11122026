import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { NotificationTemplate } from '@/api/notifications.api';

const preview = vi.fn();
const send = vi.fn();
const update = vi.fn();
const template: NotificationTemplate = {
  code: 'BIRTHDAY_FARMER',
  app: 'FARMER',
  name: 'Birthday wishes (farmer)',
  description: 'Sent on the birthday.',
  placeholders: ['name'],
  title: { en: 'Happy Birthday, {{name}}!' },
  message: { en: 'Best wishes.' },
  isActive: true,
  defaults: { title: 'Happy Birthday, {{name}}!', message: 'Best wishes.' },
  updatedAt: null,
};

vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  notificationsApi: { preview: (...a: unknown[]) => preview(...a), send: (...a: unknown[]) => send(...a) },
  templatesApi: { list: vi.fn(async () => [template]), update: (...a: unknown[]) => update(...a) },
  uploadFile: vi.fn(async () => 'uploads/na/x.pdf'),
}));
vi.mock('@/api/tiers.api', () => ({ tiersApi: { list: vi.fn(async () => []) } }));
const cropsList = vi.fn();
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: (...a: unknown[]) => cropsList(...a) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { SendNotificationModal } = await import('./SendNotificationModal');
const { NotificationTemplatesPage } = await import('./NotificationTemplatesPage');

describe('<SendNotificationModal>', () => {
  beforeEach(() => {
    preview.mockReset().mockResolvedValue({ matched: 12, reachable: 10, withoutLogin: 2 });
    send.mockReset().mockResolvedValue({ status: 'SENT', recipientCount: 10 });
    cropsList.mockReset().mockResolvedValue([
      { id: 'c1', name: 'Sugarcane', isActive: true },
      { id: 'c2', name: 'Grapes', isActive: true },
      { id: 'c3', name: 'Old crop', isActive: false },
    ]);
  });

  it('filters farmers by crop (step 16): cropIds in the preview and the send; never for distributors', async () => {
    const user = userEvent.setup();
    render(<SendNotificationModal open onClose={vi.fn()} onSent={vi.fn()} />);
    await screen.findByText('10');
    await user.click(screen.getByRole('button', { name: 'By area / crop' }));
    const crops = await screen.findByRole('group', { name: 'Crops' });
    expect(within(crops).queryByText('Old crop')).not.toBeInTheDocument();
    expect(cropsList).toHaveBeenCalledWith({ status: 'active' });

    // Nothing chosen yet: the filter must have an area or a crop.
    await user.type(screen.getByLabelText('Title'), 'Cane advisory');
    await user.type(screen.getByLabelText('Message'), 'Spray this week for borer.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Choose at least one area or crop, or send to everyone')).toBeInTheDocument();

    await user.click(within(crops).getByLabelText('Sugarcane'));
    await waitFor(() =>
      expect(preview).toHaveBeenLastCalledWith('FARMER', { mode: 'FILTERED', locationIds: [], tierIds: [], cropIds: ['c1'] }),
    );
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    await user.click(screen.getByRole('button', { name: 'Send to 10' }));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ app: 'FARMER', audience: { mode: 'FILTERED', locationIds: [], tierIds: [], cropIds: ['c1'] } }),
    );
  });

  it('distributor filters have roles and no crops, and never send cropIds', async () => {
    const user = userEvent.setup();
    render(<SendNotificationModal open onClose={vi.fn()} onSent={vi.fn()} />);
    await user.selectOptions(await screen.findByLabelText('Send to'), 'DISTRIBUTOR');
    await user.click(screen.getByRole('button', { name: 'By area / role' }));
    expect(screen.getByRole('group', { name: 'Roles (tiers)' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Crops' })).not.toBeInTheDocument();
    await waitFor(() => expect(preview).toHaveBeenLastCalledWith('DISTRIBUTOR', { mode: 'FILTERED', locationIds: [], tierIds: [] }));
  });

  it('shows the recipient count, checks lengths, confirms, then sends', async () => {
    const user = userEvent.setup();
    const onSent = vi.fn();
    render(<SendNotificationModal open onClose={vi.fn()} onSent={onSent} />);
    expect(await screen.findByText('10')).toBeInTheDocument();
    expect(preview).toHaveBeenCalledWith('FARMER', { mode: 'ALL' });

    await user.type(screen.getByLabelText('Title'), 'Hi');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Title: 5–100 characters');

    await user.type(screen.getByLabelText('Title'), ' farmers');
    await user.type(screen.getByLabelText('Message'), 'Rain expected this week.');
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText(/2 without an app login are skipped/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to 10' }));
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        app: 'FARMER',
        audience: { mode: 'ALL' },
        title: 'Hi farmers',
        message: 'Rain expected this week.',
        scheduleAt: null,
      }),
    );
    expect(onSent).toHaveBeenCalled();
  });

  it('never offers the Admin Panel inbox (ADMIN) as a campaign app', async () => {
    render(<SendNotificationModal open onClose={vi.fn()} onSent={vi.fn()} />);
    const sendTo = await screen.findByLabelText('Send to');
    expect(
      within(sendTo)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Farmers app', 'Distributors app', 'Officers app']);
  });
});

describe('<NotificationTemplatesPage>', () => {
  beforeEach(() => update.mockReset().mockResolvedValue(template));

  it('lists the Admin Panel templates in their own section', async () => {
    const { templatesApi } = await import('@/api/notifications.api');
    vi.mocked(templatesApi.list).mockResolvedValueOnce([
      template,
      { ...template, code: 'TICKET_ASSIGNED_ADMIN', app: 'ADMIN', name: 'Ticket assigned to you', placeholders: ['ticketNo', 'subject'] },
    ]);
    render(<NotificationTemplatesPage />);
    expect(await screen.findByRole('heading', { name: 'Admin Panel' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Farmers app' })).toBeInTheDocument();
    expect(screen.getByText('Ticket assigned to you')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Edit text/ })).toHaveLength(2);
  });

  it('edits the Marathi text and refuses unknown placeholders', async () => {
    const user = userEvent.setup();
    render(<NotificationTemplatesPage />);
    await user.click(await screen.findByRole('button', { name: /Edit text/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('tab', { name: 'मराठी' }));
    const title = within(dialog).getByLabelText('Title (मराठी)');
    await user.type(title, 'Hi {{{{village}}');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('Unknown placeholder {{village}}');
    await user.clear(title);
    await user.type(title, 'शुभेच्छा {{{{name}}');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).toHaveBeenCalledWith('BIRTHDAY_FARMER', {
      title: { en: 'Happy Birthday, {{name}}!', mr: 'शुभेच्छा {{name}}', hi: '' },
      message: { en: 'Best wishes.', mr: '', hi: '' },
    });
  });
});
