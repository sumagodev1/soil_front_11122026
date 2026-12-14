import { api, http } from './client';

/** SCT location master: State → Division → District → Taluka → Village. */
export type LocationLevel = 'STATE' | 'DIVISION' | 'DISTRICT' | 'TALUKA' | 'VILLAGE';

export const LEVEL_LABEL: Record<LocationLevel, string> = {
  STATE: 'State',
  DIVISION: 'Division',
  DISTRICT: 'District',
  TALUKA: 'Taluka',
  VILLAGE: 'Village',
};

export interface Location {
  id: string;
  parentId: string | null;
  level: LocationLevel;
  name: string;
  code: string | null;
  /** Villages only. */
  latitude: number | null;
  longitude: number | null;
  isActive: boolean;
  childCount: number;
  parent: { id: string; name: string; level: LocationLevel } | null;
  /** Ancestors, State first, excluding the row itself (present on `GET /locations` rows). */
  path?: { id: string; name: string; level: LocationLevel }[];
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface LocationDetail extends Location {
  /** Ancestors, State first. */
  path: { id: string; name: string; level: LocationLevel; isActive: boolean; deletedAt: string | null }[];
  /** Levels a new child may have (empty for a Village). */
  childLevels: LocationLevel[];
}

export interface LocationOption {
  id: string;
  name: string;
  level: LocationLevel;
  code: string | null;
}

export interface CreatePathInput {
  state: string;
  division?: string | null;
  district: string;
  taluka: string;
  village: string;
  villageCode?: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface CreatePathResult {
  village: Location;
  /** Which parent levels did not exist and were created. */
  created: { state: boolean; division: boolean; district: boolean; taluka: boolean };
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string | number>;

export const locationsApi = {
  /** Paged list. Query: page, limit, search, sortBy, sortOrder, parentId, level, status, deleted, ancestorId (any depth). */
  list: (query: Query, signal?: AbortSignal) => api.get<Location[]>('/locations', { params: query, signal }),
  get: (id: string) => one(api.get<LocationDetail>(`/locations/${id}`)),
  /** Active children of a location ('root' = States), for cascading pickers. */
  options: (parentId: string | 'root', level?: LocationLevel) =>
    one(api.get<LocationOption[]>('/locations/options', { params: { parentId, ...(level ? { level } : {}) } })),
  create: (input: {
    parentId: string | null;
    level: LocationLevel;
    name: string;
    code: string | null;
    latitude?: number | null;
    longitude?: number | null;
  }) => one(api.post<Location>('/locations', input)),
  /**
   * Adds one Village with its whole path, by NAME (same rules as one Excel import row): each
   * level is matched case-insensitively under the one above and created when missing.
   * No Division = the District sits directly under the State.
   */
  createPath: (input: CreatePathInput) => one(api.post<CreatePathResult>('/locations/path', input)),
  update: (id: string, input: { name?: string; code?: string | null; latitude?: number | null; longitude?: number | null }) =>
    one(api.put<Location>(`/locations/${id}`, input)),
  setStatus: (id: string, isActive: boolean) =>
    one(api.patch<Location & { alsoDeactivated: number }>(`/locations/${id}/status`, { isActive })),
  remove: (id: string) => api.delete<null>(`/locations/${id}`),
  /** Comes back inactive. */
  restore: (id: string) => one(api.post<Location>(`/locations/${id}/restore`)),
};

// ── Excel import (Admin Panel §4.3) ─────────────────────────────────────────
export type ImportRowStatus = 'new' | 'update' | 'unchanged' | 'error';
export interface ImportResult {
  rows: { row: number; path: string; status: ImportRowStatus; creates: string[]; errors: string[] }[];
  summary: { total: number; valid: number; errors: number; create: Record<LocationLevel, number>; updateVillages: number };
}

const send = (path: string, file: File) =>
  one(api.post<ImportResult>(path, file, { headers: { 'Content-Type': 'application/octet-stream' }, timeout: 180_000 }));

export const locationImportApi = {
  /** Downloads the .xlsx template through the authenticated client. */
  async downloadTemplate(): Promise<void> {
    const res = await http.get<Blob>('/locations/import/template', { responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sct-locations-template.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  },
  preview: (file: File) => send('/locations/import/preview', file),
  commit: (file: File) => send('/locations/import/commit', file),
};

// ── "Other" villages ─────────────────────────────────────────────────────────
export type OtherVillageStatus = 'PENDING' | 'MAPPED' | 'ADDED' | 'REJECTED';
export interface OtherVillage {
  id: string;
  talukaId: string;
  taluka: { id: string; name: string };
  talukaPath: string;
  name: string;
  farmer: { id: string; code: string; name: string } | null;
  status: OtherVillageStatus;
  village: { id: string; name: string } | null;
  note: string | null;
  resolvedAt: string | null;
  createdAt: string;
}
type Resolved = { resolved: number; farmersUpdated: number };

export const otherVillagesApi = {
  list: (query: Record<string, string>) => one(api.get<OtherVillage[]>('/other-villages', { params: query })),
  create: (input: { talukaId: string; name: string; farmerId?: string | null; note?: string }) =>
    one(api.post<OtherVillage>('/other-villages', input)),
  map: (id: string, villageId: string) => one(api.post<Resolved>(`/other-villages/${id}/map`, { villageId })),
  add: (id: string, input: { name?: string; code?: string | null; latitude?: number | null; longitude?: number | null }) =>
    one(api.post<Resolved & { villageId: string }>(`/other-villages/${id}/add`, input)),
  reject: (id: string, reason: string) => one(api.post<Resolved>(`/other-villages/${id}/reject`, { reason })),
};
