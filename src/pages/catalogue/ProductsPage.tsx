import { useMemo, useState } from 'react';
import { History, IndianRupee, Pencil, Plus, Upload } from 'lucide-react';
import { mastersApi } from '@/api/masters.api';
import { inr, productsApi, type Product } from '@/api/products.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { BulkPriceUploadModal } from './BulkPriceUploadModal';
import { PriceHistoryModal, ProductFormModal, ProductPricesModal } from './ProductModals';

const FILTERS = ['categoryId', 'status', 'pricing'] as const;
/** Newest product first; the Product column can still be sorted by name. */
const NEWEST = { sortBy: 'createdAt', sortOrder: 'desc' } as const;

/** Products, pack sizes and prices (Admin Panel §7.6). Uses the RBAC permissions products:*. */
export function ProductsPage() {
  const { can } = useCan();
  const list = useListQuery<Product>({
    fetcher: (q, signal) => productsApi.list(q, signal),
    defaultSort: NEWEST,
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, updateRow } = list;
  const categories = useAsync(() => mastersApi.list('product_category'), []);
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [pricing, setPricing] = useState<Product | null>(null);
  const [history, setHistory] = useState<Product | null>(null);
  const [toggling, setToggling] = useState<Product | null>(null);
  const [uploading, setUploading] = useState(false);
  const edit = can('products:edit');
  /** After a create, show page 1 newest-first so the new product is the top row; an edit keeps the current view. */
  const onSaved = () => {
    if (editing === 'new') setParams({ page: 1, ...NEWEST });
    reload();
  };

  const columns = useMemo<Column<Product>[]>(
    () => [
      {
        key: 'name',
        header: 'Product',
        sortKey: 'name',
        cell: (p) => (
          <div className="min-w-44">
            <p className="font-medium text-slate-900">{p.name}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{p.code}</span> · {p.category.name}
            </p>
          </div>
        ),
      },
      {
        key: 'packs',
        header: 'Pack sizes · Farmer price',
        cell: (p) => (
          <ul className="space-y-0.5 text-sm">
            {p.packs.map((k) => (
              <li key={k.id} className={k.isActive ? '' : 'text-slate-400 line-through'}>
                {k.label} · <span className="tabular-nums">{inr(k.current?.farmerPrice)}</span>
                {k.upcoming.length > 0 && <span className="ml-1 text-xs text-sky-700">(change on {k.upcoming[0]!.effectiveFrom})</span>}
              </li>
            ))}
          </ul>
        ),
      },
      {
        key: 'for',
        header: 'Available for',
        cell: (p) => (
          <span className="text-sm text-slate-700">
            {[p.forOrdering && 'Ordering', p.forFarmerSale && 'Farmer sale'].filter(Boolean).join(', ')}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (p) => (
          <div className="flex flex-col items-start gap-1">
            {/* Both directions ask first (the dialog below), so the switch itself shows no toast. */}
            <StatusToggle
              active={p.isActive}
              entityLabel={p.name}
              readOnly={!edit}
              notify={false}
              disabled={!p.isActive && !p.pricingComplete}
              disabledReason="Complete the prices of every active pack first."
              onToggle={() => {
                setToggling(p);
                return Promise.resolve();
              }}
            />
            {!p.pricingComplete && <Badge tone="amber">Pricing incomplete</Badge>}
          </div>
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (p) => (
          <RowActions
            label={`Actions for ${p.name}`}
            actions={[
              { label: 'Prices & pack sizes', icon: IndianRupee, onClick: () => setPricing(p) },
              { label: 'Edit details', icon: Pencil, hidden: !edit, onClick: () => setEditing(p) },
              { label: 'Price history', icon: History, onClick: () => setHistory(p) },
            ]}
          />
        ),
      },
    ],
    [edit],
  );

  return (
    <>
      <PageHeader
        title="Products & prices"
        description="Products with pack sizes. Each pack has a Base price, one price per Distributor tier (margin is a label only) and the Farmer Selling Price."
        actions={
          <div className="flex gap-2">
            {edit && (
              <Button variant="secondary" onClick={() => setUploading(true)}>
                <Upload className="size-4" /> Bulk price upload
              </Button>
            )}
            {can('products:create') && (
              <Button onClick={() => setEditing('new')}>
                <Plus className="size-4" /> New product
              </Button>
            )}
          </div>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search name or product ID"
        />
        <Select
          searchable
          className="w-48"
          placeholder="All categories"
          options={(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
          value={params.filters.categoryId}
          onChange={(e) => setParams({ filters: { categoryId: e.target.value } })}
        />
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
        <Select
          className="w-48"
          placeholder="Any pricing"
          options={[
            { value: 'incomplete', label: 'Pricing incomplete' },
            { value: 'complete', label: 'Pricing complete' },
          ]}
          value={params.filters.pricing}
          onChange={(e) => setParams({ filters: { pricing: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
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
        emptyTitle="No products found"
        emptyText={list.hasFilters() || params.search ? 'Try a different search or filter.' : 'Add the first product.'}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <ProductFormModal product={editing} categories={categories.data ?? []} onClose={() => setEditing(null)} onSaved={onSaved} />
      <ProductPricesModal
        product={pricing}
        canEdit={edit}
        onClose={() => setPricing(null)}
        onChanged={(p) => updateRow((x) => x.id === p.id, p)}
      />
      <PriceHistoryModal product={history} onClose={() => setHistory(null)} />
      <BulkPriceUploadModal open={uploading} onClose={() => setUploading(false)} onImported={reload} />
      <ConfirmDialog
        open={!!toggling}
        onClose={() => setToggling(null)}
        title={toggling?.isActive ? 'Deactivate product' : 'Activate product'}
        confirmLabel={toggling?.isActive ? 'Deactivate' : 'Activate'}
        tone={toggling?.isActive ? 'danger' : 'primary'}
        message={
          toggling &&
          (toggling.isActive ? (
            <>
              Deactivate <strong>{toggling.name}</strong>? It is no longer offered for ordering or farmer sale. History is kept.
            </>
          ) : (
            <>
              Activate <strong>{toggling.name}</strong>? It becomes available with its current prices.
            </>
          ))
        }
        onConfirm={async () => {
          const p = await productsApi.setStatus(toggling!.id, !toggling!.isActive);
          updateRow((x) => x.id === p.id, p);
          toast.success(`${p.name} ${p.isActive ? 'activated' : 'deactivated'}`);
        }}
      />
    </>
  );
}
