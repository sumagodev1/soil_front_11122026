import type { ReactNode } from 'react';
import { meets, useCan, type PermissionRequirement } from '@/features/access/useCan';

interface Props {
  /** One key or several. With several, `mode` decides whether all or any are needed. */
  permission?: PermissionRequirement;
  mode?: 'all' | 'any';
  /** Rendered when the check fails. Defaults to nothing (the element is hidden). */
  fallback?: ReactNode;
  children: ReactNode;
}

/**
 * Shows its children only when the user has the permission(s).
 *
 *   <PermissionGuard permission="users:create"><Button>Add user</Button></PermissionGuard>
 *   <PermissionGuard permission={['users:update', 'users:delete']} mode="any">...</PermissionGuard>
 */
export function PermissionGuard({ permission, mode = 'all', fallback = null, children }: Props) {
  const c = useCan();
  return <>{meets(c, permission, mode) ? children : fallback}</>;
}
