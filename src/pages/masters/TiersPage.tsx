import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArchiveRestore, Building2, Pencil, Plus, Trash2 } from 'lucide-react';
import { toApiError } from '@/api/errors';
import {
  AREA_LEVEL_LABEL,
  SENIOR_VISIT_LABEL,
  tiersApi,
  type SeniorVisitRule,
  type Tier,
  type TierAreaLevel,
  type TierInput,
} from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { DataTable, type Column } from '@/components/common/DataTable';
import { LiveDeletedToggle, useLiveOrDeleted } from '@/components/common/LiveDeletedToggle';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';

/** The capability flags, in the order of the PRD review's tier capability matrix. */
const CAPABILITIES = [
  { key: 'canAddSubordinates', label: 'Add subordinates', hint: 'Can add Distributors of the tier below' },
  { key: 'canAddFarmers', label: 'Add farmers', hint: 'Can add farmers and is listed in the Farmer app' },
  { key: 'canSellToFarmers', label: 'Sell to farmers', hint: 'Farmer Sale module is on' },
  { key: 'canOrderFromMainCompany', label: 'Order from Main Company', hint: 'Can place orders with SCT directly' },
  { key: 'canOrderFromAnyAncestor', label: 'Order from any tier above', hint: 'Off = only from the direct parent tier' },
] as const;

type CapabilityKey = (typeof CAPABILITIES)[number]['key'];

/**
 * SCT Distributor Tiers: the tier tree (DSC → BSC → Sr. FSC → Jr. FSC, + new ones) and what each
 * tier can do. Uses the RBAC permissions tiers:*.
 */
