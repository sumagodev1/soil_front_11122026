import { useMemo } from 'react';
import { useAppSelector } from '@/app/hooks';
import { useCan } from './useCan';

/**
 * Record-level checks for the signed-in user, mirroring the backend:
 * - a permission with scope OWN only applies to records the user created;
 * - nobody may change their own status/roles/password-by-admin or delete themselves;
 * - only a Super Admin may manage a Super Admin account or assign the Super Admin role.
 * These checks only decide what the UI offers; the API enforces the same rules.
 */
export function useActor() {
  const c = useCan();
  const userId = useAppSelector((s) => s.auth.user?.id ?? '');

  return useMemo(
    () => ({
      ...c,
      userId,
      /** Holds `key` for a record created by `createdById` (ALL, or OWN and the creator). */
      canOn(key: string, createdById: string | null | undefined): boolean {
        const scope = c.scopeOf(key);
        return scope === 'ALL' || (scope === 'OWN' && !!createdById && createdById === userId);
      },
      isSelf: (id: string) => id === userId,
    }),
    [c, userId],
  );
}

export const SUPER_ADMIN_ROLE = 'SUPER_ADMIN';
