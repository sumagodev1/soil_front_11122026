import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { AuthUser } from '@/api/types';

/**
 *  idle            - app just started, nothing known yet
 *  loading         - restoring the session from the refresh cookie
 *  authenticated   - user + access are loaded
 *  unauthenticated - no session (show login)
 */
export type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

export interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  /** Why the user was signed out (e.g. "session revoked"), shown on the login page. */
  notice: string | null;
}

const initialState: AuthState = { status: 'idle', user: null, notice: null };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    sessionLoading(state) {
      state.status = 'loading';
    },
    sessionStarted(state, action: PayloadAction<AuthUser>) {
      state.status = 'authenticated';
      state.user = action.payload;
      state.notice = null;
    },
    userUpdated(state, action: PayloadAction<AuthUser>) {
      state.user = action.payload;
    },
    sessionEnded(state, action: PayloadAction<string | null | undefined>) {
      state.status = 'unauthenticated';
      state.user = null;
      state.notice = action.payload ?? null;
    },
    noticeCleared(state) {
      state.notice = null;
    },
  },
});

export const { sessionLoading, sessionStarted, userUpdated, sessionEnded, noticeCleared } = authSlice.actions;
export default authSlice.reducer;
