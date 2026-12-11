import { useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArchiveRestore, Eye, KeyRound, LockOpen, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { usersApi, type User } from '@/api/users.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { RowActions } from '@/components/common/RowActions';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { Tabs } from '@/components/common/Tabs';
import { PermissionGuard } from '@/components/access/PermissionGuard';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { useRoleOptions } from '@/hooks/useRoleOptions';
import { formatDate, formatDateTime, fullName, timeAgo } from '@/lib/format';
import { UserAvatar } from './UserAvatar';
import { useUserDialogs } from './useUserDialogs';
import { useUserRules } from './useUserRules';

const FILTERS = ['status', 'roleId', 'deleted'] as const;
const STATUS_OPTIONS = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Inactive' },
  { value: 'locked', label: 'Locked' },
];

export function UsersPage() {
  const { can } = useCan();
  const rules = useUserRules();
  const roleOptions = useRoleOptions();

  const list = useListQuery<User>({
    fetcher: usersApi.list,
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const deletedView = params.filters.deleted === 'true';

  const dialogs = useUserDialogs(
    useCallback(
      (saved: User | null) => {
        if (saved) updateRow((r) => r.id === saved.id, saved);
        reload();
      },
      [updateRow, reload],
    ),
  );
  const openDialog = dialogs.open;
  const navigate = useNavigate();

  const columns = useMemo<Column<User>[]>(() => {
    const cols: Column<User>[] = [
      {
        key: 'user',
        header: 'User',
        sortKey: 'firstName',
        cell: (u) => (
          <div className="flex min-w-48 items-center gap-3">
            <UserAvatar user={u} />
            <div className="min-w-0">
              {rules(u, 'view').allowed && !deletedView ? (
                <Link to={`/users/${u.id}`} className="block truncate font-medium text-slate-900 hover:text-brand-700">
                  {fullName(u)}
                </Link>
              ) : (
                <span className="block truncate font-medium">{fullName(u)}</span>
              )}
              <span className="block truncate text-xs text-slate-500">{u.email}</span>
            </div>
          </div>
        ),
      },
      { key: 'username', header: 'Username', sortKey: 'username', cell: (u) => <span className="text-slate-600">{u.username}</span> },
      {
        key: 'roles',
        header: 'Roles',
        cell: (u) =>
          u.roles.length ? (
            <div className="flex max-w-64 flex-wrap gap-1">
              {u.roles.map((r) => (
                <Badge key={r.id} tone={r.isActive ? 'brand' : 'gray'} title={r.isActive ? undefined : 'Role is inactive'}>
                  {r.name}
                </Badge>
              ))}
            </div>
          ) : (
            <span className="text-xs text-slate-400">No role</span>
          ),
      },
    ];

    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (u) => <span className="text-slate-600">{formatDateTime(u.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (u) => {
          const rule = rules(u, 'status');
          return (
            <div className="flex flex-col items-start gap-1">
              <StatusToggle
                active={u.isActive}
                entityLabel={fullName(u)}
                readOnly={!can('users:edit')}
                disabled={!rule.allowed}
                disabledReason={rule.reason}
                onToggle={async (next) => updateRow((r) => r.id === u.id, await usersApi.setStatus(u.id, next))}
              />
              {u.isLocked && (
                <Badge tone="red" title={`Locked until ${formatDateTime(u.lockedUntil)}`}>
                  Locked
                </Badge>
              )}
            </div>
          );
        },
      });
      cols.push({
        key: 'lastLoginAt',
        header: 'Last sign-in',
        sortKey: 'lastLoginAt',
        cell: (u) => (
          <span className="whitespace-nowrap text-slate-600" title={formatDateTime(u.lastLoginAt)}>
            {timeAgo(u.lastLoginAt)}
          </span>
        ),
      });
    }

    cols.push({
      key: 'createdAt',
      header: 'Created',
      sortKey: 'createdAt',
      cell: (u) => <span className="whitespace-nowrap text-slate-600">{formatDate(u.createdAt)}</span>,
    });
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (u) => {
        const r = (a: Parameters<typeof rules>[1]) => rules(u, a);
        const act = (a: Parameters<typeof rules>[1]) => ({
          hidden: !r(a).allowed && !can(keyFor(a)),
          disabled: !r(a).allowed,
          hint: r(a).reason,
        });
        if (deletedView) {
          return (
            <RowActions
              label={`Actions for ${fullName(u)}`}
              actions={[
                { label: 'Restore', icon: ArchiveRestore, ...act('restore'), onClick: () => openDialog({ kind: 'restore', user: u }) },
              ]}
            />
          );
        }
        return (
          <RowActions
            label={`Actions for ${fullName(u)}`}
            actions={[
              { label: 'View details', icon: Eye, ...act('view'), onClick: () => navigate(`/users/${u.id}`) },
              { label: 'Edit profile', icon: Pencil, ...act('edit'), onClick: () => openDialog({ kind: 'edit', user: u }) },
              {
                label: 'Manage roles',
                icon: ShieldCheck,
                ...act('roles'),
                hidden: !can('users:edit') || !roleOptions.available,
                onClick: () => openDialog({ kind: 'roles', user: u }),
              },
              { label: 'Reset password', icon: KeyRound, ...act('reset_password'), onClick: () => openDialog({ kind: 'reset', user: u }) },
              {
                label: 'Unlock account',
                icon: LockOpen,
                ...act('unlock'),
                hidden: !u.isLocked || !can('users:edit'),
                onClick: () => openDialog({ kind: 'unlock', user: u }),
              },
              { label: 'Delete', icon: Trash2, danger: true, ...act('delete'), onClick: () => openDialog({ kind: 'delete', user: u }) },
            ]}
          />
        );
      },
    });
    return cols;
  }, [rules, deletedView, can, updateRow, openDialog, navigate, roleOptions.available]);

  return (
    <>
      <PageHeader
        title="Users"
        description="Accounts that can sign in, and the roles that decide what they can do."
        actions={
          <PermissionGuard permission="users:create">
            <Button onClick={() => openDialog({ kind: 'create' })}>
              <Plus className="size-4" /> Add user
            </Button>
          </PermissionGuard>
        }
      />

      <Tabs
        value={deletedView ? 'deleted' : 'active'}
        onChange={(v) => setParams({ filters: { deleted: v === 'deleted' ? 'true' : '', status: '' } })}
        items={[
          { value: 'active', label: 'Users' },
          { value: 'deleted', label: 'Deleted', hidden: !can('users:delete') },
        ]}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, email or username"
        />
        {!deletedView && (
          <Select
            className="w-40"
            placeholder="All statuses"
            options={STATUS_OPTIONS}
            value={params.filters.status}
            onChange={(e) => setParams({ filters: { status: e.target.value } })}
          />
        )}
        {roleOptions.available && (
          <Select
            className="w-48"
            placeholder="All roles"
            options={roleOptions.roles.map((r) => ({ value: r.id, label: r.name }))}
            value={params.filters.roleId}
            onChange={(e) => setParams({ filters: { roleId: e.target.value } })}
          />
        )}
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(u) => u.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle={deletedView ? 'No deleted users' : 'No users found'}
        emptyText={params.search || params.filters.status || params.filters.roleId ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      {dialogs.element}
    </>
  );
}

function keyFor(action: string) {
  if (action === 'view') return 'users:view';
  if (action === 'delete' || action === 'restore') return 'users:delete';
  return 'users:edit';
}
