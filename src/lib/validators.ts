/** Client-side checks that mirror the backend Zod schemas, so most mistakes are caught before a round trip. */

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const USERNAME_RE = /^[a-zA-Z0-9._-]+$/;
export const PHONE_RE = /^\+?[0-9\s-]{7,20}$/;
export const ROLE_CODE_RE = /^[A-Z][A-Z0-9_]*$/;

type Errors<K extends string> = Partial<Record<K, string>>;

export function validateUserProfile(v: {
  firstName: string;
  lastName: string;
  username: string;
  email: string;
  phone: string;
}): Errors<'firstName' | 'lastName' | 'username' | 'email' | 'phone'> {
  const e: Errors<'firstName' | 'lastName' | 'username' | 'email' | 'phone'> = {};
  if (!v.firstName.trim()) e.firstName = 'First name is required';
  else if (v.firstName.trim().length > 100) e.firstName = 'At most 100 characters';
  if (v.lastName.trim().length > 100) e.lastName = 'At most 100 characters';
  const u = v.username.trim();
  if (u.length < 3 || u.length > 50) e.username = 'Username must be 3–50 characters';
  else if (!USERNAME_RE.test(u)) e.username = 'Letters, numbers, dot, underscore and hyphen only';
  if (!EMAIL_RE.test(v.email.trim())) e.email = 'Enter a valid email address';
  if (v.phone.trim() && !PHONE_RE.test(v.phone.trim())) e.phone = 'Invalid phone number';
  return e;
}

export const hasErrors = (e: object) => Object.values(e).some(Boolean);

/** "" -> null for optional text fields. */
export const orNull = (v: string) => (v.trim() ? v.trim() : null);
