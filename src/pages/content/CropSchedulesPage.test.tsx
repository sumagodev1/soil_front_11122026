import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Schedule } from '@/api/crops.api';

const draft: Schedule = {
  id: 's2',
  cropId: 'c1',
  crop: { id: 'c1', name: 'Sugarcane', isActive: true },
  version: 2,
  status: 'DRAFT',
  applyToExisting: null,
  notes: null,
  basedOnId: 's1',
  publishedAt: null,
  publishedBy: null,
  createdBy: 'Super Admin',
  durationDays: 15,
  activities: [
    {
      id: 'a1',
      title: { en: 'First spraying' },
      instructions: { en: 'Spray Soil Charger, 2 L per acre.' },
      dayOffset: 15,
      completionWindow: 0,
      formFields: [{ key: 'quantity_l', label: { en: 'Quantity (L)' }, type: 'NUMBER', required: true }],
      photoRequired: true,
      attachmentKey: null,
      productIds: [],
      products: [],
    },
  ],
  createdAt: '',
};
const publish = vi.fn(async () => ({ ...draft, status: 'PUBLISHED' as const }));
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  schedulesApi: {
    overview: vi.fn(async () => [
      {
        id: 'c1',
        name: 'Sugarcane',
        isActive: true,
        published: { id: 's1', version: 1, activityCount: 1 },
        draft: { id: 's2', version: 2, activityCount: 1 },
      },
      { id: 'c2', name: 'Onion', isActive: true, published: null, draft: null },
    ]),
    versions: vi.fn(async (cropId: string) =>
      cropId === 'c1'
        ? [
            { id: 's2', version: 2, status: 'DRAFT', activityCount: 1 },
            { id: 's1', version: 1, status: 'PUBLISHED', activityCount: 1 },
          ]
        : [],
    ),
    get: vi.fn(async () => draft),
    publish: (...a: unknown[]) => publish(...(a as [])),
  },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { CropSchedulesPage } = await import('./CropSchedulesPage');

describe('<CropSchedulesPage>', () => {
  it('shows the draft, and publishing asks what happens to existing plantations', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <CropSchedulesPage /> }])} />);
    expect(await screen.findByText('First spraying')).toBeInTheDocument();
    expect(screen.getByText(/Quantity \(L\) \*/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Publish/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(within(dialog).getByText('Choose what happens to existing plantations')).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText('Existing plantations on the current version'), 'no');
    await user.click(within(dialog).getByRole('button', { name: 'Publish' }));
    expect(publish).toHaveBeenCalledWith('s2', false);
  });

  it('warns when a crop has no schedule', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <CropSchedulesPage /> }])} />);
    await user.click(await screen.findByRole('button', { name: /Onion/ }));
    expect(await screen.findByText(/Schedule for this crop will be available soon/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create schedule/ })).toBeInTheDocument();
  });
});
