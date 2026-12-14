import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { ApiError } from '@/api/errors';
import type { LegalPage, LegalPageSummary } from '@/api/legal.api';

const terms: LegalPageSummary = {
  type: 'terms',
  title: { en: 'Terms & Conditions' },
  version: '2026-12-01',
  updatedAt: '2026-12-01T05:00:00.000Z',
  updatedBy: { id: 'a', name: 'Asha Admin' },
};
const privacy: LegalPageSummary = { ...terms, type: 'privacy', title: { en: 'Privacy Policy', mr: 'गोपनीयता धोरण' }, updatedBy: null };
const termsFull: LegalPage = {
  type: 'terms',
  title: { en: 'Terms & Conditions' },
  contentHtml: { en: '<h1>Terms</h1><p>Old text</p>' },
  version: '2026-12-01',
  updatedAt: '2026-12-01T05:00:00.000Z',
};

const list = vi.fn();
const get = vi.fn();
const update = vi.fn();
vi.mock('@/api/legal.api', async (orig) => ({
  ...(await orig<typeof import('@/api/legal.api')>()),
  legalPagesApi: {
    list: () => list(),
    get: (...a: unknown[]) => get(...a),
    update: (...a: unknown[]) => update(...a),
  },
}));
const settingsList = vi.fn();
vi.mock('@/api/masters.api', () => ({ settingsApi: { list: () => settingsList(), update: vi.fn() } }));
let canEdit = true;
vi.mock('@/features/access/useCan', () => ({
  useCan: () => ({
    can: (p: string) => p === 'settings:view' || (p === 'settings:edit' && canEdit),
    isSuperAdmin: false,
    scopeOf: () => 'ALL',
  }),
}));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { SettingsPage } = await import('./SettingsPage');

function renderAt(url = '/masters/settings?tab=legal') {
  const router = createMemoryRouter([{ path: '/masters/settings', element: <SettingsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
  return router;
}

beforeEach(() => {
  canEdit = true;
  list.mockReset().mockResolvedValue([terms, privacy]);
  get.mockReset().mockResolvedValue(termsFull);
  update.mockReset().mockResolvedValue(termsFull);
  settingsList.mockReset().mockResolvedValue([]);
});

describe('<SettingsPage> legal pages tab', () => {
  it('opens on App settings and switches to Legal pages through ?tab=legal', async () => {
    const user = userEvent.setup();
    const router = renderAt('/masters/settings');
    expect(screen.getByRole('tab', { name: 'App settings' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(settingsList).toHaveBeenCalled());
    expect(list).not.toHaveBeenCalled();
    await user.click(screen.getByRole('tab', { name: 'Legal pages' }));
    expect(router.state.location.search).toBe('?tab=legal');
    const section = await screen.findByRole('region', { name: 'Legal pages' });
    expect(await within(section).findByText(/Version 2026-12-01 · updated .* by Asha Admin/)).toBeInTheDocument();
    expect(within(section).getByText('मराठी')).toBeInTheDocument();
    expect(within(section).getByText(/About/)).toBeInTheDocument();
    expect(within(section).getByText(/Not set yet/)).toBeInTheDocument();
  });

  it('edits a page per language and saves the trimmed text with the version and reason', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Edit Terms & Conditions' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit: Terms & Conditions' });
    expect(get).toHaveBeenCalledWith('terms');
    const body = await within(dialog).findByLabelText('Page text, HTML (English)');
    expect(body).toHaveValue('<h1>Terms</h1><p>Old text</p>');
    await user.clear(body);
    await user.type(body, '<p>New text</p>  ');
    await user.click(within(dialog).getByRole('tab', { name: 'मराठी' }));
    await user.type(within(dialog).getByLabelText('Title (मराठी)'), 'अटी');
    await user.type(within(dialog).getByLabelText('Page text, HTML (मराठी)'), '<p>नवीन</p>');
    await user.type(within(dialog).getByLabelText('Version date (optional)'), '2026-12-11');
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'Approved by legal');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith('terms', {
        title: { en: 'Terms & Conditions', mr: 'अटी' },
        contentHtml: { en: '<p>New text</p>', mr: '<p>नवीन</p>' },
        version: '2026-12-11',
        reason: 'Approved by legal',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('blocks scripts before sending and shows server field errors on their language', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Edit Terms & Conditions' }));
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText('Page text, HTML (English)');
    await user.click(within(dialog).getByRole('tab', { name: 'हिन्दी' }));
    await user.type(within(dialog).getByLabelText('Page text, HTML (हिन्दी)'), '<p onclick="x()">Hi</p>');
    await user.click(within(dialog).getByRole('tab', { name: 'English' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(update).not.toHaveBeenCalled();
    // The form jumps to the language with the problem.
    expect(within(dialog).getByRole('tab', { name: 'हिन्दी (!)' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByText('Scripts and embedded content are not allowed')).toBeInTheDocument();

    await user.clear(within(dialog).getByLabelText('Page text, HTML (हिन्दी)'));
    update.mockRejectedValueOnce(
      new ApiError(422, 'VALIDATION_ERROR', 'Validation failed', [{ field: 'body.title.en', message: 'Too small: expected at least 2' }]),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Validation failed')).toBeInTheDocument();
    expect(within(dialog).getByRole('tab', { name: 'English (!)' })).toHaveAttribute('aria-selected', 'true');
    expect(within(dialog).getByText('Too small: expected at least 2')).toBeInTheDocument();
  });

  it('creates a page that is not set yet without loading it', async () => {
    const user = userEvent.setup();
    renderAt();
    await user.click(await screen.findByRole('button', { name: 'Edit About' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit: About' });
    expect(get).not.toHaveBeenCalled();
    expect(within(dialog).getByLabelText('Title (English)')).toHaveValue('About');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(within(dialog).getByText('Enter the page text')).toBeInTheDocument();
    await user.type(within(dialog).getByLabelText('Page text, HTML (English)'), '<p>About SCT</p>');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('about', { title: { en: 'About' }, contentHtml: { en: '<p>About SCT</p>' } }));
  });

  it('is read-only with settings:view alone', async () => {
    canEdit = false;
    const user = userEvent.setup();
    renderAt();
    const section = await screen.findByRole('region', { name: 'Legal pages' });
    await within(section).findByRole('button', { name: 'View Terms & Conditions' });
    expect(within(section).queryByRole('button', { name: /^Edit/ })).not.toBeInTheDocument();
    // A page that is not set yet has nothing to view.
    expect(within(section).queryByRole('button', { name: 'View About' })).not.toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'View Terms & Conditions' }));
    const dialog = await screen.findByRole('dialog', { name: 'Terms & Conditions' });
    expect(await within(dialog).findByLabelText('Page text, HTML (English)')).toHaveAttribute('readonly');
    expect(within(dialog).queryByRole('button', { name: 'Save' })).not.toBeInTheDocument();
    expect(within(dialog).queryByLabelText('Reason (optional)')).not.toBeInTheDocument();
  });
});
