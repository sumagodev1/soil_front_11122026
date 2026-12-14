import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Pencil, Plus } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { mastersApi, type MasterValue } from '@/api/masters.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';

/**
 * SCT master lists (Season, Soil Type, Land Area Unit, Complaint Type…). Values in use are deactivated,
 * never deleted. Uses the RBAC permissions masters:list / create / edit.
 */
export function MasterListsPage() {
  const { can } = useCan();
  const [params, setParams] = useSearchParams();
  const types = useAsync(() => mastersApi.types(), []);
  const type = params.get('list') || types.data?.[0]?.code || '';
  const current = types.data?.find((t) => t.code === type);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const values = useAsync(
    // Newest first in the table; the apps and dropdowns keep the "Order in lists".
    () => mastersApi.list(type, { sort: 'newest', ...(search ? { search } : {}), ...(status ? { status } : {}) }),
    [type, search, status],
    !!type,
  );
  const [editing, setEditing] = useState<MasterValue | 'new' | null>(null);

  function pick(code: string) {
    setSearch('');
    setStatus('');
    setParams({ list: code }, { replace: true });
  }
  const replace = (v: MasterValue) => values.setData((rs) => rs?.map((r) => (r.id === v.id ? v : r)) ?? null);
  const refresh = () => {
    values.reload();
    types.reload();
  };

  const columns = useMemo<Column<MasterValue>[]>(
    () => [
      { key: 'name', header: 'Name (English)', cell: (v) => <span className="font-medium text-slate-900">{v.name}</span> },
      { key: 'mr', header: 'Marathi', cell: (v) => v.translations.mr ?? <span className="text-slate-400">—</span> },
      { key: 'hi', header: 'Hindi', cell: (v) => v.translations.hi ?? <span className="text-slate-400">—</span> },
      { key: 'order', header: 'Order', className: 'text-center', headerClassName: 'text-center', cell: (v) => v.sortOrder },
      {
        key: 'status',
        header: 'Status',
        cell: (v) => (
          <StatusToggle
            active={v.isActive}
            entityLabel={v.name}
            readOnly={!can('masters:edit')}
            onToggle={async (next) => {
              replace(await mastersApi.setStatus(v.type, v.id, next));
              types.reload();
            }}
          />
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (v) => (
          <RowActions
            label={`Actions for ${v.name}`}
            actions={[{ label: 'Edit', icon: Pencil, hidden: !can('masters:edit'), onClick: () => setEditing(v) }]}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [can],
  );

  return (
    <>
      <PageHeader
        title="Master Lists"
        description="Values the apps offer in their forms. A value that is no longer used is deactivated, never deleted."
        actions={
          can('masters:create') &&
          current && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> Add {current.name.toLowerCase()}
            </Button>
          )
        }
      />
      {types.error && <Alert tone="error">{types.error}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[16rem_1fr]">
        <nav aria-label="Master lists" className="rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:self-start">
          <ul className="space-y-0.5">
            {(types.data ?? []).map((t) => (
              <li key={t.code}>
                <button
                  type="button"
                  onClick={() => pick(t.code)}
                  aria-current={t.code === type ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm',
                    t.code === type ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className="truncate">{t.name}</span>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2 text-xs text-slate-600 tabular-nums">{t.active}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
        <section aria-label={current?.name ?? 'Values'} className="min-w-0">
          {current && (
            <p className="mb-3 text-sm text-slate-600">
              <span className="font-semibold text-slate-900">{current.name}</span> · used by {current.usedBy}
              {current.inactive > 0 && <span className="text-slate-500"> · {current.inactive} inactive</span>}
            </p>
          )}
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <SearchInput className="w-full sm:w-64" value={search} onChange={setSearch} placeholder="Search name" />
            <Select
              className="w-40"
              placeholder="All statuses"
              options={[
                { value: 'active', label: 'Active' },
                { value: 'inactive', label: 'Inactive' },
              ]}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            />
            <ResetFiltersButton
              active={!!search || !!status}
              onClick={() => {
                setSearch('');
                setStatus('');
              }}
            />
          </div>
          <DataTable
            columns={columns}
            rows={values.data ?? []}
            rowKey={(v) => v.id}
            loading={values.loading && !values.data}
            error={values.error}
            onRetry={values.reload}
            emptyTitle={`No values in ${current?.name ?? 'this list'} yet`}
            emptyText={search || status ? 'Try a different search or filter.' : 'SCT supplies these values; add them here.'}
          />
        </section>
      </div>
      <MasterValueModal
        type={type}
        listName={current?.name ?? ''}
        value={editing}
        nextOrder={Math.max(0, ...(values.data ?? []).map((v) => v.sortOrder)) + 1}
        onClose={() => setEditing(null)}
        onSaved={refresh}
      />
    </>
  );
}

function MasterValueModal({
  type,
  listName,
  value,
  nextOrder,
  onClose,
  onSaved,
}: {
  type: string;
  listName: string;
  value: MasterValue | 'new' | null;
  nextOrder: number;
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = value && value !== 'new' ? value : null;
  const [name, setName] = useState('');
  const [mr, setMr] = useState('');
  const [hi, setHi] = useState('');
  const [order, setOrder] = useState('1');
  const [errors, setErrors] = useState<{ name?: string; order?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!value) return;
    setName(editing?.name ?? '');
    setMr(editing?.translations.mr ?? '');
    setHi(editing?.translations.hi ?? '');
    setOrder(String(editing?.sortOrder ?? nextOrder));
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (name.trim().length < 2 || name.trim().length > 50) fe.name = 'Name must be 2–50 characters';
    const n = Number(order);
    if (!Number.isInteger(n) || n < 0 || n > 10000) fe.order = 'A whole number from 0 to 10000';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const body = { name: name.trim(), translations: { mr: mr.trim(), hi: hi.trim() }, sortOrder: n };
      if (editing) await mastersApi.update(type, editing.id, body);
      else await mastersApi.create(type, body);
      toast.success(editing ? 'Value updated' : `${body.name} added`);
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!value}
      onClose={onClose}
      busy={saving}
      size="sm"
      title={editing ? `Edit ${editing.name}` : `Add to ${listName}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="master-value-form" loading={saving}>
            {editing ? 'Save' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="master-value-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="Name (English)"
          required
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={errors.name}
          maxLength={50}
        />
        <TextField label="Marathi name (optional)" lang="mr" value={mr} onChange={(e) => setMr(e.target.value)} maxLength={100} />
        <TextField
          label="Hindi name (optional)"
          lang="hi"
          value={hi}
          onChange={(e) => setHi(e.target.value)}
          maxLength={100}
          hint="The apps show English when a translation is missing."
        />
        <TextField
          label="Order in lists"
          type="number"
          min={0}
          value={order}
          onChange={(e) => setOrder(e.target.value)}
          error={errors.order}
        />
      </form>
    </Modal>
  );
}
