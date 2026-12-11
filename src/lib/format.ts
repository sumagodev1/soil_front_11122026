const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

export function formatDateTime(value: string | null | undefined): string {
  return value ? dateTime.format(new Date(value)) : '—';
}

export function formatDate(value: string | null | undefined): string {
  return value ? dateOnly.format(new Date(value)) : '—';
}

/** "3 minutes ago", "yesterday", … - falls back to the date after a month. */
export function timeAgo(value: string | null | undefined): string {
  if (!value) return 'Never';
  const diff = (new Date(value).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return 'just now';
  if (abs < 3600) return relative.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return relative.format(Math.round(diff / 86400), 'day');
  return formatDate(value);
}

export function fullName(u: { firstName: string; lastName: string | null }): string {
  return [u.firstName, u.lastName].filter(Boolean).join(' ');
}

export function initials(u: { firstName: string; lastName: string | null }): string {
  return ((u.firstName[0] ?? '') + (u.lastName?.[0] ?? '')).toUpperCase();
}
