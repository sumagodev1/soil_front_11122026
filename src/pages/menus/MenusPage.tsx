import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, ChevronDown, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { menusApi, modulesApi, permissionsApi, type AdminMenu, type AdminMenuNode } from '@/api/catalog.api';
import { errorMessage } from '@/api/errors';
import { rolesApi } from '@/api/roles.api';
import { useAppDispatch } from '@/app/hooks';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { RowActions } from '@/components/common/RowActions';
import { StatusToggle } from '@/components/common/StatusToggle';
import { toast } from '@/components/feedback/toast';
import { MenuIcon } from '@/components/layout/MenuIcon';
import { reloadAccess } from '@/features/auth/authThunks';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { flattenTree } from '@/lib/tree';
import { MenuFormModal } from './MenuFormModal';
import { allowedMoves, descendantCount, planMove, type Move } from './menuMoves';

type Row = { node: AdminMenuNode; depth: number };

const MOVE_LABEL: Record<Move, string> = {
  up: 'Move up',
  down: 'Move down',
  indent: 'Indent (into item above)',
  outdent: 'Outdent (out of parent)',
};

/**
 * Menu builder: the full menu tree (inactive items included), with up/down/indent/outdent moves
 * saved through PUT /menus/reorder. After every change the signed-in user's own sidebar is reloaded.
 */
/**
 * The menu tree the sidebar is built from. Shown as the "Menus" tab of the Permissions page;
 * the old /menus address redirects there.
 */
