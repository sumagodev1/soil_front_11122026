import { api } from './client';
import type { AccountStatus, VerificationStatus } from './profiles.api';
import type { LocationLevel } from './locations.api';

/**
 * Distributor Profile Verification and change requests (Admin Panel §8.2–8.3, §11.5).
 * Uses the RBAC module `distributors` (list / view / approve / reject / edit).
 */

export type ChangeStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
export type HistoryAction = 'SUBMITTED' | 'APPROVED' | 'REJECTED';

/** Fields that, after approval, change only through a change request. */
export interface SensitiveFields {
  businessName: string;
  licenseNumber: string | null;
  licenseDocKey: string | null;
  gstin: string | null;
  addressLine: string | null;
  villageId: string | null;
  pinCode: string | null;
  latitude: number | null;
  longitude: number | null;
  mapAddress: string | null;
}
export const SENSITIVE_FIELDS: (keyof SensitiveFields)[] = [
  'businessName',
  'licenseNumber',
  'licenseDocKey',
  'gstin',
  'addressLine',
  'villageId',
  'pinCode',
  'latitude',
  'longitude',
  'mapAddress',
];

export interface VerificationQueueItem {
  id: string;
  code: string;
  businessName: string;
  ownerName: string;
  mobile: string;
  tier: { id: string; code: string; name: string };
  parent: { id: string; code: string; businessName: string } | null;
  verificationStatus: VerificationStatus;
  verificationRemarks: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  accountStatus: AccountStatus;
  village: { id: string; name: string } | null;
  hasPendingChangeRequest: boolean;
}

export interface VillageRef {
  id: string;
  name: string;
  /** "Village, Taluka, District, State". */
  path: string;
}

export interface DistributorFullProfile {
  id: string;
  code: string;
  businessName: string;
  ownerName: string;
  mobile: string;
  email: string | null;
  gstin: string | null;
  accountStatus: AccountStatus;
  loginEnabled: boolean;
  verificationStatus: VerificationStatus;
  verificationRemarks: string | null;
  submittedAt: string | null;
  approvedAt: string | null;
  /** Name of the admin who approved. */
  approvedBy: string | null;
  updatedAt: string;
  tier: { id: string; code: string; name: string; areaLevel: LocationLevel };
  parent: { id: string; code: string; businessName: string } | null;
  dateOfBirth: string | null;
  familyMobile: string | null;
  selfPhotoKey: string | null;
  shopPhotoKey: string | null;
  additionalPhotoKeys: string[];
  licenseNumber: string | null;
  licenseDocKey: string | null;
  addressLine: string | null;
  pinCode: string | null;
  mapAddress: string | null;
  village: VillageRef | null;
  latitude: number | null;
  longitude: number | null;
  landArea: number | null;
  landUnit: { id: string; name: string } | null;
  crops: { id: string; name: string }[];
  isSctVedicUser: boolean | null;
  fieldOfficerAppointed: boolean;
  offices: { id: string; name: string; address: string }[];
  fieldOfficers: { id: string; name: string; mobile: string }[];
  /** Required-to-submit fields still empty, by API name. */
  missing: string[];
  /** Newest first. */
  history: { id: string; action: HistoryAction; remarks: string | null; actorName: string | null; createdAt: string }[];
  pendingChangeRequestId: string | null;
}

