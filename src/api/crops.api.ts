import { api } from './client';

/** Crop masters and the Crop-wise Schedule Master (Admin Panel §3, §7.5). */
export type Local = { mr?: string; hi?: string };
export interface CropVariety {
  id: string;
  name: string;
  translations: Local;
  sortOrder: number;
  isActive: boolean;
}
export interface CropStage {
  id: string;
  name: string;
  translations: Local;
  startDay: number;
  endDay: number;
  isActive: boolean;
}
export interface Crop {
  id: string;
  name: string;
  translations: Local;
  imageKey: string | null;
  isPerennial: boolean;
  sortOrder: number;
  isActive: boolean;
  varieties: CropVariety[];
  stages: CropStage[];
  schedules: { id: string; version: number; status: ScheduleStatus }[];
}
export interface CropInput {
  name: string;
  translations: Local;
  imageKey: string | null;
  isPerennial: boolean;
}

export type ScheduleStatus = 'DRAFT' | 'PUBLISHED' | 'SUPERSEDED';
export type Lang3 = { en: string; mr?: string; hi?: string };
export interface FormField {
  key?: string;
  label: Lang3;
  type: 'TEXT' | 'NUMBER' | 'DROPDOWN';
  required: boolean;
  options?: { value: string; label: string }[];
}
export interface Activity {
  id: string;
  title: Lang3;
  instructions: Lang3;
  dayOffset: number;
  completionWindow: number;
  formFields: FormField[];
  photoRequired: boolean;
  attachmentKey: string | null;
  productIds: string[];
  products: { id: string; code: string; name: string }[];
}
export type ActivityInput = Omit<Activity, 'id' | 'products'>;
export interface Schedule {
  id: string;
  cropId: string;
  crop: { id: string; name: string; isActive: boolean };
  version: number;
  status: ScheduleStatus;
  applyToExisting: boolean | null;
  notes: string | null;
  basedOnId: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  createdBy: string | null;
  durationDays: number;
  activities: Activity[];
  createdAt: string;
}
type Brief = { id: string; version: number; activityCount: number; publishedAt: string | null; updatedAt: string } | null;
export interface ScheduleOverview {
  id: string;
  name: string;
  isActive: boolean;
  published: Brief;
  draft: Brief;
}
export interface ScheduleVersion {
  id: string;
  version: number;
  status: ScheduleStatus;
  applyToExisting: boolean | null;
  publishedAt: string | null;
  createdAt: string;
  notes: string | null;
  activityCount: number;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const cropsApi = {
  list: (query: Record<string, string> = {}) => one(api.get<Crop[]>('/crops', { params: query })),
  create: (input: CropInput) => one(api.post<Crop>('/crops', input)),
  update: (id: string, input: Partial<CropInput>) => one(api.put<Crop>(`/crops/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Crop>(`/crops/${id}/status`, { isActive })),
  addVariety: (id: string, input: { name: string; translations: Local }) => one(api.post<Crop>(`/crops/${id}/varieties`, input)),
  updateVariety: (id: string, vid: string, input: { name?: string; translations?: Local }) =>
    one(api.put<Crop>(`/crops/${id}/varieties/${vid}`, input)),
  setVarietyStatus: (id: string, vid: string, isActive: boolean) =>
    one(api.patch<Crop>(`/crops/${id}/varieties/${vid}/status`, { isActive })),
  addStage: (id: string, input: { name: string; translations: Local; startDay: number; endDay: number }) =>
    one(api.post<Crop>(`/crops/${id}/stages`, input)),
  updateStage: (id: string, sid: string, input: { name?: string; translations?: Local; startDay?: number; endDay?: number }) =>
    one(api.put<Crop>(`/crops/${id}/stages/${sid}`, input)),
  setStageStatus: (id: string, sid: string, isActive: boolean) => one(api.patch<Crop>(`/crops/${id}/stages/${sid}/status`, { isActive })),
};

export const schedulesApi = {
  overview: () => one(api.get<ScheduleOverview[]>('/crop-schedules')),
  versions: (cropId: string) => one(api.get<ScheduleVersion[]>(`/crop-schedules/crop/${cropId}`)),
  get: (id: string) => one(api.get<Schedule>(`/crop-schedules/${id}`)),
  createDraft: (cropId: string, notes?: string) => one(api.post<Schedule>('/crop-schedules', { cropId, ...(notes ? { notes } : {}) })),
  addActivity: (id: string, input: ActivityInput) => one(api.post<Schedule>(`/crop-schedules/${id}/activities`, input)),
  updateActivity: (id: string, aid: string, input: Partial<ActivityInput>) =>
    one(api.put<Schedule>(`/crop-schedules/${id}/activities/${aid}`, input)),
  removeActivity: (id: string, aid: string) => one(api.delete<Schedule>(`/crop-schedules/${id}/activities/${aid}`)),
  publish: (id: string, applyToExisting?: boolean) =>
    one(api.post<Schedule>(`/crop-schedules/${id}/publish`, applyToExisting === undefined ? {} : { applyToExisting })),
  discard: (id: string) => api.delete<null>(`/crop-schedules/${id}`),
};
