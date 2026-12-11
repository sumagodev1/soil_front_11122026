import { api } from './client';
import type { LocationLevel } from './locations.api';

/** SCT Distributor Tiers and Officer Designations. */
export type TierAreaLevel = Exclude<LocationLevel, 'STATE'>;
export type SeniorVisitRule = 'NONE' | 'RAISE' | 'RECEIVE' | 'BOTH';

export const SENIOR_VISIT_LABEL: Record<SeniorVisitRule, string> = {
  NONE: 'None',
  RAISE: 'Raise only',
  RECEIVE: 'Receive only',
  BOTH: 'Raise and receive',
};

export const AREA_LEVEL_LABEL: Record<TierAreaLevel, string> = {
  DIVISION: 'Division',
  DISTRICT: 'District',
  TALUKA: 'Taluka (Block)',
  VILLAGE: 'Village',
};

export interface TierInput {
  parentId: string | null;
  name: string;
  description: string | null;
  areaLevel: TierAreaLevel;
  sortOrder: number;
  canAddSubordinates: boolean;
  canAddFarmers: boolean;
  canSellToFarmers: boolean;
  canOrderFromMainCompany: boolean;
  canOrderFromAnyAncestor: boolean;
  seniorVisit: SeniorVisitRule;
  marginPercent: number | null;
}

export interface Tier extends TierInput {
  id: string;
  code: string;
  isActive: boolean;
  childCount: number;
  /** 0 = directly under the SCT Main Company. */
  depth: number;
  parent: { id: string; code: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Designation {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string>;

export const tiersApi = {
  list: (query: Query = {}) => one(api.get<Tier[]>('/tiers', { params: query })),
  create: (input: TierInput & { code: string }) => one(api.post<Tier>('/tiers', input)),
  update: (id: string, input: Partial<TierInput>) => one(api.put<Tier>(`/tiers/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Tier>(`/tiers/${id}/status`, { isActive })),
  remove: (id: string) => api.delete<null>(`/tiers/${id}`),
  /** Comes back inactive. */
  restore: (id: string) => one(api.post<Tier>(`/tiers/${id}/restore`)),
};

export const designationsApi = {
  list: (query: Query = {}) => one(api.get<Designation[]>('/designations', { params: query })),
  create: (input: { code: string; name: string; description: string | null; sortOrder: number }) =>
    one(api.post<Designation>('/designations', input)),
  update: (id: string, input: { name?: string; description?: string | null; sortOrder?: number }) =>
    one(api.put<Designation>(`/designations/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Designation>(`/designations/${id}/status`, { isActive })),
  remove: (id: string) => api.delete<null>(`/designations/${id}`),
  /** Comes back inactive. */
  restore: (id: string) => one(api.post<Designation>(`/designations/${id}/restore`)),
};
