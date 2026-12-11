import { api } from './client';
import type { AuthUser, TokenResponse } from './types';

const one = <T>(p: Promise<{ data: T }>) => p.then((r) => r.data);

export interface SessionInfo {
  id: string;
  ipAddress: string | null;
  userAgent: string | null;
  signedInAt: string;
  lastActiveAt: string;
  expiresAt: string;
  current: boolean;
}

export interface ProfileInput {
  firstName: string;
  lastName: string | null;
  phone: string | null;
  avatarUrl: string | null;
}

export const meApi = {
  updateProfile: (input: Partial<ProfileInput>) => one(api.put<AuthUser>('/me/profile', input)),
  sessions: () => one(api.get<SessionInfo[]>('/me/sessions')),
  revokeSession: (id: string) => api.delete<null>(`/me/sessions/${id}`),
  /** Keeps this session; every other session is signed out. Returns a fresh access token. */
  changePassword: (currentPassword: string, newPassword: string, confirmPassword: string) =>
    one(api.put<TokenResponse & { sessionsRevoked: number }>('/auth/change-password', { currentPassword, newPassword, confirmPassword })),
};
