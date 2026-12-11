import { useEffect, useState } from 'react';
import { rolesApi, type Role } from '@/api/roles.api';
import { useCan } from '@/features/access/useCan';

/**
 * All live roles for pickers and filters. Loaded only when the user may list roles
 * (`roles:list`); otherwise `available` is false and screens hide role pickers.
 */
export function useRoleOptions() {
  const { can } = useCan();
  const available = can('roles:list');
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(available);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!available) return;
    let alive = true;
    setLoading(true);
    rolesApi
      .all()
      .then((r) => alive && setRoles(r))
      .catch((e: Error) => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [available]);

  return { roles, loading, error, available };
}
