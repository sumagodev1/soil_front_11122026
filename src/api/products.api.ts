import { api, http } from './client';

/** SCT products, pack sizes and role-wise prices (Admin Panel §7.6). */
export type PackUnit = 'ML' | 'LITRE' | 'GRAM' | 'KG';
export const PACK_UNITS: { value: PackUnit; label: string }[] = [
  { value: 'ML', label: 'ML' },
  { value: 'LITRE', label: 'Litre' },
  { value: 'GRAM', label: 'Gram' },
  { value: 'KG', label: 'KG' },
];

export interface PriceColumn {
  id: string;
  code: string;
  name: string;
  parentId: string | null;
  marginPercent: number | null;
  depth: number;
  /** "DSC Price (21%)" */
  label: string;
  ancestors: string[];
}
export interface PriceVersion {
  id: string;
  effectiveFrom: string;
  basePrice: number;
  farmerPrice: number;
  rolePrices: { tierId: string; price: number; marginPercent: number | null }[];
  reason: string | null;
  source: 'manual' | 'bulk';
  createdAt: string;
}
export interface Pack {
  id: string;
  sizeValue: number;
  unit: PackUnit;
  label: string;
  isActive: boolean;
  current: PriceVersion | null;
  upcoming: PriceVersion[];
  missingTiers: string[];
  pricingComplete: boolean;
}
type LangText = { name?: string; description?: string; benefits?: string; usage?: string; precautions?: string };
export interface Product {
  id: string;
  code: string;
  name: string;
  categoryId: string;
  category: { id: string; name: string; isActive: boolean };
  description: string | null;
  benefits: string | null;
  usage: string | null;
  precautions: string | null;
  usageVerified: boolean;
  translations: { mr?: LangText; hi?: LangText };
  imageKey: string | null;
  leafletKey: string | null;
  forOrdering: boolean;
  forFarmerSale: boolean;
  isActive: boolean;
  sortOrder: number;
  packs: Pack[];
  pricingComplete: boolean;
  tiers?: PriceColumn[];
  createdAt: string;
  updatedAt: string;
}
export interface ProductInput {
  name: string;
  categoryId: string;
  description: string | null;
  benefits: string | null;
  usage: string | null;
  precautions: string | null;
  usageVerified: boolean;
  translations: { mr?: LangText; hi?: LangText };
  imageKey: string | null;
  leafletKey: string | null;
  forOrdering: boolean;
  forFarmerSale: boolean;
}
export interface PriceInput {
  effectiveFrom: string;
  basePrice: number;
  farmerPrice: number;
  rolePrices: { tierId: string; price: number }[];
  reason?: string;
}
export interface PriceHistoryRow {
  id: string;
  packId: string;
  pack: string;
  effectiveFrom: string;
  upcoming: boolean;
  basePrice: number;
  farmerPrice: number;
  rolePrices: { tierId: string; tier: string; price: number; marginPercent: number | null }[];
  reason: string | null;
  source: 'manual' | 'bulk';
  by: string | null;
  createdAt: string;
}
export interface PriceUploadRow {
  row: number;
  productCode: string;
  productName: string;
  pack: string;
  status: 'valid' | 'error';
  errors: { column: string; message: string }[];
  warnings: string[];
}
export interface PriceUpload {
  columns: string[];
  rows: PriceUploadRow[];
  summary: { total: number; valid: number; errors: number; warnings: number };
  imported?: number;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
const raw = { headers: { 'Content-Type': 'application/octet-stream' }, timeout: 180_000 };

export const productsApi = {
  list: (query: Record<string, string | number>, signal?: AbortSignal) => api.get<Product[]>('/products', { params: query, signal }),
  get: (id: string) => one(api.get<Product & { tiers: PriceColumn[] }>(`/products/${id}`)),
  columns: () => one(api.get<PriceColumn[]>('/products/price-columns')),
  create: (input: ProductInput & { packs: { sizeValue: number; unit: PackUnit }[] }) => one(api.post<Product>('/products', input)),
  update: (id: string, input: Partial<ProductInput>) => one(api.put<Product>(`/products/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Product>(`/products/${id}/status`, { isActive })),
  addPack: (id: string, sizeValue: number, unit: PackUnit) => one(api.post<Product>(`/products/${id}/packs`, { sizeValue, unit })),
  setPackStatus: (id: string, packId: string, isActive: boolean) =>
    one(api.patch<Product>(`/products/${id}/packs/${packId}/status`, { isActive })),
  setPrices: (id: string, packId: string, input: PriceInput) =>
    one(api.put<{ product: Product; warnings: string[] }>(`/products/${id}/packs/${packId}/prices`, input)),
  history: (id: string) => one(api.get<PriceHistoryRow[]>(`/products/${id}/price-history`)),
  async downloadTemplate(): Promise<void> {
    const res = await http.get<Blob>('/products/prices/bulk/template', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sct-product-prices.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  previewUpload: (file: File) => one(api.post<PriceUpload>('/products/prices/bulk/preview', file, raw)),
  commitUpload: (file: File, effectiveFrom: string, reason: string) =>
    one(api.post<PriceUpload>('/products/prices/bulk/commit', file, { ...raw, params: { effectiveFrom, reason } })),
};

/** Same warnings as the server: never blocking. */
export function priceWarnings(input: Omit<PriceInput, 'effectiveFrom'>, cols: PriceColumn[]): string[] {
  const price = new Map(input.rolePrices.map((r) => [r.tierId, r.price]));
  const name = new Map(cols.map((c) => [c.id, c.name]));
  const out: string[] = [];
  for (const c of cols) {
    const p = price.get(c.id);
    if (p === undefined) continue;
    for (const a of c.ancestors) {
      const ap = price.get(a);
      if (ap !== undefined && p < ap) out.push(`${c.name} price is lower than ${name.get(a) ?? 'a higher tier'} price`);
    }
  }
  for (const c of cols) {
    const p = price.get(c.id);
    if (p !== undefined && input.farmerPrice < p) out.push(`Farmer Selling Price is lower than ${c.name} price`);
  }
  return out;
}

export const inr = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
