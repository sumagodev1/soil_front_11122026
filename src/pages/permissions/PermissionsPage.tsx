import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { actionsApi, modulesApi, permissionsApi, type Permission } from '@/api/catalog.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { RowActions } from '@/components/common/RowActions';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { Tabs } from '@/components/common/Tabs';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { treeOptions } from '@/lib/tree';
import { MenusPanel } from '@/pages/menus/MenusPage';
import { ModulesPanel } from '@/pages/modules/ModulesPage';
import { LiveDeletedToggle, useLiveOrDeleted } from '@/components/common/LiveDeletedToggle';
import { ActionsPanel } from './ActionsPanel';
import { DeletedActions, DeletedMenus } from './DeletedCatalog';
import { PermissionFormModal } from './PermissionFormModal';
import { RoleAccessPanel } from './RoleAccessPanel';
import { SidebarByRolePanel } from './SidebarByRolePanel';

type Tab = 'access' | 'sidebar' | 'modules' | 'menus' | 'permissions' | 'actions';

export function PermissionsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { can } = useCan();
  // "By role & menu" needs to list and open roles; without that the page starts at the list.
  const canAssign = can('roles:list') && can('roles:view');
  const requested = searchParams.get('tab');
  const tab: Tab =
    requested === 'actions'
      ? 'actions'
      : requested === 'modules' && can('modules:list')
        ? 'modules'
        : requested === 'menus' && can('menus:list')
          ? 'menus'
          : requested === 'sidebar' && canAssign
            ? 'sidebar'
            : requested === 'list' || !canAssign
              ? 'permissions'
              : 'access';
  const modules = useAsync(() => modulesApi.tree(), [], can('modules:list'));
  const actions = useAsync(() => actionsApi.list(), []);

  return (
    <>
      <PageHeader
        title="Permissions"
        description="Every permission is a module + action pair (users:create). Roles grant them; menus and API routes require them."
      />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setSearchParams(t === 'access' ? {} : { tab: t === 'permissions' ? 'list' : t })}
        items={[
          { value: 'access', label: 'By role & menu', hidden: !canAssign },
          { value: 'sidebar', label: 'Sidebar by role', hidden: !canAssign },
          { value: 'modules', label: 'Modules', hidden: !can('modules:list') },
          { value: 'menus', label: 'Menus', hidden: !can('menus:list') },
          { value: 'permissions', label: 'All permissions' },
          { value: 'actions', label: 'Actions' },
        ]}
      />
      {tab === 'access' ? (
        <RoleAccessPanel />
      ) : tab === 'sidebar' ? (
        <SidebarByRolePanel />
      ) : tab === 'modules' ? (
        <ModulesPanel />
      ) : tab === 'menus' ? (
        <WithDeleted canSeeDeleted={can('menus:delete')} liveLabel="Menus" deleted={<DeletedMenus onRestored={() => {}} />}>
          <MenusPanel />
        </WithDeleted>
      ) : tab === 'permissions' ? (
        <PermissionList modules={modules.data ?? []} actions={actions.data ?? []} modulesAvailable={can('modules:list')} />
      ) : (
        <WithDeleted canSeeDeleted={can('permissions:delete')} liveLabel="Actions" deleted={<DeletedActions onRestored={actions.reload} />}>
          <ActionsPanel actions={actions.data ?? []} loading={actions.loading} error={actions.error} onChanged={actions.reload} />
        </WithDeleted>
      )}
    </>
  );
}

/** A "Live | Deleted" switch above a tab, for users who may delete (and so restore) its rows. */
function WithDeleted({
  canSeeDeleted,
  liveLabel,
  deleted,
  children,
}: {
  canSeeDeleted: boolean;
  liveLabel: string;
  deleted: ReactNode;
  children: ReactNode;
}) {
  const [view, setView] = useLiveOrDeleted(canSeeDeleted);
  return (
    <>
      {canSeeDeleted && (
        <div className="mb-4 flex justify-end">
          <LiveDeletedToggle value={view} onChange={setView} liveLabel={liveLabel} />
        </div>
      )}
      {view === 'deleted' ? deleted : children}
    </>
  );
}

