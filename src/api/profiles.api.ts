import { api } from './client';
import type { LocationLevel } from './locations.api';

/** SCT role profiles: Officers, Distributors and Farmers. */
export type ProfileStatus = 'PENDING' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED' | 'DEACTIVATED';

export const PROFILE_STATUS_LABEL: Record<ProfileStatus, string> = {
  PENDING: 'Pending approval',
  ACTIVE: 'Active',
  REJECTED: 'Rejected',
  SUSPENDED: 'Suspended',
  DEACTIVATED: 'Deactivated',
};

/** Distributor Account Status (can the account be used) and Profile Verification Status (is the business verified). */
export type AccountStatus = 'PENDING_ACTIVATION' | 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';
export const ACCOUNT_STATUS_LABEL: Record<AccountStatus, string> = {
  PENDING_ACTIVATION: 'Pending Activation',
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  DEACTIVATED: 'Deactivated',
};
export type VerificationStatus = 'NOT_STARTED' | 'DRAFT' | 'PENDING_VERIFICATION' | 'APPROVED' | 'REJECTED';
export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  NOT_STARTED: 'Not Started',
  DRAFT: 'Draft',
  PENDING_VERIFICATION: 'Pending Verification',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

export interface AreaRef {
  id: string;
  name: string;
  code: string | null;
  level: LocationLevel;
}
export interface LinkedUser {
  id: string;
  username: string;
  name: string;
}
export interface LinkableUser extends LinkedUser {
  email: string;
}
interface ProfileBase {
  id: string;
  code: string;
  mobile: string;
  status: ProfileStatus;
  statusReason: string | null;
  loginEnabled: boolean;
  userId: string | null;
  user: LinkedUser | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export interface Officer extends ProfileBase {
  name: string;
  firstName: string;
  lastName: string | null;
  email: string | null;
  designationId: string | null;
  designation: { id: string; code: string; name: string } | null;
  districts: AreaRef[];
  farmerCount: number;
  distributorCount: number;
  employeeId: string | null;
  photoKey: string | null;
  dateOfBirth: string | null;
  address: string | null;
}
export interface OfficerInput {
  employeeId: string;
  photoKey: string;
  dateOfBirth: string;
  address: string;
  firstName: string;
  lastName: string | null;
  mobile: string;
  email: string | null;
  designationId: string | null;
  districtIds: string[];
}

export interface Distributor extends Omit<ProfileBase, 'status'> {
  accountStatus: AccountStatus;
  verificationStatus: VerificationStatus;
  verificationRemarks: string | null;
  latitude: number | null;
  longitude: number | null;
  businessName: string;
  ownerName: string;
  email: string | null;
  gstin: string | null;
  tierId: string;
  tier: { id: string; code: string; name: string; areaLevel: LocationLevel; canAddSubordinates: boolean; canAddFarmers: boolean };
  parentId: string | null;
  parent: { id: string; code: string; businessName: string; accountStatus: AccountStatus } | null;
  officerId: string | null;
  officer: { id: string; code: string; name: string } | null;
  areas: (AreaRef & { assignedFrom: string })[];
  subordinateCount: number;
  farmerCount: number;
}
export interface DistributorInput {
  businessName: string;
  ownerName: string;
  mobile: string;
  email: string | null;
  gstin: string | null;
  parentId: string | null;
  officerId: string | null;
  areaIds: string[];
  latitude: number | null;
  longitude: number | null;
}
export type DistributorUpdate = Partial<Omit<DistributorInput, 'parentId' | 'areaIds'>>;

export interface Farmer extends ProfileBase {
  name: string;
  firstName: string;
  lastName: string | null;
  dateOfBirth: string | null;
  villageId: string;
  village: { id: string; name: string; code: string | null };
  villagePath: string;
  officerId: string | null;
  officer: { id: string; code: string; name: string } | null;
  distributorId: string | null;
  distributor: { id: string; code: string; businessName: string } | null;
  farmLatitude: number | null;
  farmLongitude: number | null;
  source: 'MANUAL' | 'APP';
  /** Registered within the `farmer.newBadgeDays` setting (step 13). */
  isNew?: boolean;
  /** Record fields (step 13): always on GET /farmers/:id, may be missing on list items. */
  photoKey?: string | null;
  whatsappConfirmed?: boolean | null;
  address?: string | null;
  farmAddress?: string | null;
  language?: 'en' | 'hi' | 'mr' | null;
}
export interface FarmerInput {
  firstName: string;
  lastName: string | null;
  mobile: string;
  dateOfBirth: string | null;
  villageId: string;
  officerId: string | null;
  distributorId: string | null;
  farmLatitude: number | null;
  farmLongitude: number | null;
  /** Step 13 record fields (see FarmerRecordInput in farmerManagement.api). */
  photoKey?: string | null;
  whatsappConfirmed?: boolean | null;
  address?: string | null;
  farmAddress?: string | null;
  language?: 'en' | 'hi' | 'mr' | null;
}

export interface OfficerOption {
  id: string;
  code: string;
  name: string;
  mobile: string;
  designation: string | null;
}
export interface DistributorOption {
  id: string;
  code: string;
  businessName: string;
  tierId: string;
  tier: { code: string; name: string; canAddSubordinates: boolean; canAddFarmers: boolean };
  areaIds: string[];
}

export interface StatusChange {
  status?: ProfileStatus;
  reason?: string;
  loginEnabled?: boolean;
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string | number>;

function profileApi<T, C, U, O>(base: string) {
  return {
    list: (query: Query, signal?: AbortSignal) => api.get<T[]>(base, { params: query, signal }),
    get: (id: string) => one(api.get<T>(`${base}/${id}`)),
    options: (search?: string) => one(api.get<O[]>(`${base}/options`, { params: search ? { search } : {} })),
    linkableUsers: (search?: string) => one(api.get<LinkableUser[]>(`${base}/linkable-users`, { params: search ? { search } : {} })),
    create: (input: C) => one(api.post<T>(base, input)),
    update: (id: string, input: U) => one(api.put<T>(`${base}/${id}`, input)),
    setStatus: (id: string, change: StatusChange) => one(api.patch<T>(`${base}/${id}/status`, change)),
    linkUser: (id: string, userId: string | null) => one(api.put<T>(`${base}/${id}/user`, { userId })),
    remove: (id: string) => api.delete<null>(`${base}/${id}`),
    restore: (id: string) => one(api.post<T>(`${base}/${id}/restore`)),
  };
}

export const officersApi = profileApi<Officer, OfficerInput & { userId?: string | null }, Partial<OfficerInput>, OfficerOption>(
  '/officers',
);
const distributorBase = profileApi<
  Distributor,
  DistributorInput & { tierId: string; userId?: string | null },
  DistributorUpdate,
  DistributorOption
>('/distributors');
type Ref = { id: string; code: string; businessName: string };
export interface HierarchyNode extends Ref {
  ownerName: string;
  parentId: string | null;
  accountStatus: AccountStatus;
  verificationStatus: VerificationStatus;
  tier: { id: string; code: string; name: string; sortOrder: number };
  subordinateCount: number;
  farmerCount: number;
}
export interface HierarchyChange {
  id: string;
  batchId: string;
  distributor: Ref;
  from: Ref | null;
  to: Ref | null;
  isReplacement: boolean;
  effectiveFrom: string;
  reason: string;
  changedBy: string | null;
  createdAt: string;
}
export interface EligibleParent extends Ref {
  tier: { id: string; name: string };
  path: string;
}
export interface ChangeParentPreview {
  distributor: Ref;
  currentPath: string;
  newPath: string;
  notice: string;
  subordinates: (Ref & { accountStatus: AccountStatus; tier: { id: string; name: string } })[];
}
export interface DistributorAreas {
  areas: { location: AreaRef & { parentName: string | null }; assignedFrom: string; assignedBy: string | null }[];
  history: {
    id: string;
    location: { id: string; name: string; level: LocationLevel | null };
    action: 'ADDED' | 'REMOVED';
    effectiveDate: string;
    reason: string | null;
    changedBy: string | null;
    createdAt: string;
  }[];
}
/** A pin of the Distributor Location Map (DA12): the business location pin of a live Distributor. */
export interface MapMarker extends Ref {
  accountStatus: AccountStatus;
  latitude: number;
  longitude: number;
  tier: { id: string; code: string; name: string };
  /** Live farmers who selected this Distributor (marker label). */
  farmerCount: number;
  /** Step 19 (marker popup): owner name, mobile, verification status and the current assigned areas. */
  ownerName: string;
  mobile: string;
  verificationStatus: VerificationStatus;
  areas: { id: string; name: string; level: LocationLevel }[];
}

/** Distributor accounts: no generic /status; account status, login, hierarchy and areas have their own routes. */
export const distributorsApi = {
  ...distributorBase,
  setAccountStatus: (id: string, status: Exclude<AccountStatus, 'PENDING_ACTIVATION'>, reason?: string) =>
    one(api.patch<Distributor>(`/distributors/${id}/account-status`, { status, ...(reason ? { reason } : {}) })),
  setLogin: (id: string, loginEnabled: boolean) => one(api.patch<Distributor>(`/distributors/${id}/login-permission`, { loginEnabled })),
  tree: () => one(api.get<{ root: string; nodes: HierarchyNode[] }>('/distributors/hierarchy-tree')),
  history: (query: Query, signal?: AbortSignal) => api.get<HierarchyChange[]>('/distributors/hierarchy-history', { params: query, signal }),
  eligibleParents: (tierId: string, excludeId?: string, search?: string) =>
    one(
      api.get<EligibleParent[]>('/distributors/eligible-parents', {
        params: { tierId, ...(excludeId ? { excludeId } : {}), ...(search ? { search } : {}) },
      }),
    ),
  previewChangeParent: (id: string, newParentId: string) =>
    one(api.post<ChangeParentPreview>(`/distributors/${id}/change-parent/preview`, { newParentId })),
  changeParent: (
    id: string,
    body: { newParentId: string; effectiveFrom: string; reason: string; replacements: { subordinateId: string; newParentId: string }[] },
  ) => one(api.post<{ batchId: string; moved: number }>(`/distributors/${id}/change-parent`, body)),
  areas: (id: string) => one(api.get<DistributorAreas>(`/distributors/${id}/areas`)),
  addAreas: (id: string, locationIds: string[], assignedFrom?: string) =>
    one(api.post<DistributorAreas>(`/distributors/${id}/areas`, { locationIds, ...(assignedFrom ? { assignedFrom } : {}) })),
  removeArea: (id: string, locationId: string, reason: string) =>
    one(api.delete<DistributorAreas>(`/distributors/${id}/areas/${locationId}`, { data: { reason } })),
  /**
   * distributors:list. Query: tierId (Role), status (Account Status), locationId (step 19: Division / Block (Taluka) /
   * Village / District / State — a Distributor matches when one of its assigned areas is that location, lies under it or
   * contains it). `withoutPin` = matching Distributors without a map pin.
   */
  map: (query: Query) => one(api.get<{ markers: MapMarker[]; withoutPin: number }>('/distributors/map', { params: query })),
};

export interface OfficerActivity {
  profile: Officer;
  distributors: (Ref & { accountStatus: AccountStatus; tier: { name: string } })[];
  farmers: { total: number; recent: { id: string; code: string; name: string; village: string }[] };
  reassignments: {
    id: string;
    direction: 'IN' | 'OUT';
    officer: { id: string; code: string; name: string } | null;
    replacement: { id: string; code: string; name: string } | null;
    farmers: number;
    distributors: number;
    openTasks: number;
    reason: string;
    createdAt: string;
  }[];
  history: { id: string; action: string; createdAt: string; by: string | null }[];
  unreadNotifications: number;
}
export interface DeactivatePreview {
  officer: { id: string; code: string; name: string };
  replacement: { id: string; code: string; name: string };
  counts: { farmers: number; distributors: number; openTasks: number };
  conflicts: { type: 'DISTRICT_NOT_COVERED'; locationId: string; name: string; farmers: number }[];
}
export const officerExtrasApi = {
  activity: (id: string) => one(api.get<OfficerActivity>(`/officers/${id}/activity`)),
  previewDeactivate: (id: string, replacementOfficerId: string) =>
    one(api.post<DeactivatePreview>(`/officers/${id}/deactivate/preview`, { replacementOfficerId })),
  deactivate: (id: string, replacementOfficerId: string, reason: string) =>
    one(api.post<Officer>(`/officers/${id}/deactivate`, { replacementOfficerId, reason })),
};
export const farmersApi = profileApi<
  Farmer,
  FarmerInput & { userId?: string | null },
  /** expectedUpdatedAt: the updatedAt the form was filled from; 409 when the farmer changed since. */
  Partial<FarmerInput> & { expectedUpdatedAt?: string },
  { id: string; code: string; name: string }
>('/farmers');
