import type { ApiError } from '@/api/errors';
import type { MappingOfficer, MappingOfficerRef, MappingRow, MappingSaveResult } from '@/api/officerMapping.api';
import { PROFILE_STATUS_LABEL } from '@/api/profiles.api';

/** Page-specific bits of the Officer–Distributor Mapping screen (Admin Panel §9.4 A07, build step 18a, FE-1). */

/** The 409 code of a save that would move distributors from another officer (resend with confirmMoves). */
export const MOVE_CONFIRMATION_REQUIRED = 'MOVE_CONFIRMATION_REQUIRED';
/** Server limit of assign / remove per save. */
export const MAPPING_SAVE_MAX = 500;

/** "Ravi Patil (OFF-000001) · 12 distributors" for the Officer dropdown. */
export const officerOptionLabel = (o: MappingOfficer) =>
  `${o.name} (${o.code}) · ${o.distributorCount} distributor${o.distributorCount === 1 ? '' : 's'}`;

/** "Ravi Patil (OFF-000001)", with the status when the officer is not active. */
export const officerRefLabel = (o: MappingOfficerRef | null | undefined) =>
  !o ? '—' : `${o.name} (${o.code})${o.status !== 'ACTIVE' ? ` · ${PROFILE_STATUS_LABEL[o.status] ?? o.status}` : ''}`;

/** The confirmation questions of a MOVE_CONFIRMATION_REQUIRED answer, one per distributor. */
export function moveQuestions(e: ApiError): string[] {
  return Array.isArray(e.details) ? e.details.map((d) => d.message).filter(Boolean) : [];
}

/** "2 assigned · 1 moved · 3 removed" (parts that are 0 left out). */
export function saveSummary(r: MappingSaveResult): string {
  const parts = [
    r.assigned ? `${r.assigned} assigned` : '',
    r.moved ? `${r.moved} moved` : '',
    r.removed ? `${r.removed} removed` : '',
    r.unchanged ? `${r.unchanged} unchanged` : '',
  ].filter(Boolean);
  return parts.length ? `Mapping saved: ${parts.join(' · ')}.` : 'Mapping saved: nothing changed.';
}

/** A distributor's name, code and role. */
export function DistributorLine({ d }: { d: MappingRow['distributor'] }) {
  return (
    <span className="block min-w-0">
      <span className="block truncate font-medium text-slate-900">{d.businessName}</span>
      <span className="block text-xs text-slate-500">
        <span className="font-mono">{d.code}</span>
        {d.tier ? ` · ${d.tier.name}` : ''}
        {d.areaLabel ? ` · ${d.areaLabel}` : ''}
      </span>
    </span>
  );
}
