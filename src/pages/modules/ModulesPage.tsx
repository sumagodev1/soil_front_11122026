import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FolderPlus, KeyRound, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { actionsApi, modulesApi, type AppModule, type ModuleNode } from '@/api/catalog.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { LiveDeletedToggle, useLiveOrDeleted } from '@/components/common/LiveDeletedToggle';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { RowActions } from '@/components/common/RowActions';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusToggle } from '@/components/common/StatusToggle';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { flattenTree } from '@/lib/tree';
import { PermissionFormModal } from '../permissions/PermissionFormModal';
import { ModuleFormModal } from './ModuleFormModal';

type Row = { node: ModuleNode; depth: number };

/**
 * Modules (live tree + deleted list). Shown as the "Modules" tab of the Permissions page; the
 * old /modules address redirects there. ?show=deleted picks the deleted list.
 */
export function ModulesPanel() {
  const { can } = useCan();
  const canSeeDeleted = can('modules:delete');
  const [view, setView] = useLiveOrDeleted(canSeeDeleted);

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          Areas of the application. Each module offers actions, and every module + action pair is a permission.
        </p>
        {canSeeDeleted && <LiveDeletedToggle value={view} onChange={setView} liveLabel="Modules" />}
      </div>
      {view === 'deleted' ? <DeletedModules /> : <ModuleTree />}
    </section>
  );
}

// ------------------------------------------------------------------ live modules (tree)

