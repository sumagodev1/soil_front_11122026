import { api } from './client';

/** SCT master lists and settings (Admin Panel step 3). */
export interface MasterType {
  code: string;
  name: string;
  usedBy: string;
  active: number;
  inactive: number;
}
export interface MasterValue {
  id: string;
  type: string;
  name: string;
  translations: { mr?: string; hi?: string };
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface MasterValueInput {
  name: string;
  translations: { mr?: string; hi?: string };
  sortOrder?: number;
}

export type SettingType = 'int' | 'bool' | 'time' | 'text' | 'enum';
export type SettingValue = number | boolean | string;
export interface Setting {
  key: string;
  group: string;
  label: string;
  type: SettingType;
  value: SettingValue;
  default: SettingValue;
  min?: number;
  max?: number;
  unit?: string;
  options?: { value: string; label: string }[];
  maxLength?: number;
  hint?: string;
  assumed?: boolean;
  changed: boolean;
  updatedAt: string | null;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const mastersApi = {
  types: () => one(api.get<MasterType[]>('/masters')),
  list: (type: string, query: Record<string, string> = {}) => one(api.get<MasterValue[]>(`/masters/${type}`, { params: query })),
  create: (type: string, input: MasterValueInput) => one(api.post<MasterValue>(`/masters/${type}`, input)),
  update: (type: string, id: string, input: Partial<MasterValueInput>) => one(api.put<MasterValue>(`/masters/${type}/${id}`, input)),
  setStatus: (type: string, id: string, isActive: boolean) => one(api.patch<MasterValue>(`/masters/${type}/${id}/status`, { isActive })),
};

export const settingsApi = {
  list: () => one(api.get<Setting[]>('/settings')),
  update: (key: string, value: SettingValue, reason?: string) =>
    one(api.put<Setting>(`/settings/${key}`, { value, ...(reason ? { reason } : {}) })),
};
