import { useMemo, useState } from 'react';
import { Building2, ChevronDown, ChevronRight, GitBranch } from 'lucide-react';
import { distributorsApi, type Distributor, type HierarchyChange, type HierarchyNode } from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { SearchInput } from '@/components/common/SearchInput';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDate, formatDateTime } from '@/lib/format';
import { DistributorStatusBadges } from './ProfileParts';
import { ChangeParentModal } from './DistributorWizards';

/** Distributor Hierarchy (Admin Panel §8.4): the tree under the SCT Main Company and the Change Parent history. */
export function DistributorHierarchyPage() {
  const [tab, setTab] = useState<'tree' | 'history'>('tree');
  return (
    <>
      <PageHeader
        title="Distributor hierarchy"
        description="Who sits under whom. Moving a Distributor never changes its areas, farmers, orders or payments."
      />
      <Tabs
        items={[
          { value: 'tree', label: 'Tree' },
          { value: 'history', label: 'Change history' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'tree' ? <Tree /> : <History />}
    </>
  );
}

function Tree() {
  const { can } = useCan();
  const tree = useAsync(() => distributorsApi.tree(), []);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [moving, setMoving] = useState<Distributor | null>(null);

  const { children, matches } = useMemo(() => {
    const nodes = tree.data?.nodes ?? [];
    const children = new Map<string | null, HierarchyNode[]>();
    for (const n of nodes) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
    const q = search.trim().toLowerCase();
    // With a search: the matches and every ancestor of a match stay visible.
    let matches: Set<string> | null = null;
    if (q) {
      const byId = new Map(nodes.map((n) => [n.id, n]));
      matches = new Set();
      for (const n of nodes) {
        if (![n.businessName, n.code, n.ownerName].some((x) => x.toLowerCase().includes(q))) continue;
        for (let cur: HierarchyNode | undefined = n; cur; cur = cur.parentId ? byId.get(cur.parentId) : undefined) matches.add(cur.id);
      }
    }
    return { children, matches };
  }, [tree.data, search]);

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function move(id: string) {
    setMoving(await distributorsApi.get(id));
  }

  function render(parentId: string | null, depth: number): React.ReactNode {
    const list = (children.get(parentId) ?? []).filter((n) => !matches || matches.has(n.id));
    if (!list.length) return null;
    return (
      <ul role={depth === 0 ? 'tree' : 'group'} className={depth ? 'ml-5 border-l border-slate-200 pl-3' : ''}>
        {list.map((n) => {
          const kids = children.get(n.id)?.length ?? 0;
          const expanded = !!matches || open.has(n.id);
          return (
            <li key={n.id} role="treeitem" aria-expanded={kids ? expanded : undefined} className="py-1">
              <div className="flex flex-wrap items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                <button
                  type="button"
                  className="flex size-6 items-center justify-center text-slate-500 disabled:opacity-0"
                  disabled={!kids}
                  aria-label={expanded ? `Collapse ${n.businessName}` : `Expand ${n.businessName}`}
                  onClick={() => toggle(n.id)}
                >
                  {expanded ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
                </button>
                <span className="font-medium text-slate-900">{n.businessName}</span>
                <span className="font-mono text-xs text-slate-500">{n.code}</span>
                <Badge tone="brand">{n.tier.name}</Badge>
                <DistributorStatusBadges account={n.accountStatus} verification={n.verificationStatus} />
                <span className="text-xs text-slate-500">
                  {n.subordinateCount} subordinate(s) · {n.farmerCount} farmer(s)
                </span>
                {can('distributors:edit') && n.parentId && (
                  <Button variant="secondary" className="ml-auto" onClick={() => move(n.id)}>
                    <GitBranch className="size-4" /> Change parent
                  </Button>
                )}
              </div>
              {expanded && render(n.id, depth + 1)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:w-72" value={search} onChange={setSearch} placeholder="Find a distributor" />
        <Button variant="secondary" onClick={() => setOpen(new Set((tree.data?.nodes ?? []).map((n) => n.id)))}>
          Expand all
        </Button>
        <Button variant="secondary" onClick={() => setOpen(new Set())}>
          Collapse all
        </Button>
      </div>
      {tree.error && <Alert tone="error">{String(tree.error)}</Alert>}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <p className="flex items-center gap-2 px-2 py-1.5 font-semibold text-slate-900">
          <Building2 className="size-4" /> {tree.data?.root ?? 'SCT Main Company'}
        </p>
        {tree.loading ? <p className="p-3 text-sm text-slate-500">Loading…</p> : render(null, 0)}
        {tree.data && !tree.data.nodes.length && <p className="p-3 text-sm text-slate-500">No distributors yet.</p>}
      </div>
      <ChangeParentModal distributor={moving} onClose={() => setMoving(null)} onDone={tree.reload} />
    </>
  );
}

function History() {
  const list = useListQuery<HierarchyChange>({
    fetcher: (q, signal) => distributorsApi.history(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: [],
  });
  const ref = (d: HierarchyChange['from']) => (d ? `${d.businessName} (${d.code})` : 'SCT Main Company');
  const columns: Column<HierarchyChange>[] = [
    { key: 'when', header: 'Recorded', cell: (h) => <span className="whitespace-nowrap">{formatDateTime(h.createdAt)}</span> },
    {
      key: 'who',
      header: 'Distributor',
      cell: (h) => (
        <div>
          <p className="font-medium text-slate-900">{h.distributor.businessName}</p>
          {h.isReplacement && <p className="text-xs text-slate-500">Subordinate re-parented</p>}
        </div>
      ),
    },
    { key: 'from', header: 'From', cell: (h) => ref(h.from) },
    { key: 'to', header: 'To', cell: (h) => ref(h.to) },
    { key: 'eff', header: 'Effective', cell: (h) => <span className="whitespace-nowrap">{formatDate(h.effectiveFrom)}</span> },
    { key: 'reason', header: 'Reason', cell: (h) => h.reason },
    { key: 'by', header: 'By', cell: (h) => h.changedBy ?? '—' },
  ];
  return (
    <DataTable
      columns={columns}
      rows={list.rows}
      rowKey={(h) => h.id}
      loading={list.loading}
      error={list.error}
      onRetry={list.reload}
      emptyTitle="No parent changes yet"
      footer={
        list.meta && (
          <Pagination
            meta={list.meta}
            onPageChange={(page) => list.setParams({ page })}
            onLimitChange={(limit) => list.setParams({ limit })}
          />
        )
      }
    />
  );
}