function ModuleTree() {
  const { can } = useCan();
  const tree = useAsync(() => modulesApi.tree(), []);
  const actions = useAsync(() => actionsApi.list(), [], can('permissions:list'));
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<{ module: AppModule } | { parentId: string | null } | null>(null);
  const [addPermissionTo, setAddPermissionTo] = useState<ModuleNode | null>(null);
  const [deleting, setDeleting] = useState<ModuleNode | null>(null);
  const [deactivating, setDeactivating] = useState<ModuleNode | null>(null);

  const nodes = useMemo(() => tree.data ?? [], [tree.data]);

  /** Rows to show: collapsed branches hidden; while searching, matches plus their ancestors (all expanded). */
  const rows = useMemo<Row[]>(() => {
    const q = search.trim().toLowerCase();
    if (q) {
      const keep = (n: ModuleNode): ModuleNode | null => {
        const children = n.children.map(keep).filter((c): c is ModuleNode => !!c);
        const hit = n.name.toLowerCase().includes(q) || n.code.includes(q);
        return hit || children.length ? { ...n, children } : null;
      };
      return flattenTree(nodes.map(keep).filter((n): n is ModuleNode => !!n));
    }
    const out: Row[] = [];
    const walk = (list: ModuleNode[], depth: number) =>
      list.forEach((n) => {
        out.push({ node: n, depth });
        if (!collapsed.has(n.id)) walk(n.children, depth + 1);
      });
    walk(nodes, 0);
    return out;
  }, [nodes, search, collapsed]);

  const toggleBranch = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function setStatus(m: ModuleNode, isActive: boolean) {
    await modulesApi.setStatus(m.id, isActive);
    toast.success(`Module ${m.name} ${isActive ? 'activated' : 'deactivated'}`);
    tree.reload();
  }

  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Module',
      cell: ({ node, depth }) => (
        <div className="flex items-center gap-1.5" style={{ paddingLeft: depth * 20 }}>
          {node.children.length && !search ? (
            <button
              type="button"
              onClick={() => toggleBranch(node.id)}
              className="rounded p-0.5 text-slate-500 hover:bg-slate-100"
              aria-label={collapsed.has(node.id) ? `Expand ${node.name}` : `Collapse ${node.name}`}
              aria-expanded={!collapsed.has(node.id)}
            >
              {collapsed.has(node.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
            </button>
          ) : (
            <span className="inline-block w-5" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium text-slate-900">{node.name}</span>
              {node.isSystem && <Badge>system</Badge>}
            </div>
            <code className="font-mono text-xs text-slate-500">{node.code}</code>
          </div>
        </div>
      ),
    },
    {
      key: 'permissions',
      header: 'Permissions',
      cell: ({ node }) =>
        node.permissions.length ? (
          <div className="flex max-w-md flex-wrap gap-1">
            {[...node.permissions]
              .sort((a, b) => a.action.sortOrder - b.action.sortOrder)
              .map((p) => (
                <span
                  key={p.id}
                  title={p.isActive ? p.key : `${p.key} (inactive)`}
                  className={
                    p.isActive
                      ? 'rounded bg-brand-50 px-1.5 py-0.5 text-xs text-brand-700'
                      : 'rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-400 line-through'
                  }
                >
                  {p.action.code}
                </span>
              ))}
          </div>
        ) : (
          <span className="text-xs text-slate-400">None</span>
        ),
    },
    { key: 'order', header: 'Order', className: 'text-center', headerClassName: 'text-center', cell: ({ node }) => node.sortOrder },
    {
      key: 'status',
      header: 'Status',
      cell: ({ node }) => (
        <StatusToggle
          active={node.isActive}
          entityLabel={`module ${node.name}`}
          readOnly={!can('modules:edit')}
          disabled={node.isSystem && node.isActive}
          disabledReason="System modules cannot be deactivated"
          onToggle={async (next) => {
            // Deactivating switches off every permission of the module for everyone: confirm first.
            if (!next) setDeactivating(node);
            else await setStatus(node, true);
          }}
        />
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: ({ node }) => (
        <RowActions
          label={`Actions for ${node.name}`}
          actions={[
            { label: 'Edit', icon: Pencil, hidden: !can('modules:edit'), onClick: () => setForm({ module: node }) },
            {
              label: 'Add permission',
              icon: KeyRound,
              hidden: !can('permissions:create') || !actions.data,
              onClick: () => setAddPermissionTo(node),
            },
            { label: 'Add sub-module', icon: FolderPlus, hidden: !can('modules:create'), onClick: () => setForm({ parentId: node.id }) },
            {
              label: 'Delete',
              icon: Trash2,
              danger: true,
              hidden: !can('modules:delete'),
              disabled: node.isSystem || node.children.length > 0,
              hint: node.isSystem ? 'System modules cannot be deleted' : 'Delete or move its sub-modules first',
              onClick: () => setDeleting(node),
            },
          ]}
        />
      ),
    },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput className="w-full sm:w-64" value={search} onChange={setSearch} placeholder="Search name or code" />
        <ResetFiltersButton active={!!search} onClick={() => setSearch('')} />
        {!search && nodes.some((n) => n.children.length) && (
          <div className="flex gap-1 text-sm">
            <Button variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setCollapsed(new Set())}>
              Expand all
            </Button>
            <Button
              variant="ghost"
              className="px-2.5 py-1 text-xs"
              onClick={() =>
                setCollapsed(
                  new Set(
                    flattenTree(nodes)
                      .filter(({ node }) => node.children.length)
                      .map(({ node }) => node.id),
                  ),
                )
              }
            >
              Collapse all
            </Button>
          </div>
        )}
        <div className="flex-1" />
        {can('modules:create') && (
          <Button onClick={() => setForm({ parentId: null })}>
            <Plus className="size-4" /> New module
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.node.id}
        loading={tree.loading}
        error={tree.error}
        onRetry={tree.reload}
        rowClassName={(r) => (r.node.isActive ? undefined : 'bg-slate-50/70')}
        emptyTitle={search ? 'No modules match' : 'No modules yet'}
        footer={
          !tree.loading &&
          nodes.length > 0 && (
            <p className="px-4 py-2.5 text-xs text-slate-500">
              {flattenTree(nodes).length} module(s). Crossed-out actions are inactive permissions.
            </p>
          )
        }
      />

      <ModuleFormModal target={form} onClose={() => setForm(null)} tree={nodes} actions={actions.data} onSaved={() => tree.reload()} />
      <PermissionFormModal
        open={!!addPermissionTo}
        onClose={() => setAddPermissionTo(null)}
        modules={nodes}
        actions={actions.data ?? []}
        defaultModuleId={addPermissionTo?.id}
        onSaved={() => tree.reload()}
      />
      <ConfirmDialog
        open={!!deactivating}
        onClose={() => setDeactivating(null)}
        title="Deactivate module"
        confirmLabel="Deactivate"
        message={
          deactivating && (
            <>
              Deactivate <strong>{deactivating.name}</strong>? Its {deactivating.permissions.length} permission(s) stop working for every
              user, including in menus, until the module is activated again. Role grants are kept.
            </>
          )
        }
        onConfirm={() => setStatus(deactivating!, false)}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete module"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete <strong>{deleting.name}</strong> and its {deleting.permissions.length} permission(s)? Roles lose those permissions at
              once. The module can be restored from the Deleted tab, together with these permissions and their role grants.
            </>
          )
        }
        onConfirm={async () => {
          await modulesApi.remove(deleting!.id);
          toast.success(`Module ${deleting!.name} deleted`);
          tree.reload();
        }}
      />
    </>
  );
}

// ------------------------------------------------------------------ deleted modules

function DeletedModules() {
  const list = useListQuery<AppModule>({
    fetcher: (q, signal) => modulesApi.list({ ...q, deleted: 'true' }, signal),
    defaultSort: { sortBy: 'name', sortOrder: 'asc' },
    syncUrl: false,
  });
  const { params, setParams, reload } = list;
  const [restoring, setRestoring] = useState<AppModule | null>(null);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search deleted modules"
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        rows={list.rows}
        rowKey={(m) => m.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle="No deleted modules"
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
        columns={[
          {
            key: 'name',
            header: 'Module',
            sortKey: 'name',
            cell: (m) => (
              <div>
                <div className="font-medium text-slate-700">{m.name}</div>
                <code className="font-mono text-xs text-slate-500">{m.code}</code>
              </div>
            ),
          },
          { key: 'parent', header: 'Parent', cell: (m) => m.parent?.name ?? <span className="text-slate-400">—</span> },
          { key: 'deletedAt', header: 'Deleted', cell: (m) => (m.deletedAt ? formatDateTime(m.deletedAt) : '—') },
          {
            key: 'restore',
            header: <span className="sr-only">Restore</span>,
            className: 'text-right',
            cell: (m) => (
              <Button variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setRestoring(m)}>
                <RotateCcw className="size-3.5" /> Restore
              </Button>
            ),
          },
        ]}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        tone="primary"
        title="Restore module"
        confirmLabel="Restore"
        message={
          restoring && (
            <>
              Restore <strong>{restoring.name}</strong> and the permissions deleted with it? The module comes back <em>inactive</em>, so its
              permissions grant nothing until you activate it.
            </>
          )
        }
        onConfirm={async () => {
          await modulesApi.restore(restoring!.id);
          toast.success(`Module ${restoring!.name} restored`);
          reload();
        }}
      />
    </>
  );
}
