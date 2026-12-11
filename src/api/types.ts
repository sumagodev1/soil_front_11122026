/** Shapes returned by the backend. Kept in one place so every screen uses the same contracts. */

export type PermissionScope = 'ALL' | 'OWN';

export interface ApiSuccess<T> {
  success: true;
  data: T;
  message?: string;
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiErrorBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: { path?: string; field?: string; message: string }[] | Record<string, unknown>;
    requestId?: string;
  };
}

export interface RoleRef {
  id: string;
  code: string;
  name: string;
}

export interface AuthUser {
  id: string;
  email: string;
  username: string;
  firstName: string;
  lastName: string | null;
  phone: string | null;
  avatarUrl: string | null;
  lastLoginAt: string | null;
  roles: RoleRef[];
}

export interface TokenResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface LoginResponse extends TokenResponse {
  user: AuthUser;
}

export interface MenuNode {
  id: string;
  title: string;
  icon: string | null;
  route: string | null;
  sortOrder: number;
  permissions: string[];
  children: MenuNode[];
}

export interface AccessPayload {
  isSuperAdmin: boolean;
  roles: RoleRef[];
  permissions: { key: string; scope: PermissionScope }[];
  modules: Record<string, Record<string, PermissionScope>>;
  menus: MenuNode[];
}