export function TiersPage() {
  const { can } = useCan();
  const [view, setView] = useLiveOrDeleted(can('tiers:delete'));
  const deletedView = view === 'deleted';
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const tiers = useAsync(
    () => tiersApi.list({ ...(search ? { search } : {}), ...(status ? { status } : {}), ...(deletedView ? { deleted: 'true' } : {}) }),
    [search, status, deletedView],
  );
  const all = useAsync(() => tiersApi.list(), []); // live tiers for the parent picker
  const rows = tiers.data ?? [];

  const [editing, setEditing] = useState<Tier | 'new' | null>(null);
  const [deleting, setDeleting] = useState<Tier | null>(null);
  const [restoring, setRestoring] = useState<Tier | null>(null);
  const reload = () => {
    tiers.reload();
    all.reload();
  };
  const replace = (t: Tier) => tiers.setData((rs) => rs?.map((r) => (r.id === t.id ? { ...t, depth: r.depth } : r)) ?? null);

  const columns = useMemo<Column<Tier>[]>(() => {
    const cols: Column<Tier>[] = [
      {
        key: 'name',
        header: 'Tier',
        cell: (t) => (
          <div className="flex min-w-48 items-center gap-2" style={{ paddingLeft: deletedView ? 0 : `${t.depth * 1.25}rem` }}>
            {!deletedView && t.depth > 0 && (
              <span className="text-slate-300" aria-hidden>
                └
              </span>
            )}
            <div>
              <p className="font-medium text-slate-900">{t.name}</p>
              <p className="font-mono text-xs text-slate-500">{t.code}</p>
            </div>
          </div>
        ),
      },
      {
        key: 'parent',
        header: 'Orders from',
        cell: (t) => (
          <span className="text-slate-700">
            {t.parent?.name ?? (
              <span className="inline-flex items-center gap-1">
                <Building2 className="size-3.5 text-slate-400" aria-hidden /> Main Company
              </span>
            )}
            {t.parent && t.canOrderFromMainCompany && <span className="text-slate-500"> + Main Company</span>}
          </span>
        ),
      },
      { key: 'area', header: 'Area level', cell: (t) => AREA_LEVEL_LABEL[t.areaLevel] },
      {
        key: 'caps',
        header: 'Can',
        cell: (t) => {
          const on = CAPABILITIES.filter((c) => t[c.key] && c.key !== 'canOrderFromMainCompany' && c.key !== 'canOrderFromAnyAncestor');
          return (
            <div className="flex max-w-xs flex-wrap gap-1">
              {on.length ? (
                on.map((c) => (
                  <Badge key={c.key} tone="green">
                    {c.label}
                  </Badge>
                ))
              ) : (
                <span className="text-slate-400">—</span>
              )}
              {t.seniorVisit !== 'NONE' && <Badge tone="blue">Senior visit: {SENIOR_VISIT_LABEL[t.seniorVisit].toLowerCase()}</Badge>}
            </div>
          );
        },
      },
    ];
    if (deletedView) {
      cols.push({
        key: 'deletedAt',
        header: 'Deleted',
        cell: (t) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(t.deletedAt)}</span>,
      });
    } else {
      cols.push({
        key: 'status',
        header: 'Status',
        cell: (t) => (
          <StatusToggle
            active={t.isActive}
            entityLabel={`Tier ${t.name}`}
            readOnly={!can('tiers:edit')}
            onToggle={async (next) => replace(await tiersApi.setStatus(t.id, next))}
          />
        ),
      });
    }
    cols.push({
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'w-12 text-right',
      cell: (t) => (
        <RowActions
          label={`Actions for ${t.name}`}
          actions={
            deletedView
              ? [{ label: 'Restore', icon: ArchiveRestore, hidden: !can('tiers:delete'), onClick: () => setRestoring(t) }]
              : [
                  { label: 'Edit', icon: Pencil, hidden: !can('tiers:edit'), onClick: () => setEditing(t) },
                  {
                    label: 'Delete',
                    icon: Trash2,
                    danger: true,
                    hidden: !can('tiers:delete'),
                    disabled: t.childCount > 0,
                    hint: t.childCount > 0 ? `Has ${t.childCount} sub-tier(s)` : undefined,
                    onClick: () => setDeleting(t),
                  },
                ]
          }
        />
      ),
    });
    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [can, deletedView]);

  return (
    <>
      <PageHeader
        title="Distributor Tiers"
        description="The Distributor hierarchy and what each tier can do. A tier with no parent orders from the SCT Main Company."
        actions={
          !deletedView &&
          can('tiers:create') && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="size-4" /> New tier
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:w-72" value={search} onChange={setSearch} placeholder="Search code or name" />
        {!deletedView && (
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
        )}
        <ResetFiltersButton
          active={!!search || !!status}
          onClick={() => {
            setSearch('');
            setStatus('');
          }}
        />
        {can('tiers:delete') && (
          <div className="ml-auto">
            <LiveDeletedToggle value={view} onChange={setView} liveLabel="Tiers" />
          </div>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(t) => t.id}
        loading={tiers.loading && !tiers.data}
        error={tiers.error}
        onRetry={tiers.reload}
        emptyTitle={deletedView ? 'No deleted tiers' : 'No tiers found'}
        emptyText={search || status ? 'Try a different search or filter.' : undefined}
      />

      <TierFormModal tier={editing} tiers={all.data ?? []} onClose={() => setEditing(null)} onSaved={reload} />
      <ConfirmDialog
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Delete tier"
        confirmLabel="Delete"
        message={
          deleting && (
            <>
              Delete the tier <strong>{deleting.name}</strong> ({deleting.code})? You can restore it from the Deleted list.
            </>
          )
        }
        onConfirm={async () => {
          await tiersApi.remove(deleting!.id);
          toast.success(`Tier ${deleting!.name} deleted`);
          reload();
        }}
      />
      <ConfirmDialog
        open={!!restoring}
        onClose={() => setRestoring(null)}
        title="Restore tier"
        confirmLabel="Restore"
        tone="primary"
        message={
          restoring && (
            <>
              Restore the tier <strong>{restoring.name}</strong>? It comes back inactive.
            </>
          )
        }
        onConfirm={async () => {
          await tiersApi.restore(restoring!.id);
          toast.success(`Tier ${restoring!.name} restored (inactive)`);
          reload();
        }}
      />
    </>
  );
}

const EMPTY: TierInput = {
  parentId: null,
  name: '',
  description: null,
  areaLevel: 'VILLAGE',
  sortOrder: 0,
  canAddSubordinates: false,
  canAddFarmers: false,
  canSellToFarmers: false,
  canOrderFromMainCompany: true,
  canOrderFromAnyAncestor: true,
  seniorVisit: 'NONE',
  marginPercent: null,
};

/** The tier and every tier below it: none of them can become its parent. */
function selfAndBelow(id: string, tiers: Tier[]): Set<string> {
  const out = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const t of tiers) if (t.parentId && out.has(t.parentId) && !out.has(t.id)) (out.add(t.id), (grew = true));
  }
  return out;
}

