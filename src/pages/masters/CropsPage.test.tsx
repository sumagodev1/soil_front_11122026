import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { Crop } from '@/api/crops.api';

const crop: Crop = {
  id: 'c1',
  name: 'Sugarcane',
  translations: { mr: 'ऊस' },
  imageKey: null,
  isPerennial: true,
  sortOrder: 0,
  isActive: true,
  varieties: [{ id: 'v1', name: 'Co 86032', translations: {}, sortOrder: 0, isActive: true }],
  stages: [{ id: 'st1', name: 'Germination', translations: {}, startDay: 0, endDay: 35, isActive: true }],
  schedules: [],
};
const addStage = vi.fn(async () => crop);
vi.mock('@/api/crops.api', async (orig) => ({
  ...(await orig<typeof import('@/api/crops.api')>()),
  cropsApi: { list: vi.fn(async () => [crop]), addStage: (...a: unknown[]) => addStage(...(a as [])) },
}));
const uploadFile = vi.fn(async () => 'crops/leaf.png');
vi.mock('@/api/notifications.api', async (orig) => ({
  ...(await orig<typeof import('@/api/notifications.api')>()),
  uploadFile: (...a: unknown[]) => uploadFile(...(a as [])),
  filesApi: { url: vi.fn(async (key: string) => `https://files.test/${key}`), open: vi.fn() },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { CropsPage } = await import('./CropsPage');

describe('<CropsPage>', () => {
  it('shows varieties and stage day ranges, and adds a stage', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <CropsPage /> }])} />);
    expect(await screen.findByText('Co 86032')).toBeInTheDocument();
    expect(screen.getByText('Day 0–35')).toBeInTheDocument();
    expect(screen.getByText('No published schedule')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Add stage/ }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText('Name (English)'), 'Tillering');
    await user.type(within(dialog).getByLabelText('From day'), '50');
    await user.type(within(dialog).getByLabelText('To day'), '40');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(within(dialog).getByText(/the end on or after the start/)).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText('To day'));
    await user.type(within(dialog).getByLabelText('To day'), '120');
    await user.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(addStage).toHaveBeenCalledWith('c1', {
      name: 'Tillering',
      translations: { mr: undefined, hi: undefined },
      startDay: 50,
      endDay: 120,
    });
  });

  it('uploads a crop image from the drop zone and shows its preview', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <CropsPage /> }])} />);
    await user.click(await screen.findByRole('button', { name: /Add crop/ }));
    const dialog = await screen.findByRole('dialog');
    const file = new File(['png'], 'leaf.png', { type: 'image/png' });
    await user.upload(within(dialog).getByLabelText('Image (JPG / PNG, 5 MB)'), file);
    expect(uploadFile).toHaveBeenCalledWith('CROP_IMAGE', file);
    expect(await within(dialog).findByAltText('Image (JPG / PNG, 5 MB) preview')).toHaveAttribute(
      'src',
      'https://files.test/crops/leaf.png',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Remove Image (JPG / PNG, 5 MB)' }));
    expect(within(dialog).queryByAltText('Image (JPG / PNG, 5 MB) preview')).not.toBeInTheDocument();
  });
});
