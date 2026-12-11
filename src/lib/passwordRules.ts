/** Same rules as the backend passwordSchema, so users see problems before submitting. */
export const PASSWORD_RULES: { test: (v: string) => boolean; label: string }[] = [
  { test: (v) => v.length >= 8 && v.length <= 128, label: '8–128 characters' },
  { test: (v) => /[a-z]/.test(v), label: 'A lower-case letter' },
  { test: (v) => /[A-Z]/.test(v), label: 'An upper-case letter' },
  { test: (v) => /[0-9]/.test(v), label: 'A number' },
  { test: (v) => /[^A-Za-z0-9]/.test(v), label: 'A symbol' },
];

export function passwordIsValid(v: string) {
  return PASSWORD_RULES.every((r) => r.test(v));
}
