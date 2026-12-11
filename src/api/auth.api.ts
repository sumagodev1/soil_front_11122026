import { api } from './client';
import type { AccessPayload, AuthUser, LoginResponse } from './types';

export const authApi = {
  login: (identifier: string, password: string) =>
    api.post<LoginResponse>('/auth/login', { identifier, password }).then((r) => r.data),
  logout: () => api.post<null>('/auth/logout'),
  logoutAll: () => api.post<{ sessionsRevoked: number }>('/auth/logout-all').then((r) => r.data),
  forgotPassword: (email: string) => api.post<null>('/auth/forgot-password', { email }),
  resetPassword: (token: string, newPassword: string, confirmPassword: string) =>
    api.post<null>('/auth/reset-password', { token, newPassword, confirmPassword }),
  me: () => api.get<AuthUser>('/me').then((r) => r.data),
  access: () => api.get<AccessPayload>('/me/access').then((r) => r.data),
};
