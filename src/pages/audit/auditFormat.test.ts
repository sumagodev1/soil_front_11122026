import { describe, expect, it } from 'vitest';
import { actionLabel, actionTone, localDayRange } from './auditFormat';

describe('audit formatting', () => {
  it('turns action codes into sentences', () => {
    expect(actionLabel('USER_ROLES_ASSIGNED')).toBe('User roles assigned');
    expect(actionLabel('AUTH_LOGIN')).toBe('Auth login');
  });

  it('colours destructive and security events first', () => {
    expect(actionTone('USER_DELETED')).toBe('red');
    expect(actionTone('AUTH_LOGIN_FAILED')).toBe('red');
    expect(actionTone('AUTH_TOKEN_REUSE_DETECTED')).toBe('blue');
    expect(actionTone('ROLE_PERMISSIONS_UPDATED')).toBe('amber');
    expect(actionTone('USER_CREATED')).toBe('green');
    expect(actionTone('SOMETHING_ELSE')).toBe('gray');
  });

  it('sends whole local days as exact instants', () => {
    const r = localDayRange('2026-12-01', '2026-12-08');
    expect(new Date(r.from!).getTime()).toBe(new Date(2026, 11, 1, 0, 0, 0, 0).getTime());
    expect(new Date(r.to!).getTime()).toBe(new Date(2026, 11, 8, 23, 59, 59, 999).getTime());
    expect(localDayRange('', '')).toEqual({});
  });
});
