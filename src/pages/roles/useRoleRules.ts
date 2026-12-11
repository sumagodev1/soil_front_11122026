import type { Role } from '@/api/roles.api';
import { SUPER_ADMIN_ROLE } from '@/features/access/useActor';
import { useCan } from '@/features/access/useCan';

export type RoleAction = 'view' | 'edit' | 'status' | 'permissions' | 'sidebar' | 'delete' | 'restore';

/**
 * What the signed-in user may do to one role, with the reason when not. Mirrors the backend:
 * system roles (their permissions and sidebar included) can only be changed by a Super Admin and can never be renamed, deactivated or
 * deleted; the Super Admin role's permissions are implicit; a role still assigned to users
 * cannot be deleted. "Role has permissions you do not hold" is enforced by the API.
 */
export function useRoleRules() {
  const { can, isSuperAdmin } = useCan();

  return (role: Role, action: RoleAction): { allowed: boolean; reason?: string } => {
    const key = action === 'view' ? 'roles:view' : action === 'delete' || action === 'restore' ? 'roles:delete' : 'roles:edit';
    if (!can(key)) return { allowed: false, reason: `Requires ${key}` };
    if (action === 'view' || action === 'restore') return { allowed: true };

    if (role.isSystem) {
      if (action === 'status') return { allowed: false, reason: 'System roles cannot be deactivated' };
      if (action === 'delete') return { allowed: false, reason: 'System roles cannot be deleted' };
      if (!isSuperAdmin) return { allowed: false, reason: 'Only a Super Admin can modify a system role' };
    }
    if (action === 'permissions' && role.code === SUPER_ADMIN_ROLE) {
      return { allowed: false, reason: 'Super Admin implicitly holds every permission' };
    }
    if (action === 'sidebar' && role.code === SUPER_ADMIN_ROLE) {
      return { allowed: false, reason: 'Super Admin sees every menu item' };
    }
    if (action === 'delete' && role.userCount > 0) {
      return { allowed: false, reason: `Assigned to ${role.userCount} user(s). Remove it from them first.` };
    }
    return { allowed: true };
  };
}
