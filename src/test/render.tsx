import type { ReactElement } from 'react';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router';
import { render } from '@testing-library/react';
import authReducer, { type AuthState } from '@/features/auth/authSlice';
import accessReducer, { accessLoaded } from '@/features/access/accessSlice';
import type { AccessPayload, AuthUser, PermissionScope } from '@/api/types';

export const testUser: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'jane@example.test',
  username: 'jane',
  firstName: 'Jane',
  lastName: 'Doe',
} as AuthUser; // only the fields these tests read

export interface StoreOptions {
  status?: AuthState['status'];
  isSuperAdmin?: boolean;
  permissions?: Record<string, PermissionScope>;
}

/** A real store (the app's own reducers) in a chosen auth/access state. */
export function makeStore({ status = 'authenticated', isSuperAdmin = false, permissions = {} }: StoreOptions = {}) {
  const store = configureStore({
    reducer: { auth: authReducer, access: accessReducer },
    preloadedState: { auth: { status, user: status === 'authenticated' ? testUser : null, notice: null } },
  });
  store.dispatch(
    accessLoaded({
      isSuperAdmin,
      roles: [],
      permissions: Object.entries(permissions).map(([key, scope]) => ({ key, scope })),
      modules: {},
      menus: [],
    } satisfies AccessPayload),
  );
  return store;
}

/** Renders `ui` at `path` inside the store and a router (extra routes let tests observe redirects). */
export function renderWithApp(
  ui: ReactElement,
  { path = '/', extraRoutes = {}, ...storeOptions }: StoreOptions & { path?: string; extraRoutes?: Record<string, ReactElement> } = {},
) {
  const store = makeStore(storeOptions);
  const result = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={path} element={ui} />
          {Object.entries(extraRoutes).map(([p, el]) => (
            <Route key={p} path={p} element={el} />
          ))}
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
  return { store, ...result };
}
