import { useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router';
import { ArchiveRestore, KeyRound, Pencil, Plus, Trash2 } from 'lucide-react';
import { rolesApi, type Role } from '@/api/roles.api';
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
import { formatDate, formatDateTime } from '@/lib/format';
import { useRoleDialogs } from './useRoleDialogs';
import { useRoleRules, type RoleAction } from './useRoleRules';

const FILTERS = ['status', 'deleted'] as const;

export function RolesPage() {
  const { can } = useCan();
  const rules = useRoleRules();
  const navigate = useNavigate();

  const list = useListQuery<Role>({
    fetcher: rolesApi.list,
    defaultSort: { sortBy: 'name', sortOrder: 'asc' },
    filterKeys: FILTERS,
  });
  const { params, setParams, updateRow, reload } = list;
  const deletedView = params.filters.deleted === 'true';

  const dialogs = useRoleDialogs({
    onSaved: useCallback(
      (role: Role, created: boolean) => {
        if (created) navigate(`/roles/${role.id}`);
        else updateRow((r) => r.id === role.id, role);
      },
      [navigate, updateRow],
    ),
    onGone: reload,
  });
  const openDialog = dialogs.open;

  const columns = useMemo<Column<Role>[]>(() => {
    const allowed = (r: Role, a: RoleAction) => rules(r, a);
    const item = (r: Role, a: RoleAction, key: string) => ({
      hidden: !can(key),
      disabled: !allowed(r, a).allowed,
      hint: allowed(r, a).reason,
    });

    const cols: Column<Role>[] = [
      {
        key: 'name',
        header: 'Role',
        sortKey: 'name',
        cell: (r) => (
          <div className="min-w-48">
            <div className="flex items-center gap-2">
              {can('roles:view') && !deletedView ? (
                <Link to={`/roles/${r.id}`} className="font-medium text-slate-900 hover:text-brand-700">
                  {r.name}
                </Link>
              ) : (
                <span className="font-medium">{r.name}</span>
              )}
              {r.isSystem && <Badge title="Created by the system; protected">system</Badge>}
            </div>
            <p className="font-mono text-xs text-slate-500">{r.code}</p>
          </div>
        ),
      },
      {
        key: 'description',
        header: 'Description',
        cell: (r) => <p className="line-clamp-2 max-w-sm text-slate-600">{r.description ?? <span className="text-slate-400">—</span>}</p>,
      },
      { key: 'users', header: 'Users', className: 'text-center', headerClassName: 'text-center', cell: (r) => r.userCount },
      {
        key: 'permissions',
        header: 'Permissions',
        className: 'text-center',
        headerClassName: 'text-center',
        cell: (r) => (r.code === 'SUPER_ADMIN' ? <Badge tone="brand">All</Badge> : r.permissionCount),
      },
    ];
    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (r) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(r.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (r) => (
          <StatusToggle
            active={r.isActive}
            entityLabel={`Role ${r.name}`}
            readOnly={!can('roles:edit')}
            disabled={!allowed(r, 'status').allowed}
            disabledReason={allowed(r, 'status').reason}
            onToggle={async (next) => updateRow((x) => x.id === r.id, await rolesApi.setStatus(r.id, next))}
          />
        ),
      });
    }
    cols.push({
      key: 'createdAt',
      header: 'Created',
      sortKey: 'createdAt',
      cell: (r) => <span className="whitespace-nowrap text-slate-600">{formatDate(r.createdAt)}</span>,
    });
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (r) =>
        deletedView ? (
          <RowActions
            label={`Actions for ${r.name}`}
            actions={[
              {
                label: 'Restore',
                icon: ArchiveRestore,
                ...item(r, 'restore', 'roles:delete'),
                onClick: () => openDialog({ kind: 'restore', role: r }),
              },
            ]}
          />
        ) : (
          <RowActions
            label={`Actions for ${r.name}`}
            actions={[
              {
                label: allowed(r, 'permissions').allowed ? 'Edit permissions' : 'View permissions',
                icon: KeyRound,
                hidden: !can('roles:view'),
                onClick: () => navigate(`/permissions?roleId=${r.id}`),
              },
              {
                label: 'Edit details',
                icon: Pencil,
                ...item(r, 'edit', 'roles:edit'),
                onClick: () => openDialog({ kind: 'edit', role: r }),
              },
              {
                label: 'Delete',
                icon: Trash2,
                danger: true,
                ...item(r, 'delete', 'roles:delete'),
                onClick: () => openDialog({ kind: 'delete', role: r }),
              },
            ]}
          />
        ),
    });
    return cols;
  }, [rules, can, deletedView, navigate, openDialog, updateRow]);

  return (
    <>
      <PageHeader
        title="Roles"
        description="A role is a named set of permissions. Users get the combined permissions of their active roles."
        actions={
          <PermissionGuard permission="roles:create">
            <Button onClick={() => openDialog({ kind: 'create' })}>
              <Plus className="size-4" /> New role
            </Button>
          </PermissionGuard>
        }
      />

      <Tabs
        value={deletedView ? 'deleted' : 'active'}
        onChange={(v) => setParams({ filters: { deleted: v === 'deleted' ? 'true' : '', status: '' } })}
        items={[
          { value: 'active', label: 'Roles' },
          { value: 'deleted', label: 'Deleted', hidden: !can('roles:delete') },
        ]}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name, code or description"
        />
        {!deletedView && (
          <Select
            className="w-40"
            placeholder="All statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'inactive', label: 'Inactive' },
            ]}
            value={params.filters.status}
            onChange={(e) => setParams({ filters: { status: e.target.value } })}
          />
        )}
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle={deletedView ? 'No deleted roles' : 'No roles found'}
        emptyText={params.search || params.filters.status ? 'Try a different search or filter.' : undefined}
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
