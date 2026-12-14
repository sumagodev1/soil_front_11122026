import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Designation } from '@/api/tiers.api';

const designation = (id: string, code: string, name: string, over: Partial<Designation> = {}): Designation => ({
  id,
  code,
  name,
  description: null,
  sortOrder: 1,
  isActive: true,
  createdAt: '',
  updatedAt: '',
  deletedAt: null,
  ...over,
});
const fco = designation('g1', 'FCO', 'Field Coordination Officer');

const list = vi.fn();
const setStatus = vi.fn();
vi.mock('@/api/tiers.api', async (orig) => ({
  ...(await orig<typeof import('@/api/tiers.api')>()),
  designationsApi: {
    list: (...a: unknown[]) => list(...a),
    setStatus: (...a: unknown[]) => setStatus(...a),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { DesignationsPage } = await import('./DesignationsPage');

function renderPage(url = '/') {
  const router = createMemoryRouter([{ path: '/', element: <DesignationsPage /> }], { initialEntries: [url] });
  render(<RouterProvider router={router} />);
}

describe('<DesignationsPage>', () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue([fco]);
    setStatus.mockReset().mockImplementation(async (id: string, isActive: boolean) => ({ ...fco, id, isActive }));
  });

  it('has no Deleted switch or Restore action, and ?show=deleted still shows the live designations', async () => {
    renderPage('/?show=deleted');
    expect(await screen.findByText('Field Coordination Officer')).toBeInTheDocument();
    expect(screen.queryByRole('tab', { name: /Deleted/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Live or deleted' })).not.toBeInTheDocument();
    const actions = screen.getByRole('group', { name: 'Actions for Field Coordination Officer' });
    expect(within(actions).queryByRole('button', { name: 'Restore' })).not.toBeInTheDocument();
    expect(within(actions).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
    expect(list.mock.calls.every(([q]) => !('deleted' in (q as object)))).toBe(true);
  });

  it('switches a designation off from the Status column', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('switch', { name: 'Deactivate Designation Field Coordination Officer' }));
    await waitFor(() => expect(setStatus).toHaveBeenCalledWith('g1', false));
    expect(await screen.findByRole('switch', { name: 'Activate Designation Field Coordination Officer' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });
});
