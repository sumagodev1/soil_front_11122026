import axios, { type AxiosError, type AxiosRequestConfig, type InternalAxiosRequestConfig } from 'axios';
import { config } from '@/lib/config';
import { toApiError } from './errors';
import { tokenStore } from './tokenStore';
import type { ApiSuccess, TokenResponse } from './types';

/** Error codes on which the access token can be renewed with the refresh cookie and the request retried. */
const REFRESHABLE = new Set(['TOKEN_EXPIRED', 'TOKEN_STALE']);
/** Codes meaning the session is over: the user must log in again. */
const SESSION_ENDED = new Set([
  'SESSION_REVOKED',
  'SESSION_EXPIRED',
  'ACCOUNT_INACTIVE',
  'ACCOUNT_LOCKED',
  'TOKEN_REUSE_DETECTED',
  'INVALID_REFRESH_TOKEN',
  'MISSING_REFRESH_TOKEN',
  'USER_NOT_FOUND',
]);

/** Endpoints that must never trigger the refresh-and-retry logic themselves. */
const NO_RETRY_PATHS = ['/auth/login', '/auth/refresh', '/auth/logout', '/auth/forgot-password', '/auth/reset-password'];

export type RefreshReason = 'TOKEN_EXPIRED' | 'TOKEN_STALE' | 'BOOTSTRAP';

interface SessionHooks {
  /** Called after a successful refresh. TOKEN_STALE means roles/permissions changed: reload access. */
  onRefreshed?: (reason: RefreshReason) => void;
  /** Called when the session cannot be continued (refresh failed, revoked, locked...). */
  onSessionEnded?: (code: string, message: string) => void;
}

let hooks: SessionHooks = {};
export function setSessionHooks(h: SessionHooks) {
  hooks = h;
}

export const http = axios.create({
  baseURL: config.apiBaseUrl,
  withCredentials: true, // send the HTTP-only refresh cookie
  timeout: 30_000,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

http.interceptors.request.use((req) => {
  const token = tokenStore.get();
  if (token && !req.headers.Authorization) req.headers.Authorization = `Bearer ${token}`;
  return req;
});

// ---------------------------------------------------------------------------------------------
// Single-flight refresh.
// The refresh token rotates on every use and re-using an old one revokes the whole session
// (reuse detection). So at most ONE refresh may be in flight:
//   - within this tab: concurrent 401s share one promise;
//   - across tabs: the Web Locks API serialises refreshes. A tab that waited for the lock first
//     checks whether another tab already refreshed (the cookie is shared) by retrying with
//     the newest token it can obtain.
// ---------------------------------------------------------------------------------------------
let refreshPromise: Promise<string> | null = null;

async function doRefresh(): Promise<string> {
  const res = await axios.post<ApiSuccess<TokenResponse>>(`${config.apiBaseUrl}/auth/refresh`, null, {
    withCredentials: true,
    timeout: 15_000,
  });
  const token = res.data.data.accessToken;
  tokenStore.set(token);
  return token;
}

function withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks?.request) {
    return navigator.locks.request('rbac-token-refresh', { mode: 'exclusive' }, fn) as Promise<T>;
  }
  return fn();
}

/** Returns a fresh access token. Rejects with ApiError when the session is over. */
export function refreshAccessToken(reason: RefreshReason): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = withCrossTabLock(doRefresh)
      .then((token) => {
        hooks.onRefreshed?.(reason);
        return token;
      })
      .catch((err) => {
        tokenStore.set(null);
        throw toApiError(err);
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

type RetriableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

http.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const apiErr = toApiError(error);
    const original = error.config as RetriableConfig | undefined;
    const path = original?.url ?? '';
    const skip = NO_RETRY_PATHS.some((p) => path.startsWith(p));

    if (apiErr.status === 401 && original && !skip && !original._retried && REFRESHABLE.has(apiErr.code)) {
      original._retried = true;
      try {
        const token = await refreshAccessToken(apiErr.code as RefreshReason);
        original.headers.Authorization = `Bearer ${token}`;
        return http(original);
      } catch (refreshErr) {
        const e = toApiError(refreshErr);
        hooks.onSessionEnded?.(e.code, e.message);
        throw e;
      }
    }

    if (apiErr.status === 401 && !skip && SESSION_ENDED.has(apiErr.code)) {
      tokenStore.set(null);
      hooks.onSessionEnded?.(apiErr.code, apiErr.message);
    }
    // 423 ACCOUNT_LOCKED / 403 ACCOUNT_INACTIVE on a normal request also end the session.
    if (!skip && (apiErr.code === 'ACCOUNT_LOCKED' || apiErr.code === 'ACCOUNT_INACTIVE')) {
      tokenStore.set(null);
      hooks.onSessionEnded?.(apiErr.code, apiErr.message);
    }
    throw apiErr;
  },
);

/** Typed helpers that unwrap the { success, data } envelope. */
export const api = {
  async get<T>(url: string, cfg?: AxiosRequestConfig) {
    return (await http.get<ApiSuccess<T>>(url, cfg)).data;
  },
  async post<T>(url: string, body?: unknown, cfg?: AxiosRequestConfig) {
    return (await http.post<ApiSuccess<T>>(url, body, cfg)).data;
  },
  async put<T>(url: string, body?: unknown, cfg?: AxiosRequestConfig) {
    return (await http.put<ApiSuccess<T>>(url, body, cfg)).data;
  },
  async patch<T>(url: string, body?: unknown, cfg?: AxiosRequestConfig) {
    return (await http.patch<ApiSuccess<T>>(url, body, cfg)).data;
  },
  async delete<T>(url: string, cfg?: AxiosRequestConfig) {
    return (await http.delete<ApiSuccess<T>>(url, cfg)).data;
  },
};
