import { setSessionHooks } from '@/api/client';
import type { AppDispatch, RootState } from '@/app/store';
import { authChannel } from './authChannel';
import { bootstrapSession, forceSignOut, reloadAccess } from './authThunks';

const REVALIDATE_MIN_INTERVAL_MS = 15_000;

const NOTICES: Record<string, string> = {
  SESSION_REVOKED: 'Your session was ended. Please sign in again.',
  SESSION_EXPIRED: 'Your session has expired. Please sign in again.',
  TOKEN_REUSE_DETECTED: 'For your security this session was ended. Please sign in again.',
  ACCOUNT_LOCKED: 'Your account is locked. Please try again later.',
  ACCOUNT_INACTIVE: 'Your account has been deactivated. Please contact an administrator.',
};

/**
 * Connects the HTTP layer and other tabs to the Redux store. Called once at start-up.
 * Kept outside React so the axios interceptor can end the session from anywhere.
 */
export function connectSession(store: { dispatch: AppDispatch; getState: () => RootState }) {
  setSessionHooks({
    onRefreshed(reason) {
      // Roles or permissions changed on the server: rebuild guards and the sidebar.
      if (reason === 'TOKEN_STALE' && store.getState().auth.status === 'authenticated') {
        void store.dispatch(reloadAccess());
      }
    },
    onSessionEnded(code) {
      if (store.getState().auth.status !== 'authenticated') return;
      forceSignOut(store.dispatch, NOTICES[code] ?? 'Your session has ended. Please sign in again.');
    },
  });

  // Revalidate access when the user returns to the tab, so permission changes made by an
  // administrator appear without a reload (the API answers the old token with TOKEN_STALE).
  let lastCheck = Date.now();
  const revalidate = () => {
    if (document.visibilityState !== 'visible' || store.getState().auth.status !== 'authenticated') return;
    if (Date.now() - lastCheck < REVALIDATE_MIN_INTERVAL_MS) return;
    lastCheck = Date.now();
    void store.dispatch(reloadAccess()).catch(() => {});
  };
  window.addEventListener('focus', revalidate);
  document.addEventListener('visibilitychange', revalidate);

  const unsubscribe = authChannel.subscribe((event) => {
    const status = store.getState().auth.status;
    if (event.type === 'logout' && status === 'authenticated') {
      forceSignOut(store.dispatch, event.notice ?? 'You signed out in another tab.');
    }
    // Another tab signed in: pick the session up from the shared refresh cookie.
    if (event.type === 'login' && status === 'unauthenticated') {
      void store.dispatch(bootstrapSession());
    }
  });

  return () => {
    unsubscribe();
    window.removeEventListener('focus', revalidate);
    document.removeEventListener('visibilitychange', revalidate);
  };
}