function TierFormModal({
  tier,
  tiers,
  onClose,
  onSaved,
}: {
  tier: Tier | 'new' | null;
  tiers: Tier[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = tier && tier !== 'new' ? tier : null;
  const [form, setForm] = useState<TierInput>(EMPTY);
  const [code, setCode] = useState('');
  const [margin, setMargin] = useState('');
  const [errors, setErrors] = useState<{ code?: string; name?: string; margin?: string; sortOrder?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!tier) return;
    const base: TierInput = editing ? { ...EMPTY, ...editing } : { ...EMPTY, sortOrder: Math.max(0, ...tiers.map((t) => t.sortOrder)) + 1 };
    setForm(base);
    setCode(editing?.code ?? '');
    setMargin(base.marginPercent === null ? '' : String(base.marginPercent));
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tier]);

  const set = <K extends keyof TierInput>(k: K, v: TierInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const blocked = editing ? selfAndBelow(editing.id, tiers) : new Set<string>();
  const parents = tiers.filter((t) => t.isActive && !blocked.has(t.id));

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (!editing && !/^[A-Za-z][A-Za-z0-9_ .-]{1,29}$/.test(code.trim())) fe.code = '2–30 characters, starting with a letter';
    if (form.name.trim().length < 2 || form.name.trim().length > 60) fe.name = 'Name must be 2–60 characters';
    const m = margin.trim() === '' ? null : Number(margin);
    if (m !== null && (!Number.isFinite(m) || m < 0 || m > 100)) fe.margin = 'A number from 0 to 100';
    if (!Number.isInteger(form.sortOrder) || form.sortOrder < 0) fe.sortOrder = 'A whole number, 0 or more';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    const body: TierInput = {
      ...form,
      name: form.name.trim(),
      description: form.description?.trim() || null,
      marginPercent: m === null ? null : Math.round(m * 100) / 100,
    };
    setSaving(true);
    setError(null);
    try {
      if (editing) await tiersApi.update(editing.id, body);
      else await tiersApi.create({ ...body, code: code.trim() });
      toast.success(editing ? 'Tier updated' : `Tier ${body.name} created`);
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
      open={!!tier}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit tier ${editing.name}` : 'New tier'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="tier-form" loading={saving}>
            {editing ? 'Save' : 'Create tier'}
          </Button>
        </>
      }
    >
      <form id="tier-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Code"
            required={!editing}
            value={code}
            disabled={!!editing}
            onChange={(e) => setCode(e.target.value)}
            error={errors.code}
            hint={editing ? 'The code cannot be changed.' : 'e.g. SR_FSC. Stored in capitals.'}
            maxLength={30}
          />
          <TextField
            label="Name"
            required
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            error={errors.name}
            maxLength={60}
          />
          <Select
            label="Parent tier"
            options={[
              { value: '', label: 'None: orders from the SCT Main Company' },
              ...parents.map((t) => ({ value: t.id, label: `${'— '.repeat(t.depth)}${t.name}` })),
            ]}
            value={form.parentId ?? ''}
            onChange={(e) => set('parentId', e.target.value || null)}
          />
          <Select
            label="Area level"
            required
            options={(Object.keys(AREA_LEVEL_LABEL) as TierAreaLevel[]).map((l) => ({ value: l, label: AREA_LEVEL_LABEL[l] }))}
            value={form.areaLevel}
            onChange={(e) => set('areaLevel', e.target.value as TierAreaLevel)}
          />
        </div>

        <fieldset className="rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-sm font-medium text-slate-700">What this tier can do</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAPABILITIES.map((c) => (
              <Checkbox
                key={c.key}
                label={c.label}
                description={c.hint}
                checked={form[c.key as CapabilityKey]}
                onChange={(e) => set(c.key as CapabilityKey, e.target.checked)}
              />
            ))}
          </div>
          <Select
            className="mt-4 sm:w-1/2"
            label="Senior Visit Request"
            options={(Object.keys(SENIOR_VISIT_LABEL) as SeniorVisitRule[]).map((r) => ({ value: r, label: SENIOR_VISIT_LABEL[r] }))}
            value={form.seniorVisit}
            onChange={(e) => set('seniorVisit', e.target.value as SeniorVisitRule)}
          />
        </fieldset>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Margin % (label only)"
            inputMode="decimal"
            value={margin}
            onChange={(e) => setMargin(e.target.value)}
            error={errors.margin}
            hint="Shown for information; nothing is calculated from it."
          />
          <TextField
            label="Order in lists"
            type="number"
            min={0}
            value={String(form.sortOrder)}
            onChange={(e) => set('sortOrder', Number(e.target.value))}
            error={errors.sortOrder}
          />
        </div>
        <TextArea
          label="Description (optional)"
          rows={2}
          value={form.description ?? ''}
          onChange={(e) => set('description', e.target.value)}
          maxLength={500}
        />
      </form>
    </Modal>
  );
}