function PermissionList({
  modules,
  actions,
  modulesAvailable,
}: {
  modules: NonNullable<Awaited<ReturnType<typeof modulesApi.tree>>>;
  actions: NonNullable<Awaited<ReturnType<typeof actionsApi.list>>>;
  modulesAvailable: boolean;
}) {
  const { can } = useCan();
  const list = useListQuery<Permission>({
    fetcher: permissionsApi.list,
    defaultSort: { sortBy: 'key', sortOrder: 'asc' },
    defaultLimit: 25,
    filterKeys: ['moduleId', 'actionId', 'status'],
  });
  const { params, setParams, updateRow, reload } = list;
  const [form, setForm] = useState<{ permission: Permission | null } | null>(null);
  const [deleting, setDeleting] = useState<Permission | null>(null);

  const columns = useMemo<Column<Permission>[]>(
    () => [
      {
        key: 'key',
        header: 'Key',
        sortKey: 'key',
        cell: (p) => (
          <div className="flex items-center gap-2">
            <code className="font-mono text-sm font-medium text-slate-900">{p.key}</code>
            {p.isSystem && <Badge>system</Badge>}
          </div>
        ),
      },
      {
        key: 'module',
        header: 'Module',
        cell: (p) => (
          <span
            className={p.module.isActive ? 'text-slate-700' : 'text-slate-400'}
            title={p.module.isActive ? undefined : 'Module is inactive: this permission has no effect'}
          >
            {p.module.name}
            {!p.module.isActive && ' (inactive)'}
          </span>
        ),
      },
      {
        key: 'action',
        header: 'Action',
        cell: (p) => <span className="text-slate-700">{p.action.name}</span>,
      },
      {
        key: 'description',
        header: 'Description',
        cell: (p) => <span className="line-clamp-2 max-w-xs text-slate-600">{p.description ?? '—'}</span>,
      },
      {
        key: 'roles',
        header: 'Roles',
        className: 'text-center',
        headerClassName: 'text-center',
        cell: (p) => p.roleCount,
      },
      {
        key: 'status',
        header: 'Status',
        cell: (p) => (
          <StatusToggle
            active={p.isActive}
            entityLabel={`Permission ${p.key}`}
            readOnly={!can('permissions:edit')}
            disabled={p.isSystem && p.isActive}
            disabledReason="System permissions cannot be deactivated"
            onToggle={async (next) => updateRow((x) => x.id === p.id, await permissionsApi.setStatus(p.id, next))}
          />
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (p) => (
          <RowActions
            label={`Actions for ${p.key}`}
            actions={[
              {
                label: 'Edit description',
                icon: Pencil,
                hidden: !can('permissions:edit'),
                onClick: () => setForm({ permission: p }),
              },
              {
                label: 'Delete',
                icon: Trash2,
                danger: true,
                hidden: !can('permissions:delete'),
                disabled: p.isSystem,
                hint: 'System permissions cannot be deleted',
                onClick: () => setDeleting(p),
              },
            ]}
          />
        ),
      },
    ],
    [can, updateRow],
  );

  const onSaved = useCallback(() => reload(), [reload]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search key or description"
        />
        {modulesAvailable && (
          <Select
            className="w-48"
            placeholder="All modules"
            options={treeOptions(modules, (m) => m.name)}
            value={params.filters.moduleId}
            onChange={(e) => setParams({ filters: { moduleId: e.target.value } })}
          />
        )}
        <Select
          className="w-40"
          placeholder="All actions"
          options={actions.map((a) => ({ value: a.id, label: a.name }))}
          value={params.filters.actionId}
          onChange={(e) => setParams({ filters: { actionId: e.target.value } })}
        />
        <Select
          className="w-36"
          placeholder="All statuses"
          options={[
            { value: 'active', label: 'Active' },
            { value: 'inactive', label: 'Inactive' },
          ]}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
        <div className="flex-1" />
        {can('permissions:create') && (
          <Button
            onClick={() => setForm({ permission: null })}
            disabled={!modulesAvailable}
            title={modulesAvailable ? undefined : 'Requires modules:list'}
          >
            <Plus className="size-4" /> New permission
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(p) => p.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No permissions found"
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <PermissionFormModal
        open={!!form}
        permission={form?.permission}
        modules={modules}
        actions={actions}
        onClose={() => setForm(null)}
        onSaved={onSaved}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete permission"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete <code className="font-mono">{deleting.key}</code>? It stops working for {deleting.roleCount} role(s) and their menus at
              once; users with those roles lose it on their next request.
            </>
          )
        }
        onConfirm={async () => {
          await permissionsApi.remove(deleting!.id);
          toast.success(`Permission ${deleting!.key} deleted`);
          reload();
        }}
      />
    </>
  );
}
