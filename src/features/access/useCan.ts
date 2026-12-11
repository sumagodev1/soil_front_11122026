import { useCallback, useMemo } from 'react';
import { useAppSelector } from '@/app/hooks';
import type { PermissionScope } from '@/api/types';

export interface Can {
  /** Holds the permission (any scope). */
  can: (key: string) => boolean;
  canAny: (keys: string[]) => boolean;
  canAll: (keys: string[]) => boolean;
  /** 'ALL', 'OWN' or null. */
  scopeOf: (key: string) => PermissionScope | null;
  isSuperAdmin: boolean;
}

/**
 * The single source of permission checks in the UI. Mirrors the backend AccessContext:
 * Super Admin holds every permission with scope ALL.
 * UI checks only hide what the user cannot do - the API enforces every rule again.
 */
export function useCan(): Can {
  const { isSuperAdmin, permissions } = useAppSelector((s) => s.access);

  const can = useCallback((key: string) => isSuperAdmin || key in permissions, [isSuperAdmin, permissions]);
  const scopeOf = useCallback(
    (key: string): PermissionScope | null => (isSuperAdmin ? 'ALL' : (permissions[key] ?? null)),
    [isSuperAdmin, permissions],
  );

  return useMemo(
    () => ({
      can,
      canAny: (keys: string[]) => keys.some(can),
      canAll: (keys: string[]) => keys.every(can),
      scopeOf,
      isSuperAdmin,
    }),
    [can, scopeOf, isSuperAdmin],
  );
}

/** Normalises the `permission` prop shape used by guards. */
export type PermissionRequirement = string | string[];

export function meets(c: Can, required: PermissionRequirement | undefined, mode: 'all' | 'any' = 'all'): boolean {
  if (!required || (Array.isArray(required) && required.length === 0)) return true;
  const keys = Array.isArray(required) ? required : [required];
  return mode === 'any' ? c.canAny(keys) : c.canAll(keys);
}