export function MenusPanel() {
  const { can } = useCan();
  const dispatch = useAppDispatch();
  const tree = useAsync(() => menusApi.tree(), []);
  const modules = useAsync(() => modulesApi.tree(), [], can('modules:list'));
  const permissions = useAsync(() => permissionsApi.all(), [], can('permissions:list'));
  const roles = useAsync(() => rolesApi.all(), [], can('roles:list'));
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [form, setForm] = useState<{ menu: AdminMenu } | { parentId: string | null } | null>(null);
  const [deleting, setDeleting] = useState<AdminMenuNode | null>(null);
  const [cascade, setCascade] = useState(false);
  const [moving, setMoving] = useState<string | null>(null);

  const nodes = useMemo(() => tree.data ?? [], [tree.data]);
  const canEdit = can('menus:edit');

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const walk = (list: AdminMenuNode[], depth: number) =>
      list.forEach((n) => {
        out.push({ node: n, depth });
        if (!collapsed.has(n.id)) walk(n.children, depth + 1);
      });
    walk(nodes, 0);
    return out;
  }, [nodes, collapsed]);

  /** Refresh the table and this user's sidebar. */
  function changed() {
    tree.reload();
    void dispatch(reloadAccess());
  }

  async function move(node: AdminMenuNode, m: Move) {
    const items = planMove(nodes, node.id, m);
    if (!items) return;
    setMoving(node.id);
    try {
      tree.setData(await menusApi.reorder(items));
      void dispatch(reloadAccess());
      // An indented item becomes a child: make sure its new parent is expanded.
      if (m === 'indent') setCollapsed(new Set());
    } catch (err) {
      toast.error(errorMessage(err));
      tree.reload();
    } finally {
      setMoving(null);
    }
  }

  const toggleBranch = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const columns: Column<Row>[] = [
    {
      key: 'title',
      header: 'Menu item',
      cell: ({ node, depth }) => (
        <div className="flex items-center gap-1.5" style={{ paddingLeft: depth * 22 }}>
          {node.children.length ? (
            <button
              type="button"
              onClick={() => toggleBranch(node.id)}
              className="rounded p-0.5 text-slate-500 hover:bg-slate-100"
              aria-label={collapsed.has(node.id) ? `Expand ${node.title}` : `Collapse ${node.title}`}
              aria-expanded={!collapsed.has(node.id)}
            >
              {collapsed.has(node.id) ? <ChevronRight className="size-4" /> : <ChevronDown className="size-4" />}
            </button>
          ) : (
            <span className="inline-block w-5" />
          )}
          <span className="flex size-7 items-center justify-center rounded-md bg-slate-100 text-slate-600">
            <MenuIcon name={node.icon} />
          </span>
          <span className={node.isActive ? 'font-medium text-slate-900' : 'font-medium text-slate-400'}>{node.title}</span>
          {!node.route && <Badge>group</Badge>}
        </div>
      ),
    },
    {
      key: 'route',
      header: 'Route',
      cell: ({ node }) =>
        node.route ? <code className="font-mono text-xs text-slate-600">{node.route}</code> : <span className="text-slate-400">—</span>,
    },
    { key: 'module', header: 'Module', cell: ({ node }) => node.module?.name ?? <span className="text-slate-400">—</span> },
    {
      key: 'visibility',
      header: 'Needs permission',
      cell: ({ node }) =>
        node.permissions.length ? (
          <div className="flex max-w-xs flex-wrap gap-1">
            {node.permissions.map((p) => (
              <code
                key={p.id}
                title={p.isActive ? undefined : 'Inactive permission: grants nobody'}
                className={`rounded px-1.5 py-0.5 font-mono text-xs ${p.isActive ? 'bg-slate-100 text-slate-700' : 'bg-slate-50 text-slate-400 line-through'}`}
              >
                {p.key}
              </code>
            ))}
          </div>
        ) : (
          <Badge tone="amber" title="No permission required">
            everyone
          </Badge>
        ),
    },
    {
      key: 'roles',
      header: 'Shown for roles',
      cell: ({ node }) =>
        !node.route ? (
          <span className="text-xs text-slate-400" title="A group heading shows when one of its items shows">
            follows its items
          </span>
        ) : node.roles.length ? (
          <div className="flex max-w-xs flex-wrap gap-1">
            {node.roles.map((r) => {
              const cls = `rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${r.isActive ? 'bg-brand-50 text-brand-700 ring-brand-200' : 'bg-slate-50 text-slate-400 ring-slate-200 line-through'}`;
              return can('roles:view') ? (
                <Link
                  key={r.id}
                  to="/permissions?tab=sidebar"
                  className={`${cls} hover:bg-brand-100`}
                  title={`Open Sidebar by role (${r.name})`}
                >
                  {r.name}
                </Link>
              ) : (
                <span key={r.id} className={cls}>
                  {r.name}
                </span>
              );
            })}
          </div>
        ) : (
          <Badge tone="amber" title="No role shows this item: only Super Admins see it">
            Super Admin only
          </Badge>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: ({ node }) => (
        <StatusToggle
          active={node.isActive}
          entityLabel={`menu ${node.title}`}
          readOnly={!canEdit}
          notify={false}
          onToggle={async (next) => {
            await menusApi.setStatus(node.id, next);
            toast.success(`"${node.title}" ${next ? 'shown' : 'hidden'}`);
            changed();
          }}
        />
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: ({ node }) => {
        const allowed = allowedMoves(nodes, node.id);
        const moves = (['up', 'down', 'indent', 'outdent'] as Move[]).map((m) => ({
          label: MOVE_LABEL[m],
          icon: { up: ArrowUp, down: ArrowDown, indent: ArrowRight, outdent: ArrowLeft }[m],
          hidden: !canEdit,
          disabled: !allowed[m] || moving !== null,
          onClick: () => void move(node, m),
        }));
        return (
          <RowActions
            label={`Actions for ${node.title}`}
            actions={[
              { label: 'Edit', icon: Pencil, hidden: !canEdit, onClick: () => setForm({ menu: node }) },
              { label: 'Add sub-item', icon: Plus, hidden: !can('menus:create'), onClick: () => setForm({ parentId: node.id }) },
              ...moves,
              {
                label: 'Delete',
                icon: Trash2,
                danger: true,
                hidden: !can('menus:delete'),
                onClick: () => {
                  setCascade(false);
                  setDeleting(node);
                },
              },
            ]}
          />
        );
      },
    },
  ];

  const deletingChildren = deleting ? descendantCount(nodes, deleting.id) : 0;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          The sidebar is built from this tree. Each user sees only the items their permissions allow.
        </p>
        {can('menus:create') && (
          <Button onClick={() => setForm({ parentId: null })}>
            <Plus className="size-4" /> New menu item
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
        rowClassName={(r) => (r.node.id === moving ? 'opacity-50' : r.node.isActive ? undefined : 'bg-slate-50/70')}
        emptyTitle="No menu items yet"
        footer={
          !tree.loading &&
          nodes.length > 0 && (
            <p className="px-4 py-2.5 text-xs text-slate-500">
              {flattenTree(nodes).length} item(s). Inactive items and their children are hidden from everyone.
            </p>
          )
        }
      />

      <MenuFormModal
        target={form}
        onClose={() => setForm(null)}
        tree={nodes}
        modules={can('modules:list') ? (modules.data ?? []) : null}
        permissions={can('permissions:list') ? (permissions.data ?? []) : null}
        roles={can('roles:list') ? (roles.data ?? []) : null}
        onSaved={changed}
      />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete menu item"
        confirmLabel={deletingChildren && cascade ? `Delete ${deletingChildren + 1} items` : 'Delete'}
        message={
          deleting && (
            <div className="space-y-3">
              <p>
                Delete <strong>{deleting.title}</strong>? It disappears from every user's sidebar.
              </p>
              {deletingChildren > 0 && (
                <>
                  <p className="text-amber-700">It has {deletingChildren} sub-item(s). Move them first, or delete the whole branch.</p>
                  <Checkbox
                    checked={cascade}
                    onChange={(e) => setCascade(e.target.checked)}
                    label={`Also delete its ${deletingChildren} sub-item(s)`}
                  />
                </>
              )}
            </div>
          )
        }
        onConfirm={async () => {
          if (deletingChildren > 0 && !cascade) {
            throw new Error('Tick "Also delete its sub-items" to delete the whole branch, or move the sub-items first.');
          }
          const r = await menusApi.remove(deleting!.id, cascade);
          toast.success(`${r.data?.deleted ?? 1} menu item(s) deleted`);
          changed();
        }}
      />
    </>
  );
}
