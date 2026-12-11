import { useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { actionsApi, menusApi, permissionsApi, type Action, type DeletedMenu, type Permission } from '@/api/catalog.api';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { toast } from '@/components/feedback/toast';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';

/** Soft-deleted rows of the Permissions page tabs, each with a Restore button. */

const restoreButton = (onClick: () => void, label: string) => (
  <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={onClick} aria-label={label}>
    <RotateCcw className="size-3.5" /> Restore
  </Button>
);
const when = (d?: string | null) => (d ? formatDateTime(d) : '—');

export function DeletedPermissions() {
  const list = useListQuery<Permission>({
    fetcher: (q, signal) => permissionsApi.list({ ...q, deleted: 'true' }, signal),
    defaultSort: { sortBy: 'key', sortOrder: 'asc' },
    syncUrl: false,
  });
  const { params, setParams, reload } = list;
  const [restoring, setRestoring] = useState<Permission | null>(null);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search deleted permissions"
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        rows={list.rows}
        rowKey={(p) => p.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No deleted permissions"
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
        columns={[
          { key: 'key', header: 'Key', sortKey: 'key', cell: (p) => <code className="font-mono text-sm text-slate-700">{p.key}</code> },
          { key: 'module', header: 'Module', cell: (p) => p.module.name },
          { key: 'action', header: 'Action', cell: (p) => p.action.name },
          { key: 'roles', header: 'Roles', className: 'text-center', headerClassName: 'text-center', cell: (p) => p.roleCount },
          { key: 'deletedAt', header: 'Deleted', cell: (p) => when(p.deletedAt) },
          {
            key: 'restore',
            header: <span className="sr-only">Restore</span>,
            className: 'text-right',
            cell: (p) => restoreButton(() => setRestoring(p), `Restore ${p.key}`),
          },
        ]}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        tone="primary"
        title="Restore permission"
        confirmLabel="Restore"
        message={
          restoring && (
            <>
              Restore <code className="font-mono">{restoring.key}</code>? It comes back <em>inactive</em> with its {restoring.roleCount}{' '}
              role grant(s) and menu links; nobody gains it until you activate it.
            </>
          )
        }
        onConfirm={async () => {
          await permissionsApi.restore(restoring!.id);
          toast.success(`Permission ${restoring!.key} restored (inactive)`);
          reload();
        }}
      />
    </>
  );
}

export function DeletedActions({ onRestored }: { onRestored: () => void }) {
  const list = useAsync(() => actionsApi.listDeleted(), []);
  const [restoring, setRestoring] = useState<Action | null>(null);

  return (
    <>
      <DataTable
        rows={list.data ?? []}
        rowKey={(a) => a.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        emptyTitle="No deleted actions"
        columns={[
          { key: 'name', header: 'Action', cell: (a) => <span className="font-medium text-slate-700">{a.name}</span> },
          { key: 'code', header: 'Code', cell: (a) => <code className="font-mono text-xs text-slate-600">{a.code}</code> },
          { key: 'deletedAt', header: 'Deleted', cell: (a) => when(a.deletedAt) },
          {
            key: 'restore',
            header: <span className="sr-only">Restore</span>,
            className: 'text-right',
            cell: (a) => restoreButton(() => setRestoring(a), `Restore ${a.name}`),
          },
        ]}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        tone="primary"
        title="Restore action"
        confirmLabel="Restore"
        message={
          restoring && (
            <>
              Restore the action <strong>{restoring.name}</strong> ({restoring.code})? It becomes a column of the permission matrix again.
              Permissions deleted with it can then be restored from All permissions → Deleted.
            </>
          )
        }
        onConfirm={async () => {
          await actionsApi.restore(restoring!.id);
          toast.success(`Action ${restoring!.name} restored`);
          list.reload();
          onRestored();
        }}
      />
    </>
  );
}

export function DeletedMenus({ onRestored }: { onRestored: () => void }) {
  const list = useAsync(() => menusApi.deleted(), []);
  const [search, setSearch] = useState('');
  const [restoring, setRestoring] = useState<DeletedMenu | null>(null);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const all = list.data ?? [];
    return q ? all.filter((m) => m.title.toLowerCase().includes(q) || (m.route ?? '').toLowerCase().includes(q)) : all;
  }, [list.data, search]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput className="w-full sm:w-64" value={search} onChange={setSearch} placeholder="Search deleted menu items" delay={0} />
        <ResetFiltersButton active={!!search} onClick={() => setSearch('')} />
      </div>
      <DataTable
        rows={rows}
        rowKey={(m) => m.id}
        loading={list.loading}
        error={list.error}
        onRetry={list.reload}
        emptyTitle={search ? `No deleted menu item matches “${search}”` : 'No deleted menu items'}
        columns={[
          {
            key: 'title',
            header: 'Menu item',
            cell: (m) => (
              <div className="flex items-center gap-2.5">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-slate-500">
                  <MenuIcon name={m.icon} />
                </span>
                <div>
                  <div className="font-medium text-slate-700">{m.title}</div>
                  {m.route && <code className="font-mono text-xs text-slate-500">{m.route}</code>}
                </div>
              </div>
            ),
          },
          {
            key: 'parent',
            header: 'Parent',
            cell: (m) =>
              m.parent ? (
                <span className={m.parent.deletedAt ? 'text-slate-400' : undefined}>
                  {m.parent.title}
                  {m.parent.deletedAt && ' (deleted)'}
                </span>
              ) : (
                <span className="text-slate-400">—</span>
              ),
          },
          { key: 'deletedAt', header: 'Deleted', cell: (m) => when(m.deletedAt) },
          {
            key: 'restore',
            header: <span className="sr-only">Restore</span>,
            className: 'text-right',
            cell: (m) =>
              m.parent?.deletedAt ? (
                <span className="text-xs text-slate-400">Restore “{m.parent.title}” first</span>
              ) : (
                restoreButton(() => setRestoring(m), `Restore ${m.title}`)
              ),
          },
        ]}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        tone="primary"
        title="Restore menu item"
        confirmLabel="Restore"
        message={
          restoring && (
            <>
              Restore <strong>{restoring.title}</strong> and the sub-items deleted with it? They come back <em>disabled</em>; switch them on
              in the Menus list when ready.
            </>
          )
        }
        onConfirm={async () => {
          const r = await menusApi.restore(restoring!.id);
          toast.success(`${r.restored} menu item(s) restored (disabled)`);
          list.reload();
          onRestored();
        }}
      />
    </>
  );
}
