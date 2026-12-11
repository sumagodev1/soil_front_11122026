import { api } from './client';

/** Permissions, actions, modules and menus: the "catalog" the access-control model is built from. */

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);
type Query = Record<string, string | number>;

// ---------------------------------------------------------------- permissions
export interface Permission {
  id: string;
  key: string;
  description: string | null;
  isActive: boolean;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  module: { id: string; code: string; name: string; isActive: boolean };
  action: { id: string; code: string; name: string };
  roleCount: number;
}

export const permissionsApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<Permission[]>('/permissions', { params: query, signal }),
  /** Every live permission (pickers). The API caps a page at 100, so pages are fetched until done. */
  async all(): Promise<Permission[]> {
    const out: Permission[] = [];
    for (let page = 1; ; page++) {
      const r = await api.get<Permission[]>('/permissions', { params: { page, limit: 100, sortBy: 'key', sortOrder: 'asc' } });
      out.push(...r.data);
      if (!r.meta || page >= r.meta.totalPages) return out;
    }
  },
  create: (input: { moduleId: string; actionId: string; description: string | null }) => one(api.post<Permission>('/permissions', input)),
  update: (id: string, description: string | null) => one(api.put<Permission>(`/permissions/${id}`, { description })),
  setStatus: (id: string, isActive: boolean) => one(api.patch<Permission>(`/permissions/${id}/status`, { isActive })),
  remove: (id: string) => api.delete<null>(`/permissions/${id}`),
  /** Comes back inactive, with its old role grants and menu links. */
  restore: (id: string) => one(api.post<Permission>(`/permissions/${id}/restore`)),
};

// ---------------------------------------------------------------- actions
export interface Action {
  id: string;
  code: string;
  name: string;
  sortOrder: number;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  permissionCount: number;
}

export const actionsApi = {
  list: () => one(api.get<Action[]>('/actions')),
  listDeleted: () => one(api.get<Action[]>('/actions', { params: { deleted: 'true' } })),
  restore: (id: string) => one(api.post<Action>(`/actions/${id}/restore`)),
  create: (input: { code: string; name: string; sortOrder: number }) => one(api.post<Action>('/actions', input)),
  update: (id: string, input: { name?: string; sortOrder?: number }) => one(api.put<Action>(`/actions/${id}`, input)),
  remove: (id: string) => api.delete<null>(`/actions/${id}`),
};

// ---------------------------------------------------------------- modules
export interface AppModule {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  parent: { id: string; code: string; name: string } | null;
  permissions: { id: string; key: string; isActive: boolean; action: { id: string; code: string; name: string; sortOrder: number } }[];
  childCount: number;
}
export type ModuleNode = AppModule & { children: ModuleNode[] };

export interface ModuleInput {
  code: string;
  name: string;
  description: string | null;
  parentId: string | null;
  sortOrder: number;
  isActive: boolean;
  actions: string[];
}

export const modulesApi = {
  list: (query: Query, signal?: AbortSignal) => api.get<AppModule[]>('/modules', { params: query, signal }),
  tree: () => one(api.get<ModuleNode[]>('/modules/tree')),
  create: (input: ModuleInput) => one(api.post<AppModule>('/modules', input)),
  update: (id: string, input: Partial<Pick<ModuleInput, 'name' | 'description' | 'parentId' | 'sortOrder'>>) =>
    one(api.put<AppModule>(`/modules/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<AppModule>(`/modules/${id}/status`, { isActive })),
  remove: (id: string) => api.delete<null>(`/modules/${id}`),
  restore: (id: string) => one(api.post<AppModule>(`/modules/${id}/restore`)),
};

// ---------------------------------------------------------------- menus
export interface AdminMenu {
  id: string;
  parentId: string | null;
  title: string;
  icon: string | null;
  route: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
  module: { id: string; code: string; name: string } | null;
  permissions: { id: string; key: string; isActive: boolean }[];
  /** Roles that show this item in their sidebar (Super Admin sees everything and is never listed). */
  roles: { id: string; code: string; name: string; isActive: boolean }[];
}
export type AdminMenuNode = AdminMenu & { children: AdminMenuNode[] };
export type DeletedMenu = AdminMenu & { parent: { id: string; title: string; deletedAt: string | null } | null };

export interface MenuInput {
  title: string;
  icon: string | null;
  route: string | null;
  parentId: string | null;
  moduleId: string | null;
  sortOrder: number;
  isActive: boolean;
  permissionIds: string[];
  /** Roles that show the item. Left out on create: the roles holding one of its permissions. */
  roleIds?: string[];
}

export const menusApi = {
  tree: () => one(api.get<AdminMenuNode[]>('/menus/tree')),
  deleted: () => one(api.get<DeletedMenu[]>('/menus/deleted')),
  /** Restores the item and the sub-items deleted with it; they come back disabled. */
  restore: (id: string) => one(api.post<{ restored: number }>(`/menus/${id}/restore`)),
  create: (input: MenuInput) => one(api.post<AdminMenu>('/menus', input)),
  update: (id: string, input: Partial<Omit<MenuInput, 'isActive'>>) => one(api.put<AdminMenu>(`/menus/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<AdminMenu>(`/menus/${id}/status`, { isActive })),
  remove: (id: string, cascade: boolean) => api.delete<{ deleted: number }>(`/menus/${id}`, { params: cascade ? { cascade: 'true' } : {} }),
  reorder: (items: { id: string; parentId: string | null; sortOrder: number }[]) =>
    one(api.put<AdminMenuNode[]>('/menus/reorder', { items })),
};
