import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { ArrowLeft, KeyRound, LockOpen, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { errorMessage, toApiError } from '@/api/errors';
import { usersApi, type User, type UserAccess } from '@/api/users.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { FullPageSpinner, Spinner } from '@/components/common/Spinner';
import { StatusToggle } from '@/components/common/StatusToggle';
import { PermissionSummary } from '@/components/access/PermissionSummary';
import { useCan } from '@/features/access/useCan';
import { useRoleOptions } from '@/hooks/useRoleOptions';
import { formatDateTime, fullName, timeAgo } from '@/lib/format';
import { NotFoundPage } from '@/pages/errors/NotFoundPage';
import { ForbiddenPage } from '@/pages/errors/ForbiddenPage';
import { ProfileLinksCell, profileKindsOf, useProfileLinks } from './ProfileLinks';
import { UserAvatar } from './UserAvatar';
import { useUserDialogs } from './useUserDialogs';
import { useUserRules, type UserAction } from './useUserRules';

export function UserDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { can } = useCan();
  const rules = useUserRules();
  const roleOptions = useRoleOptions();

  const [user, setUser] = useState<User | null>(null);
  const [access, setAccess] = useState<UserAccess | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound' | 'forbidden' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [accessError, setAccessError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [u, a] = await Promise.allSettled([usersApi.get(id), usersApi.access(id)]);
      if (u.status === 'rejected') {
        const e = toApiError(u.reason);
        setStatus(e.status === 404 || e.status === 422 ? 'notfound' : e.status === 403 ? 'forbidden' : 'error');
        setError(e.message);
        return;
      }
      setUser(u.value);
      if (a.status === 'fulfilled') {
        setAccess(a.value);
        setAccessError(null);
      } else setAccessError(errorMessage(a.reason));
      setStatus('ready');
    } catch (err) {
      setError(errorMessage(err));
      setStatus('error');
    }
  }, [id]);

  useEffect(() => {
    setStatus('loading');
    void load();
  }, [load]);

  const dialogs = useUserDialogs(
    useCallback(
      (saved: User | null) => {
        if (saved) setUser(saved);
        if (!saved)
          navigate('/users', { replace: true }); // deleted
        else void load(); // roles may have changed the effective permissions
      },
      [load, navigate],
    ),
  );

  const profileLinks = useProfileLinks(useMemo(() => (user ? [user] : []), [user]));

  if (status === 'loading') return <FullPageSpinner label="Loading user…" />;
  if (status === 'notfound') return <NotFoundPage />;
  if (status === 'forbidden') return <ForbiddenPage />;
  if (status === 'error' || !user) return <Alert tone="error">{error ?? 'Could not load the user.'}</Alert>;

  const r = (a: UserAction) => rules(user, a);
  const action = (
    a: UserAction,
    label: string,
    Icon: typeof Pencil,
    onClick: () => void,
    variant: 'secondary' | 'danger' = 'secondary',
  ) => {
    const rule = r(a);
    if (!rule.allowed && !can(a === 'delete' ? 'users:delete' : 'users:edit')) return null;
    return (
      <Button variant={variant} onClick={onClick} disabled={!rule.allowed} title={rule.reason}>
        <Icon className="size-4" /> {label}
      </Button>
    );
  };

  return (
    <>
      <Link to="/users" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Users
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-4">
          <UserAvatar user={user} size="lg" />
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{fullName(user)}</h1>
            <p className="text-sm text-slate-500">
              {user.email} · @{user.username}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {user.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>}
              {user.isLocked && <Badge tone="red">Locked until {formatDateTime(user.lockedUntil)}</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {action('edit', 'Edit', Pencil, () => dialogs.open({ kind: 'edit', user }))}
          {roleOptions.available && action('roles', 'Roles', ShieldCheck, () => dialogs.open({ kind: 'roles', user }))}
          {action('reset_password', 'Reset password', KeyRound, () => dialogs.open({ kind: 'reset', user }))}
          {user.isLocked && action('unlock', 'Unlock', LockOpen, () => dialogs.open({ kind: 'unlock', user }))}
          {action('delete', 'Delete', Trash2, () => dialogs.open({ kind: 'delete', user }), 'danger')}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="mb-3 text-base font-semibold">Account</h2>
          <dl className="space-y-3 text-sm">
            <Row label="Status">
              <StatusToggle
                active={user.isActive}
                entityLabel={fullName(user)}
                readOnly={!can('users:edit')}
                disabled={!r('status').allowed}
                disabledReason={r('status').reason}
                onToggle={async (next) => setUser(await usersApi.setStatus(user.id, next))}
              />
            </Row>
            <Row label="Phone">{user.phone ?? '—'}</Row>
            <Row label="Last sign-in">
              <span title={formatDateTime(user.lastLoginAt)}>{timeAgo(user.lastLoginAt)}</span>
            </Row>
            <Row label="Failed sign-ins">{user.failedLoginCount}</Row>
            <Row label="Created">{formatDateTime(user.createdAt)}</Row>
            <Row label="Created by">{user.createdBy ? fullName(user.createdBy) : 'System'}</Row>
            <Row label="Updated">{formatDateTime(user.updatedAt)}</Row>
          </dl>
        </section>

        <section className="rounded-xl bg-white p-5 ring-1 ring-slate-200 lg:col-span-2">
          <h2 className="mb-3 text-base font-semibold">Roles</h2>
          {user.roles.length === 0 ? (
            <p className="text-sm text-slate-500">No roles assigned. The user can sign in but has no permissions.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {user.roles.map((role) =>
                can('roles:view') ? (
                  <Link key={role.id} to={`/roles/${role.id}`}>
                    <Badge tone={role.isActive ? 'brand' : 'gray'}>
                      {role.name}
                      {!role.isActive && ' (inactive)'}
                    </Badge>
                  </Link>
                ) : (
                  <Badge key={role.id} tone={role.isActive ? 'brand' : 'gray'}>
                    {role.name}
                    {!role.isActive && ' (inactive)'}
                  </Badge>
                ),
              )}
            </div>
          )}
          {profileKindsOf(user).length > 0 && (
            <div className="mt-4">
              <h3 className="mb-1.5 text-sm font-medium text-slate-600">Linked profile</h3>
              <ProfileLinksCell user={user} links={profileLinks} />
            </div>
          )}

          <h2 className="mt-6 mb-1 text-base font-semibold">Effective permissions</h2>
          <p className="mb-2 text-xs text-slate-500">Combined from all active roles; the widest scope wins.</p>
          {accessError ? (
            <Alert tone="error">{accessError}</Alert>
          ) : access ? (
            <PermissionSummary
              permissions={access.permissions}
              isSuperAdmin={access.isSuperAdmin}
              emptyText="This user has no permissions."
            />
          ) : (
            <Spinner />
          )}
        </section>
      </div>

      {dialogs.element}
    </>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right font-medium text-slate-800">{children}</dd>
    </div>
  );
}
