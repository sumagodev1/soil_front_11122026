import type { BadgeTone } from '@/components/common/Badge';

/** "USER_ROLES_ASSIGNED" → "User roles assigned". */
export function actionLabel(action: string): string {
  const s = action.toLowerCase().replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Colour by the kind of event, so destructive and security events stand out in the list. */
export function actionTone(action: string): BadgeTone {
  if (/DELETED|FAILED|LOCKED|REVOKED|DENIED/.test(action)) return 'red';
  if (/PASSWORD|STATUS|ASSIGNED|PERMISSIONS|ROLE/.test(action)) return 'amber';
  if (/CREATED|RESTORED/.test(action)) return 'green';
  if (/AUTH_/.test(action)) return 'blue'; // not 'brand': the brand is green, like creations
  return 'gray';
}

/**
 * The API reads a date-only "to" as the end of that day in UTC. Users mean their own day, so
 * date inputs are sent as exact instants: local midnight, and local 23:59:59.999.
 */
export function localDayRange(from: string, to: string): { from?: string; to?: string } {
  const out: { from?: string; to?: string } = {};
  if (from) out.from = new Date(`${from}T00:00:00`).toISOString();
  if (to) out.to = new Date(`${to}T23:59:59.999`).toISOString();
  return out;
}
