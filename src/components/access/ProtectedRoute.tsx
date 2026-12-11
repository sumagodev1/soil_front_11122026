import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { useAppSelector } from '@/app/hooks';
import { meets, useCan, type PermissionRequirement } from '@/features/access/useCan';
import { FullPageSpinner } from '@/components/common/Spinner';
import { ForbiddenPage } from '@/pages/errors/ForbiddenPage';

interface Props {
  permission?: PermissionRequirement;
  mode?: 'all' | 'any';
  children?: ReactNode;
}

/**
 * Route guard.
 *  - Not signed in   -> /login, remembering where the user wanted to go.
 *  - Missing permission -> 403 page (the URL stays, so the user sees what was refused).
 */
export function ProtectedRoute({ permission, mode = 'all', children }: Props) {
  const status = useAppSelector((s) => s.auth.status);
  const location = useLocation();
  const c = useCan();

  if (status === 'idle' || status === 'loading') return <FullPageSpinner label="Restoring your session…" />;
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  if (!meets(c, permission, mode)) return <ForbiddenPage />;
  return children ? <>{children}</> : <Outlet />;
}

/** For /login and friends: a signed-in user is sent to the dashboard (or where they came from). */
export function GuestRoute({ children }: { children?: ReactNode }) {
  const status = useAppSelector((s) => s.auth.status);
  const location = useLocation();
  if (status === 'idle' || status === 'loading') return <FullPageSpinner label="Loading…" />;
  if (status === 'authenticated') {
    const from = (location.state as { from?: string } | null)?.from;
    return <Navigate to={from && from !== '/login' ? from : '/dashboard'} replace />;
  }
  return children ? <>{children}</> : <Outlet />;
}
