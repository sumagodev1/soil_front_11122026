import { useCallback, useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, KeyRound, Pencil, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { rolesApi, type Role } from '@/api/roles.api';
import type { User } from '@/api/users.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { FullPageSpinner } from '@/components/common/Spinner';
import { StatusToggle } from '@/components/common/StatusToggle';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime, fullName, timeAgo } from '@/lib/format';
import { ForbiddenPage } from '@/pages/errors/ForbiddenPage';
import { NotFoundPage } from '@/pages/errors/NotFoundPage';
import { UserAvatar } from '@/pages/users/UserAvatar';
import { useRoleDialogs } from './useRoleDialogs';
import { useRoleRules } from './useRoleRules';

export function RoleDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { can } = useCan();
  const rules = useRoleRules();

  const canSeeMembers = can('users:list');
  // Permissions and sidebar are edited on the Permissions page now; old links land there.
  const requested = searchParams.get('tab');
  const canOpenAccess = can('permissions:list') && can('roles:list') && can('roles:view');

  const [role, setRole] = useState<Role | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound' | 'forbidden' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);

  const loadRole = useCallback(async () => {
    try {
      setRole(await rolesApi.get(id));
      setStatus('ready');
    } catch (err) {
      const e = toApiError(err);
      setError(e.message);
      setStatus(e.status === 404 || e.status === 422 ? 'notfound' : e.status === 403 ? 'forbidden' : 'error');
    }
  }, [id]);

  useEffect(() => {
    setStatus('loading');
    void loadRole();
  }, [loadRole]);

  const dialogs = useRoleDialogs({
    onSaved: useCallback((r: Role) => setRole(r), []),
    onGone: useCallback(() => navigate('/roles', { replace: true }), [navigate]),
  });

  if (canOpenAccess && (requested === 'permissions' || requested === 'sidebar')) {
    return <Navigate to={requested === 'sidebar' ? '/permissions?tab=sidebar' : `/permissions?roleId=${id}`} replace />;
  }
  if (status === 'loading') return <FullPageSpinner label="Loading role…" />;
  if (status === 'notfound') return <NotFoundPage />;
  if (status === 'forbidden') return <ForbiddenPage />;
  if (status === 'error' || !role) return <Alert tone="error">{error ?? 'Could not load the role.'}</Alert>;

  const edit = rules(role, 'edit');
  const del = rules(role, 'delete');
  const st = rules(role, 'status');

  return (
    <>
      <Link to="/roles" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Roles
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{role.name}</h1>
            {role.isSystem && <Badge>system</Badge>}
          </div>
          <p className="font-mono text-xs text-slate-500">{role.code}</p>
          {role.description && <p className="mt-2 max-w-2xl text-sm text-slate-600">{role.description}</p>}
          <div className="mt-3 flex flex-wrap items-center gap-4 text-sm text-slate-600">
            <StatusToggle
              active={role.isActive}
              entityLabel={`Role ${role.name}`}
              readOnly={!can('roles:edit')}
              disabled={!st.allowed}
              disabledReason={st.reason}
              onToggle={async (next) => setRole(await rolesApi.setStatus(role.id, next))}
            />
            <span>{role.userCount} user(s)</span>
            <span>Updated {formatDateTime(role.updatedAt)}</span>
          </div>
        </div>
        <div className="flex gap-2">
          {canOpenAccess && (
            <Link
              to={`/permissions?roleId=${role.id}`}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-3.5 py-2 text-sm font-medium text-white shadow-sm hover:bg-brand-700"
            >
              <KeyRound className="size-4" /> Permissions &amp; sidebar
            </Link>
          )}
          {can('roles:edit') && (
            <Button variant="secondary" disabled={!edit.allowed} title={edit.reason} onClick={() => dialogs.open({ kind: 'edit', role })}>
              <Pencil className="size-4" /> Edit details
            </Button>
          )}
          {can('roles:delete') && (
            <Button variant="danger" disabled={!del.allowed} title={del.reason} onClick={() => dialogs.open({ kind: 'delete', role })}>
              <Trash2 className="size-4" /> Delete
            </Button>
          )}
        </div>
      </div>

      {canSeeMembers ? (
        <>
          <h2 className="mb-3 text-base font-semibold text-slate-900">Members ({role.userCount})</h2>
          <RoleMembers roleId={role.id} />
        </>
      ) : (
        <Alert tone="info">You need users:list to see who has this role.</Alert>
      )}

      {dialogs.element}
    </>
  );
}

// ---------------------------------------------------------------------------------------------

function RoleMembers({ roleId }: { roleId: string }) {
  const { can } = useCan();
  const fetcher = useCallback((q: Record<string, string | number>, signal: AbortSignal) => rolesApi.users(roleId, q, signal), [roleId]);
  const list = useListQuery<User>({ fetcher, defaultSort: { sortBy: 'firstName', sortOrder: 'asc' }, syncUrl: false });
  const { params, setParams } = list;

  return (
    <section>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <SearchInput
            className="w-full sm:w-72"
            value={params.search}
            onChange={(search) => setParams({ search })}
            placeholder="Search members"
          />
          <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} className="self-auto" />
        </div>
        {can('users:edit') && <p className="text-xs text-slate-500">To add or remove members, use “Manage roles” on the Users page.</p>}
      </div>
      <DataTable
        rows={list.rows}
        rowKey={(u) => u.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No users have this role"
        columns={[
          {
            key: 'user',
            header: 'User',
            sortKey: 'firstName',
            cell: (u) => (
              <div className="flex items-center gap-3">
                <UserAvatar user={u} />
                <div>
                  {can('users:view') ? (
                    <Link to={`/users/${u.id}`} className="font-medium hover:text-brand-700">
                      {fullName(u)}
                    </Link>
                  ) : (
                    <span className="font-medium">{fullName(u)}</span>
                  )}
                  <p className="text-xs text-slate-500">{u.email}</p>
                </div>
              </div>
            ),
          },
          { key: 'status', header: 'Status', cell: (u) => (u.isActive ? <Badge tone="green">Active</Badge> : <Badge>Inactive</Badge>) },
          { key: 'last', header: 'Last sign-in', cell: (u) => <span className="text-slate-600">{timeAgo(u.lastLoginAt)}</span> },
        ]}
        footer={list.meta && <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} />}
      />
    </section>
  );
}
