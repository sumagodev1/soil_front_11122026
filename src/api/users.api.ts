import { api } from './client';
import type { PermissionScope } from './types';

export interface UserRole {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
}

export interface User {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  isActive: boolean;
  isLocked: boolean;
  lockedUntil: string | null;
  failedLoginCount: number;
  lastLoginAt: string | null;
  createdById: string | null;
  createdBy: { id: string; firstName: string; lastName: string | null; email: string } | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  roles: UserRole[];
}

export interface UserAccess {
  userId: string;
  isSuperAdmin: boolean;
  roles: UserRole[];
  permissions: { key: string; scope: PermissionScope }[];
  modules: Record<string, Record<string, PermissionScope>>;
}

export interface CreateUserInput {
  email: string;
  username: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  password: string;
  isActive: boolean;
  roleIds: string[];
}

export type UpdateUserInput = Partial<Pick<CreateUserInput, 'email' | 'username' | 'firstName' | 'lastName' | 'phone'>>;

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export const usersApi = {
  list: (query: Record<string, string | number>, signal?: AbortSignal) => api.get<User[]>('/users', { params: query, signal }),
  get: (id: string) => one(api.get<User>(`/users/${id}`)),
  access: (id: string) => one(api.get<UserAccess>(`/users/${id}/access`)),
  create: (input: CreateUserInput) => one(api.post<User>('/users', input)),
  update: (id: string, input: UpdateUserInput) => one(api.put<User>(`/users/${id}`, input)),
  setStatus: (id: string, isActive: boolean) => one(api.patch<User>(`/users/${id}/status`, { isActive })),
  setRoles: (id: string, roleIds: string[]) => one(api.put<User>(`/users/${id}/roles`, { roleIds })),
  resetPassword: (id: string, newPassword: string, confirmPassword: string) =>
    api.post<unknown>(`/users/${id}/reset-password`, { newPassword, confirmPassword }),
  unlock: (id: string) => one(api.post<User>(`/users/${id}/unlock`)),
  remove: (id: string) => api.delete<null>(`/users/${id}`),
  restore: (id: string) => one(api.post<User>(`/users/${id}/restore`)),
};
