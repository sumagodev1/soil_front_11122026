import { api } from './client';
import type { AccountStatus, ProfileStatus } from './profiles.api';

/**
 * Officer–Distributor Mapping (Admin Panel §9.4, A07; build step 18a). A Distributor belongs to one Officer at a time
 * (`distributor.officerId`); Officers see their mapped Distributors read-only in the Officer App. Every add / move /
 * remove is kept in the mapping history (old and new Officer, admin user, time) and audited; the affected Officers are
 * notified. Moves made elsewhere (distributor form, officer Deactivate & Reassign) are recorded in the same history.
 * RBAC module `officer_distributor_map`: list (page, officers, history) / edit (assign, move, remove).
 * OWN scope = the Distributor was created by the caller.
 */

type Query = Record<string, string | number | boolean | undefined>;
const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export type Person = { id: string; name: string };

export interface MappingOfficerRef {
  id: string;
  code: string;
  name: string;
  status: ProfileStatus;
}

/** One row of GET /officer-distributor-map (a live distributor and its current Officer). */
export interface MappingRow {
  distributor: {
    id: string;
    code: string;
    businessName: string;
    ownerName: string;
    tier: { id: string; name: string } | null;
    mobile: string;
    accountStatus: AccountStatus;
    /** Assigned areas, e.g. "Wagholi, Kesnand +2" (empty string when none). */
    areaLabel: string;
  };
  /** Current Officer, or null (unmapped). */
  officer: MappingOfficerRef | null;
  /** When / by whom the current mapping was made (from the history; null when unknown or unmapped). */
  mappedAt: string | null;
  mappedBy: Person | null;
}

/** ACTIVE officers for the Officer dropdown, with their current mapped-distributor counts. */
export interface MappingOfficer {
  id: string;
  code: string;
  name: string;
  mobile: string;
  designation: { id: string; name: string } | null;
  districts: { id: string; name: string }[];
  distributorCount: number;
}

export type MappingAction = 'ASSIGNED' | 'MOVED' | 'REMOVED';
/** Where the change was made. */
export type MappingSource = 'MAPPING_SCREEN' | 'DISTRIBUTOR_FORM' | 'OFFICER_DEACTIVATION';

export interface MappingHistoryRow {
  id: string;
  distributor: { id: string; code: string; businessName: string };
  action: MappingAction;
  fromOfficer: MappingOfficerRef | null;
  toOfficer: MappingOfficerRef | null;
  source: MappingSource;
  by: Person | null;
  reason: string | null;
  at: string;
}

export interface MappingSaveInput {
  /** The Officer being edited (must be ACTIVE; else 422 body.officerId). */
  officerId: string;
  /** Distributors to map to this Officer (ACTIVE accounts only; ≤ 500). Already mapped to it → unchanged. */
  assign: string[];
  /** Distributors to unmap from this Officer (must currently be mapped to it; else 422 body.remove.<i>; ≤ 500). */
  remove: string[];
  /**
   * Required true when an `assign` distributor is mapped to another Officer. Without it the server answers 409
   * MOVE_CONFIRMATION_REQUIRED, details [{ field: 'assign.<i>', message: '<Distributor> is already assigned to
   * <Officer>. Move to <new Officer>?' }] and nothing changes.
   */
  confirmMoves?: boolean;
}

export interface MappingSaveResult {
  assigned: number;
  moved: number;
  removed: number;
  unchanged: number;
}

export const officerMappingApi = {
  /** officer_distributor_map:list. ACTIVE officers (plain array, name order). */
  officers: () => one(api.get<MappingOfficer[]>('/officer-distributor-map/officers')),
  /**
   * officer_distributor_map:list. Live distributors (scope applied). Query: page, limit, search (business / owner name,
   * code, mobile), officerId (mapped to this officer), mapped ('mapped' | 'unmapped'; omitted = all), tierId, locationId
   * (an assigned area overlaps it: Division / Block / Village), accountStatus (default ACTIVE; 'ALL' = every status),
   * sortBy createdAt | businessName | mappedAt (default createdAt: newest first), sortOrder (default desc).
   */
  list: (query: Query, signal?: AbortSignal) => api.get<MappingRow[]>('/officer-distributor-map', { params: query, signal }),
  /**
   * officer_distributor_map:edit. Save Changes for one Officer: assigns / moves / removes in one transaction; each change
   * is logged; the affected Officers are notified (assigned / removed). Stale data (a distributor changed meanwhile)
   * → 409 "Mappings changed while you were editing. Reload and try again.".
   */
  save: (body: MappingSaveInput) => one(api.post<MappingSaveResult>('/officer-distributor-map', body)),
  /** officer_distributor_map:edit. Removes one distributor's mapping (unmapped → 409). The Officer is notified. */
  remove: (distributorId: string) => one(api.delete<{ distributorId: string; removed: true }>(`/officer-distributor-map/${distributorId}`)),
  /**
   * officer_distributor_map:list. Query: page, limit, distributorId, officerId (as old or new Officer), action, source,
   * from / to (IST dates). Newest first.
   */
  history: (query: Query, signal?: AbortSignal) =>
    api.get<MappingHistoryRow[]>('/officer-distributor-map/history', { params: query, signal }),
};
