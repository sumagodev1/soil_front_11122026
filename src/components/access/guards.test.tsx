import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithApp } from '@/test/render';
import { PermissionGuard } from './PermissionGuard';
import { GuestRoute, ProtectedRoute } from './ProtectedRoute';

describe('<PermissionGuard>', () => {
  it('shows children only with the permission', () => {
    renderWithApp(
      <>
        <PermissionGuard permission="users:create">
          <button>Add user</button>
        </PermissionGuard>
        <PermissionGuard permission="users:delete" fallback={<span>read only</span>}>
          <button>Delete</button>
        </PermissionGuard>
      </>,
      { permissions: { 'users:create': 'ALL' } },
    );
    expect(screen.getByRole('button', { name: 'Add user' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(screen.getByText('read only')).toBeInTheDocument();
  });

  it('mode="any" needs one of several', () => {
    renderWithApp(
      <PermissionGuard permission={['users:edit', 'users:delete']} mode="any">
        <span>row actions</span>
      </PermissionGuard>,
      { permissions: { 'users:delete': 'OWN' } },
    );
    expect(screen.getByText('row actions')).toBeInTheDocument();
  });
});

describe('<ProtectedRoute>', () => {
  const page = (
    <ProtectedRoute permission="users:list">
      <h1>Users page</h1>
    </ProtectedRoute>
  );

  it('renders the page when allowed', () => {
    renderWithApp(page, { path: '/users', permissions: { 'users:list': 'ALL' } });
    expect(screen.getByRole('heading', { name: 'Users page' })).toBeInTheDocument();
  });

  it('shows the 403 page when the permission is missing', () => {
    renderWithApp(page, { path: '/users' });
    expect(screen.getByRole('heading', { name: 'Access denied' })).toBeInTheDocument();
    expect(screen.queryByText('Users page')).not.toBeInTheDocument();
  });

  it('sends a signed-out user to /login', () => {
    renderWithApp(page, { path: '/users', status: 'unauthenticated', extraRoutes: { '/login': <h1>Sign in</h1> } });
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('shows a spinner while the session is being restored', () => {
    renderWithApp(page, { path: '/users', status: 'loading' });
    expect(screen.getByText('Restoring your session…')).toBeInTheDocument();
  });
});

describe('<GuestRoute>', () => {
  it('sends a signed-in user to the dashboard', () => {
    renderWithApp(
      <GuestRoute>
        <h1>Sign in</h1>
      </GuestRoute>,
      { path: '/login', extraRoutes: { '/dashboard': <h1>Dashboard</h1> } },
    );
    expect(screen.getByRole('heading', { name: 'Dashboard' })).toBeInTheDocument();
  });
});
