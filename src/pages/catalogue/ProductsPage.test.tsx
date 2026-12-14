import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { PriceColumn, Product } from '@/api/products.api';

const meta = { page: 1, limit: 20, total: 1, totalPages: 1, hasNext: false, hasPrev: false };
const cols: PriceColumn[] = [
  { id: 't1', code: 'DSC', name: 'DSC', parentId: null, marginPercent: 21, depth: 0, label: 'DSC Price (21%)', ancestors: [] },
  { id: 't2', code: 'BSC', name: 'BSC', parentId: 't1', marginPercent: 18, depth: 1, label: 'BSC Price (18%)', ancestors: ['t1'] },
];
const product: Product = {
  id: 'p1',
  code: 'PRD-000001',
  name: 'Soil Charger',
  categoryId: 'c1',
  category: { id: 'c1', name: 'Bio inputs', isActive: true },
  description: null,
  benefits: null,
  usage: null,
  precautions: null,
  usageVerified: false,
  translations: {},
  imageKey: null,
  leafletKey: null,
  forOrdering: true,
  forFarmerSale: true,
  isActive: false,
  sortOrder: 0,
  packs: [
    {
      id: 'k1',
      sizeValue: 500,
      unit: 'ML',
      label: '500 ml',
      isActive: true,
      current: null,
      upcoming: [],
      missingTiers: ['t1', 't2'],
      pricingComplete: false,
    },
  ],
  pricingComplete: false,
  createdAt: '',
  updatedAt: '',
};

const setPrices = vi.fn();
const setStatus = vi.fn();
const setPackStatus = vi.fn();
let listed: Product = product;
vi.mock('@/api/products.api', async (orig) => ({
  ...(await orig<typeof import('@/api/products.api')>()),
  productsApi: {
    list: vi.fn(async () => ({ data: [listed], meta })),
    get: vi.fn(async () => ({ ...listed, tiers: cols })),
    setPrices: (...a: unknown[]) => setPrices(...a),
    setStatus: (...a: unknown[]) => setStatus(...a),
    setPackStatus: (...a: unknown[]) => setPackStatus(...a),
  },
}));
vi.mock('@/api/masters.api', async (orig) => ({
  ...(await orig<typeof import('@/api/masters.api')>()),
  mastersApi: { list: vi.fn(async () => []) },
}));
vi.mock('@/features/access/useCan', () => ({ useCan: () => ({ can: () => true, isSuperAdmin: true, scopeOf: () => 'ALL' }) }));
vi.mock('@/components/feedback/toast', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));

const { ProductsPage } = await import('./ProductsPage');

describe('<ProductsPage>', () => {
  beforeEach(() => {
    listed = product;
    setPrices.mockReset().mockResolvedValue({ product: { ...product, pricingComplete: true }, warnings: [] });
    setStatus.mockReset();
    setPackStatus.mockReset();
  });

  it('asks for the newest product first and marks the mandatory fields of New product', async () => {
    const { productsApi } = await import('@/api/products.api');
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <ProductsPage /> }])} />);
    expect(await screen.findByText('Soil Charger')).toBeInTheDocument();
    expect(productsApi.list).toHaveBeenCalledWith(
      expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'desc', page: 1 }),
      expect.anything(),
    );
    await user.click(screen.getByRole('button', { name: /New product/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText('Product name')).toHaveAttribute('aria-required', 'true');
    expect(within(dialog).getByLabelText('Category')).toHaveAttribute('aria-required', 'true');
    expect(within(dialog).getByLabelText('Name in Marathi (optional)')).not.toHaveAttribute('aria-required');
    expect(within(dialog).getByLabelText('Description')).not.toHaveAttribute('aria-required');
  });

  it('lists a product as pricing incomplete and enters manual tier prices, warning on a low farmer price', async () => {
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <ProductsPage /> }])} />);
    expect(await screen.findByText('Soil Charger')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('Pricing incomplete')).toBeInTheDocument();
    // An inactive product with incomplete prices cannot be switched on yet.
    const toggle = screen.getByRole('switch', { name: 'Activate Soil Charger' });
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute('title', 'Complete the prices of every active pack first.');
    expect(screen.queryByRole('button', { name: 'Activate' })).not.toBeInTheDocument();
    await user.click(
      within(screen.getByRole('group', { name: 'Actions for Soil Charger' })).getByRole('button', { name: 'Prices & pack sizes' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.type(await within(dialog).findByLabelText('Company / Base price (₹)'), '100');
    await user.type(within(dialog).getByLabelText('DSC Price (21%) (₹)'), '120');
    await user.type(within(dialog).getByLabelText('BSC Price (18%) (₹)'), '130');
    await user.type(within(dialog).getByLabelText('Farmer Selling Price (₹)'), '125');
    expect(within(dialog).getByText('Farmer Selling Price is lower than BSC price')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Save prices' }));
    expect(setPrices).toHaveBeenCalledWith(
      'p1',
      'k1',
      expect.objectContaining({
        basePrice: 100,
        farmerPrice: 125,
        rolePrices: [
          { tierId: 't1', price: 120 },
          { tierId: 't2', price: 130 },
        ],
      }),
    );
  });

  it('switches an active product off only after the confirmation, with no Deactivate row action', async () => {
    listed = { ...product, isActive: true, pricingComplete: true, packs: [{ ...product.packs[0]!, pricingComplete: true }] };
    setStatus.mockResolvedValue({ ...listed, isActive: false });
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <ProductsPage /> }])} />);
    expect(await screen.findByText('Soil Charger')).toBeInTheDocument();
    const actions = screen.getByRole('group', { name: 'Actions for Soil Charger' });
    expect(within(actions).queryByRole('button', { name: 'Deactivate' })).not.toBeInTheDocument();
    const toggle = screen.getByRole('switch', { name: 'Deactivate Soil Charger' });
    expect(toggle).toBeEnabled();
    await user.click(toggle);
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/no longer offered for ordering/)).toBeInTheDocument();
    expect(setStatus).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate' }));
    expect(setStatus).toHaveBeenCalledWith('p1', false);
    expect(await screen.findByRole('switch', { name: 'Activate Soil Charger' })).toHaveAttribute('aria-checked', 'false');
  });

  it('switches a pack size on and off from the prices dialog', async () => {
    setPackStatus.mockResolvedValue({ ...product, packs: [{ ...product.packs[0]!, isActive: false }] });
    const user = userEvent.setup();
    render(<RouterProvider router={createMemoryRouter([{ path: '/', element: <ProductsPage /> }])} />);
    await user.click(
      within(await screen.findByRole('group', { name: 'Actions for Soil Charger' })).getByRole('button', { name: 'Prices & pack sizes' }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(await within(dialog).findByRole('switch', { name: 'Deactivate pack 500 ml' }));
    expect(setPackStatus).toHaveBeenCalledWith('p1', 'k1', false);
    expect(await within(dialog).findByRole('switch', { name: 'Activate pack 500 ml' })).toHaveAttribute('aria-checked', 'false');
  });
});
