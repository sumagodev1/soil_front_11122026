import { createAsyncThunk } from '@reduxjs/toolkit';
import { authApi } from '@/api/auth.api';
import { refreshAccessToken } from '@/api/client';
import { toApiError } from '@/api/errors';
import { tokenStore } from '@/api/tokenStore';
import type { AppDispatch, RootState } from '@/app/store';
import { accessCleared, accessLoaded } from '@/features/access/accessSlice';
import { authChannel } from './authChannel';
import { sessionEnded, sessionLoading, sessionStarted, userUpdated } from './authSlice';

type ThunkCfg = { state: RootState; dispatch: AppDispatch; rejectValue: string };

/** Loads profile + access in parallel; both are needed before the app shell renders. */
async function loadSession(dispatch: AppDispatch) {
  const [user, access] = await Promise.all([authApi.me(), authApi.access()]);
  dispatch(accessLoaded(access));
  dispatch(sessionStarted(user));
}

let bootstrapPromise: Promise<void> | null = null;

/**
 * App start-up: the access token is only in memory, so after a reload the session is restored
 * from the HTTP-only refresh cookie. No cookie / expired cookie -> unauthenticated, silently.
 */
export const bootstrapSession = createAsyncThunk<void, void, ThunkCfg>('auth/bootstrap', async (_, { dispatch }) => {
  // React StrictMode runs effects twice in development: never refresh twice (rotation!).
  bootstrapPromise ??= (async () => {
    dispatch(sessionLoading());
    try {
      await refreshAccessToken('BOOTSTRAP');
      await loadSession(dispatch);
    } catch {
      tokenStore.set(null);
      dispatch(accessCleared());
      dispatch(sessionEnded(null));
    }
  })().finally(() => {
    bootstrapPromise = null;
  });
  return bootstrapPromise;
});

export const login = createAsyncThunk<void, { identifier: string; password: string }, ThunkCfg>(
  'auth/login',
  async ({ identifier, password }, { dispatch, rejectWithValue }) => {
    try {
      const res = await authApi.login(identifier, password);
      tokenStore.set(res.accessToken);
      await loadSession(dispatch);
      authChannel.post({ type: 'login' });
    } catch (err) {
      tokenStore.set(null);
      return rejectWithValue(loginErrorMessage(err));
    }
  },
);

function loginErrorMessage(err: unknown): string {
  const e = toApiError(err);
  switch (e.code) {
    case 'ACCOUNT_LOCKED':
      return e.message || 'Your account is temporarily locked because of too many failed attempts.';
    case 'ACCOUNT_INACTIVE':
      return 'Your account is inactive. Please contact an administrator.';
    case 'TOO_MANY_REQUESTS':
      return 'Too many attempts. Please wait a few minutes and try again.';
    default:
      return e.message;
  }
}

/** Ends the session locally no matter what the server answers (network down, already revoked...). */
function endLocally(dispatch: AppDispatch, notice: string | null) {
  tokenStore.set(null);
  dispatch(accessCleared());
  dispatch(sessionEnded(notice));
}

export const logout = createAsyncThunk<void, void, ThunkCfg>('auth/logout', async (_, { dispatch }) => {
  try {
    await authApi.logout();
  } catch {
    /* the local session ends anyway */
  }
  endLocally(dispatch, null);
  authChannel.post({ type: 'logout' });
});

export const logoutAll = createAsyncThunk<number, void, ThunkCfg>('auth/logoutAll', async (_, { dispatch }) => {
  let count = 0;
  try {
    count = (await authApi.logoutAll()).sessionsRevoked;
  } catch {
    /* the local session ends anyway */
  }
  endLocally(dispatch, 'You have been signed out of all devices.');
  authChannel.post({ type: 'logout', notice: 'You have been signed out of all devices.' });
  return count;
});

/** Called when the server says the session cannot continue (revoked, locked, reuse detected...). */
export function forceSignOut(dispatch: AppDispatch, notice: string) {
  endLocally(dispatch, notice);
}

/** Re-reads permissions and menus, e.g. after a TOKEN_STALE refresh (roles changed). */
let reloadPromise: Promise<void> | null = null;

/** Concurrent calls (focus event + TOKEN_STALE hook) share one request. */
export const reloadAccess = createAsyncThunk<void, void, ThunkCfg>('auth/reloadAccess', async (_, { dispatch }) => {
  reloadPromise ??= (async () => {
    const [user, access] = await Promise.all([authApi.me(), authApi.access()]);
    dispatch(accessLoaded(access));
    dispatch(userUpdated(user));
  })().finally(() => {
    reloadPromise = null;
  });
  return reloadPromise;
});
