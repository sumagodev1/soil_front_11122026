import type { User } from '@/api/users.api';
import { SUPER_ADMIN_ROLE, useActor } from '@/features/access/useActor';

export type UserAction = 'view' | 'edit' | 'status' | 'roles' | 'reset_password' | 'unlock' | 'delete' | 'restore';

/**
 * What the signed-in user may do to one user record, with the reason when not.
 * Mirrors the backend: permission + OWN scope (records you created), no self-management of
 * status/roles/password/deletion, and only a Super Admin may touch a Super Admin account.
 * Permission-escalation (target holds permissions you do not) is checked by the API only,
 * because the UI does not know other users' full permissions without an extra request.
 */
export function useUserRules() {
  const actor = useActor();

  return (u: User, action: UserAction): { allowed: boolean; reason?: string } => {
    const key = action === 'view' ? 'users:view' : action === 'delete' || action === 'restore' ? 'users:delete' : 'users:edit';
    if (!actor.canOn(key, u.createdById)) {
      return { allowed: false, reason: actor.can(key) ? 'You can only manage users you created' : `Requires ${key}` };
    }
    if (action === 'view' || (action === 'edit' && actor.isSelf(u.id))) return { allowed: true };
    if (actor.isSelf(u.id)) {
      const reason =
        action === 'delete'
          ? 'You cannot delete your own account'
          : action === 'reset_password'
            ? 'Use My profile to change your own password'
            : 'You cannot change this on your own account';
      return { allowed: false, reason };
    }
    if (!actor.isSuperAdmin && u.roles.some((r) => r.code === SUPER_ADMIN_ROLE)) {
      return { allowed: false, reason: 'Only a Super Admin can manage a Super Admin account' };
    }
    return { allowed: true };
  };
}