export interface ChangeRequest {
  id: string;
  status: ChangeStatus;
  /** The distributor's note. */
  note: string | null;
  /** The admin's rejection remarks. */
  remarks: string | null;
  distributor: { id: string; code: string; businessName: string; ownerName: string; mobile: string };
  /** API names of the changed fields. */
  fields: (keyof SensitiveFields)[];
  changes: Partial<SensitiveFields>;
  /** The profile's values when the request was made. */
  previous: Partial<SensitiveFields>;
  /** The profile's live values right now for the same fields (an admin may have corrected them since). */
  current: Partial<SensitiveFields>;
  /** The distributor row's updatedAt; sent back as expectedProfileUpdatedAt with a decision. */
  profileUpdatedAt: string;
  /** Labels for the villageId values in changes / previous / current. */
  villages: VillageRef[];
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Admin direct correction: any subset of the business-profile fields, sensitive ones included. */
export interface BusinessProfileInput extends Partial<SensitiveFields> {
  ownerName?: string;
  email?: string | null;
  dateOfBirth?: string | null;
  familyMobile?: string | null;
  selfPhotoKey?: string | null;
  shopPhotoKey?: string | null;
  additionalPhotoKeys?: string[];
  landArea?: number | null;
  landUnitId?: string | null;
  cropIds?: string[];
  isSctVedicUser?: boolean | null;
  fieldOfficerAppointed?: boolean;
  /** Replaces the whole list. */
  offices?: { name: string; address: string }[];
  /** Replaces the whole list. */
  fieldOfficers?: { name: string; mobile: string }[];
  /** The profile's updatedAt the admin saw; a change made since answers 409. */
  expectedUpdatedAt?: string;
}

type Query = Record<string, string | number | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const verificationApi = {
  queue: (query: Query, signal?: AbortSignal) => api.get<VerificationQueueItem[]>('/profile-verifications', { params: query, signal }),
  get: (distributorId: string) => one(api.get<DistributorFullProfile>(`/profile-verifications/${distributorId}`)),
  approve: (distributorId: string, body: { expectedUpdatedAt?: string } = {}) =>
    one(api.post<DistributorFullProfile>(`/profile-verifications/${distributorId}/approve`, body)),
  reject: (distributorId: string, body: { remarks: string; expectedUpdatedAt?: string }) =>
    one(api.post<DistributorFullProfile>(`/profile-verifications/${distributorId}/reject`, body)),
};

/**
 * Freshness of a change-request decision: expectedUpdatedAt is the request's updatedAt,
 * expectedProfileUpdatedAt the distributor profile's; either one stale answers 409.
 */
export interface ChangeDecisionVersion {
  expectedUpdatedAt?: string;
  expectedProfileUpdatedAt?: string;
}

export const changeRequestsApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<ChangeRequest[]>('/profile-change-requests', { params: query, signal }),
  get: (id: string) => one(api.get<ChangeRequest>(`/profile-change-requests/${id}`)),
  approve: (id: string, body: ChangeDecisionVersion = {}) => one(api.post<ChangeRequest>(`/profile-change-requests/${id}/approve`, body)),
  reject: (id: string, body: { remarks: string } & ChangeDecisionVersion) =>
    one(api.post<ChangeRequest>(`/profile-change-requests/${id}/reject`, body)),
};

export const distributorsBusinessApi = {
  /** PUT /distributors/:id/business-profile (distributors:edit). Does not change the verification status. */
  correct: (id: string, input: BusinessProfileInput) => one(api.put<DistributorFullProfile>(`/distributors/${id}/business-profile`, input)),
};

/** API field name → label shown to admins. */
export const FIELD_LABEL: Record<string, string> = {
  businessName: 'Firm name',
  ownerName: 'Owner name',
  mobile: 'Registered mobile',
  email: 'Email',
  gstin: 'GSTIN',
  dateOfBirth: 'Date of birth',
  familyMobile: 'Family mobile',
  selfPhotoKey: 'Self photo',
  shopPhotoKey: 'Shop front photo',
  additionalPhotoKeys: 'Additional photos',
  licenseNumber: 'Licence number',
  licenseDocKey: 'Licence document',
  addressLine: 'Address',
  villageId: 'Village',
  pinCode: 'PIN code',
  mapAddress: 'Map address',
  latitude: 'Latitude',
  longitude: 'Longitude',
  landArea: 'Land area',
  landUnitId: 'Land unit',
  cropIds: 'Crops',
  isSctVedicUser: 'SCT Vedic user',
  fieldOfficerAppointed: 'Field officer appointed',
  offices: 'Offices',
  fieldOfficers: 'Field officers',
};
export const fieldLabel = (f: string) => FIELD_LABEL[f] ?? f;

export const CHANGE_STATUS_LABEL: Record<ChangeStatus, string> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
export const HISTORY_LABEL: Record<HistoryAction, string> = {
  SUBMITTED: 'Submitted for verification',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};
export const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;
