import { api } from './client';
import type { PermissionScope } from './types';
import type { User } from './users.api';

export interface Role {
  id: string;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  userCount: number;
  permissionCount: number;
}

export interface RoleGrant {
  id: string;
  key: string;
  description: string | null;
  isActive: boolean;
  module: { id: string; code: string; name: string };
  action: { id: string; code: string; name: string };
  scope: PermissionScope;
  grantedAt: string;
}

export interface GrantInput {
  permissionId: string;
  scope: PermissionScope;
}

export interface CreateRoleInput {
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  permissions: GrantInput[];
  /** Sidebar items. Left out: every item the role may open. */
  menuIds?: string[];
}

export interface MatrixCell {
  permissionId: string;
  key: string;
  isActive: boolean;
  granted?: PermissionScope | null;
}

export interface PermissionMatrix {
  actions: { id: string; code: string; name: string }[];
  modules: {
    id: string;
    code: string;
    name: string;
    isActive: boolean;
    depth: number;
    parentId: string | null;
    cells: Record<string, MatrixCell | null>;
  }[];
  roleId?: string;
}

/** One sidebar item as seen by a role (Roles → Sidebar). */
export interface RoleSidebarItem {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  route: string | null;
  sortOrder: number;
  isActive: boolean;
  /** The module the item belongs to: its permissions are offered on the item's row. */
  module: { id: string; code: string; name: string } | null;
  /** No route: shows when one of its children is visible, needs no tick. */
  isGroup: boolean;
  /** Ticked for this role. */
  assigned: boolean;
  /** Any one unlocks the item; empty = open to every signed-in user. */
  permissions: { key: string; isActive: boolean }[];
  roleHasPermission: boolean;
  /** A user with only this role would see it. */
  visible: boolean;
  children: RoleSidebarItem[];
}

export interface RoleSidebar {
  roleId: string;
  roleName: string;
  isSuperAdmin: boolean;
  items: RoleSidebarItem[];
}

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const rolesApi = {
  list: (query: Record<string, string | number>, signal?: AbortSignal) => api.get<Role[]>('/roles', { params: query, signal }),
  /** Every live role, for pickers (the API caps a page at 100). */
  all: () => one(api.get<Role[]>('/roles', { params: { limit: 100, sortBy: 'name', sortOrder: 'asc' } })),
  get: (id: string) => one(api.get<Role>(`/roles/${id}`)),
  create: (input: CreateRoleInput) => one(api.post<Role>('/roles', input)),
  update: (id: string, input: { name?: string; description?: string | null }) => one(api.put<Role>(`/roles/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Role>(`/roles/${id}/status`, { isActive })),
  permissions: (id: string) => one(api.get<RoleGrant[]>(`/roles/${id}/permissions`)),
  setPermissions: (id: string, permissions: GrantInput[]) => api.put<unknown>(`/roles/${id}/permissions`, { permissions }),
  users: (id: string, query: Record<string, string | number>, signal?: AbortSignal) =>
    api.get<User[]>(`/roles/${id}/users`, { params: query, signal }),
  menus: (id: string) => one(api.get<RoleSidebar>(`/roles/${id}/menus`)),
  /** The blank menu tree a new role starts from (New role wizard). */
  menuTemplate: () => one(api.get<RoleSidebar>('/roles/menu-template')),
  setMenus: (id: string, menuIds: string[]) =>
    one(api.put<RoleSidebar & { added: number; removed: number }>(`/roles/${id}/menus`, { menuIds })),
  remove: (id: string) => api.delete<null>(`/roles/${id}`),
  restore: (id: string) => one(api.post<Role>(`/roles/${id}/restore`)),
  matrix: (roleId?: string) => one(api.get<PermissionMatrix>('/permissions/matrix', { params: roleId ? { roleId } : {} })),
};
