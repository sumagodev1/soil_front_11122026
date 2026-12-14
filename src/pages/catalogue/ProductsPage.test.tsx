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
vi.mock('@/api/products.api', async (orig) => ({
  ...(await orig<typeof import('@/api/products.api')>()),
  productsApi: {
    list: vi.fn(async () => ({ data: [product], meta })),
    get: vi.fn(async () => ({ ...product, tiers: cols })),
    setPrices: (...a: unknown[]) => setPrices(...a),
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
  beforeEach(() => setPrices.mockReset().mockResolvedValue({ product: { ...product, pricingComplete: true }, warnings: [] }));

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
    await user.click(screen.getByRole('button', { name: 'Actions for Soil Charger' }));
    await user.click(await screen.findByRole('menuitem', { name: /Prices & pack sizes/ }));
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
});
