import { describe, expect, it } from 'vitest';
import { hasErrors, orNull, validateUserProfile } from './validators';
import { passwordIsValid, PASSWORD_RULES } from './passwordRules';

const valid = { firstName: 'Jane', lastName: '', username: 'jane.doe', email: 'jane@example.com', phone: '' };

describe('validateUserProfile', () => {
  it('accepts a valid profile', () => {
    expect(validateUserProfile(valid)).toEqual({});
    expect(hasErrors(validateUserProfile(valid))).toBe(false);
  });

  it('reports each invalid field', () => {
    const e = validateUserProfile({ firstName: ' ', lastName: 'x'.repeat(101), username: 'no spaces', email: 'nope', phone: 'abc' });
    expect(Object.keys(e).sort()).toEqual(['email', 'firstName', 'lastName', 'phone', 'username']);
    expect(validateUserProfile({ ...valid, username: 'ab' }).username).toBe('Username must be 3–50 characters');
  });

  it('accepts international phone numbers', () => {
    expect(validateUserProfile({ ...valid, phone: '+91 98765-43210' }).phone).toBeUndefined();
  });

  it('orNull turns blank text into null', () => {
    expect(orNull('   ')).toBeNull();
    expect(orNull(' x ')).toBe('x');
  });
});

describe('password rules (mirror the backend policy)', () => {
  it('requires every class and 8–128 characters', () => {
    expect(passwordIsValid('Str0ng#Pass')).toBe(true);
    for (const weak of ['alllower1!', 'ALLUPPER1!', 'NoDigits!!', 'NoSymbol123', 'Sh0rt!', `Aa1!${'a'.repeat(125)}`]) {
      expect(passwordIsValid(weak), weak).toBe(false);
    }
  });

  it('names exactly the rules that fail', () => {
    expect(PASSWORD_RULES.filter((r) => !r.test('password')).map((r) => r.label)).toEqual(['An upper-case letter', 'A number', 'A symbol']);
  });
});
