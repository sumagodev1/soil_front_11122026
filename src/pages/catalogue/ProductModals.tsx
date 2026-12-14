import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import { toApiError } from '@/api/errors';
import type { MasterValue } from '@/api/masters.api';
import { filesApi, uploadFile } from '@/api/notifications.api';
import {
  inr,
  PACK_UNITS,
  priceWarnings,
  productsApi,
  type Pack,
  type PackUnit,
  type PriceColumn,
  type PriceHistoryRow,
  type Product,
} from '@/api/products.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { FileDropzone } from '@/components/common/FileDropzone';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { StatusToggle } from '@/components/common/StatusToggle';
import { Switch } from '@/components/common/Switch';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';

/** Today in India (YYYY-MM-DD): prices take effect today or later. */
export const todayIst = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
const MONEY_RE = /^\d+(\.\d{1,2})?$/;

// ── Product details ─────────────────────────────────────────────────────────
type PackDraft = { sizeValue: string; unit: PackUnit };

export function ProductFormModal({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: Product | 'new' | null;
  categories: MasterValue[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const editing = product && product !== 'new' ? product : null;
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [benefits, setBenefits] = useState('');
  const [usage, setUsage] = useState('');
  const [precautions, setPrecautions] = useState('');
  const [usageVerified, setUsageVerified] = useState(false);
  const [nameMr, setNameMr] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [forOrdering, setForOrdering] = useState(true);
  const [forFarmerSale, setForFarmerSale] = useState(true);
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [leafletKey, setLeafletKey] = useState<string | null>(null);
  const [packs, setPacks] = useState<PackDraft[]>([{ sizeValue: '', unit: 'ML' }]);
  const [uploading, setUploading] = useState<'image' | 'leaflet' | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!product) return;
    setName(editing?.name ?? '');
    setCategoryId(editing?.categoryId ?? '');
    setDescription(editing?.description ?? '');
    setBenefits(editing?.benefits ?? '');
    setUsage(editing?.usage ?? '');
    setPrecautions(editing?.precautions ?? '');
    setUsageVerified(editing?.usageVerified ?? false);
    setNameMr(editing?.translations.mr?.name ?? '');
    setNameHi(editing?.translations.hi?.name ?? '');
    setForOrdering(editing?.forOrdering ?? true);
    setForFarmerSale(editing?.forFarmerSale ?? true);
    setImageKey(editing?.imageKey ?? null);
    setLeafletKey(editing?.leafletKey ?? null);
    setPacks([{ sizeValue: '', unit: 'ML' }]);
    setErrors({});
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product]);

  async function upload(kind: 'image' | 'leaflet', file: File | undefined): Promise<string | null> {
    if (!file) return null;
    setUploading(kind);
    try {
      const key = await uploadFile(kind === 'image' ? 'PRODUCT_IMAGE' : 'PRODUCT_LEAFLET', file);
      if (kind === 'image') setImageKey(key);
      else setLeafletKey(key);
      setErrors((e) => ({ ...e, [kind]: '' }));
      return key;
    } catch (err) {
      setErrors((e) => ({ ...e, [kind]: toApiError(err).message }));
      return null;
    } finally {
      setUploading(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (name.trim().length < 2) fe.name = 'Product name: 2–100 characters';
    if (!categoryId) fe.categoryId = 'Choose a category';
    if (!forOrdering && !forFarmerSale) fe.availableFor = 'Choose Ordering, Farmer Sale or both';
    if (!editing) {
      const seen = new Set<string>();
      packs.forEach((p, i) => {
        const n = Number(p.sizeValue);
        if (!p.sizeValue || !(n > 0)) fe[`pack${i}`] = 'Size more than 0';
        else if (seen.has(`${n}|${p.unit}`)) fe[`pack${i}`] = 'Same pack twice';
        seen.add(`${n}|${p.unit}`);
      });
    }
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    const tr = (v: string) => (v.trim() ? { name: v.trim() } : undefined);
    const body = {
      name: name.trim(),
      categoryId,
      description: description.trim() || null,
      benefits: benefits.trim() || null,
      usage: usage.trim() || null,
      precautions: precautions.trim() || null,
      usageVerified,
      translations: {
        ...editing?.translations,
        mr: { ...editing?.translations.mr, ...tr(nameMr) },
        hi: { ...editing?.translations.hi, ...tr(nameHi) },
      },
      imageKey,
      leafletKey,
      forOrdering,
      forFarmerSale,
    };
    try {
      if (editing) await productsApi.update(editing.id, body);
      else await productsApi.create({ ...body, packs: packs.map((p) => ({ sizeValue: Number(p.sizeValue), unit: p.unit })) });
      toast.success(editing ? 'Product updated' : `${body.name} created. Set its prices, then activate it.`);
      onSaved();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  const activeCategories = categories.filter((c) => c.isActive || c.id === categoryId);
  return (
    <Modal
      open={!!product}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${editing.name}` : 'New product'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="product-form" loading={saving} disabled={!!uploading}>
            {editing ? 'Save' : 'Create product'}
          </Button>
        </>
      }
    >
      <form id="product-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Product name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            error={errors.name}
            maxLength={100}
          />
          <Select
            searchable
            label="Category"
            required
            placeholder={activeCategories.length ? 'Choose a category' : 'Add categories in Masters → Product Category'}
            options={activeCategories.map((c) => ({ value: c.id, label: c.name }))}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            error={errors.categoryId}
          />
          <TextField label="Name in Marathi (optional)" value={nameMr} onChange={(e) => setNameMr(e.target.value)} maxLength={100} />
          <TextField label="Name in Hindi (optional)" value={nameHi} onChange={(e) => setNameHi(e.target.value)} maxLength={100} />
        </div>
        <fieldset>
          <legend className={cn('mb-1.5 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Available for</legend>
          <div className="flex gap-6">
            <Checkbox label="Ordering (Distributors)" checked={forOrdering} onChange={(e) => setForOrdering(e.target.checked)} />
            <Checkbox label="Farmer sale" checked={forFarmerSale} onChange={(e) => setForFarmerSale(e.target.checked)} />
          </div>
          {errors.availableFor && <p className="mt-1 text-xs text-red-600">{errors.availableFor}</p>}
        </fieldset>
        {!editing && (
          <fieldset className="space-y-2">
            <legend className={cn('mb-1 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Pack sizes</legend>
            {packs.map((p, i) => (
              <div key={i} className="flex items-start gap-2">
                <TextField
                  className="w-32"
                  label={`Size ${i + 1}`}
                  required
                  inputMode="decimal"
                  value={p.sizeValue}
                  onChange={(e) => setPacks((x) => x.map((y, j) => (j === i ? { ...y, sizeValue: e.target.value } : y)))}
                  error={errors[`pack${i}`]}
                />
                <Select
                  className="w-32"
                  label="Unit"
                  required
                  options={PACK_UNITS}
                  value={p.unit}
                  onChange={(e) => setPacks((x) => x.map((y, j) => (j === i ? { ...y, unit: e.target.value as PackUnit } : y)))}
                />
                {packs.length > 1 && (
                  <Button variant="ghost" className="mt-6" onClick={() => setPacks((x) => x.filter((_, j) => j !== i))}>
                    Remove
                  </Button>
                )}
              </div>
            ))}
            <Button variant="ghost" onClick={() => setPacks((x) => [...x, { sizeValue: '', unit: 'ML' }])}>
              <Plus className="size-4" /> Add pack size
            </Button>
          </fieldset>
        )}
        <TextArea label="Description" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={5000} />
        <TextArea label="Benefits" rows={2} value={benefits} onChange={(e) => setBenefits(e.target.value)} maxLength={5000} />
        <TextArea label="Usage & dosage" rows={2} value={usage} onChange={(e) => setUsage(e.target.value)} maxLength={5000} />
        <Switch
          label="Verified by SCT (usage & dosage shown in the apps only when on)"
          checked={usageVerified}
          onChange={setUsageVerified}
        />
        <TextArea label="Precautions" rows={2} value={precautions} onChange={(e) => setPrecautions(e.target.value)} maxLength={5000} />
        <div className="grid gap-4 sm:grid-cols-2">
          <FilePick
            id="product-image"
            label="Image (JPG / PNG, 5 MB)"
            accept="image/jpeg,image/png"
            variant="image"
            hint="JPG or PNG, up to 5 MB."
            fileKey={imageKey}
            busy={uploading === 'image'}
            error={errors.image}
            onPick={(f) => upload('image', f)}
            onClear={() => setImageKey(null)}
          />
          <FilePick
            id="product-leaflet"
            label="Leaflet (PDF)"
            accept="application/pdf"
            variant="file"
            hint="PDF."
            fileKey={leafletKey}
            busy={uploading === 'leaflet'}
            error={errors.leaflet}
            onPick={(f) => upload('leaflet', f)}
            onClear={() => setLeafletKey(null)}
          />
        </div>
      </form>
    </Modal>
  );
}

function FilePick(props: {
  id: string;
  label: string;
  accept: string;
  variant: 'image' | 'file';
  hint: string;
  fileKey: string | null;
  busy: boolean;
  error?: string;
  /** Uploads the file; resolves to its new key, or null when the upload failed. */
  onPick: (f: File | undefined) => Promise<string | null>;
  onClear: () => void;
}) {
  const { fileKey } = props;
  // Name of the file chosen in this session (a saved file only has its key).
  const [picked, setPicked] = useState<{ key: string; name: string } | null>(null);
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);
  const showImage = props.variant === 'image';

  useEffect(() => {
    if (!showImage || !fileKey) return;
    let live = true;
    filesApi
      .url(fileKey)
      .then((url) => live && setPreview({ key: fileKey, url }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [showImage, fileKey]);

  const previewUrl = fileKey && preview?.key === fileKey ? preview.url : null;
  const fileName = fileKey ? (picked?.key === fileKey ? picked.name : 'File attached') : null;
  return (
    <div>
      <FileDropzone
        id={props.id}
        label={props.label}
        accept={props.accept}
        variant={props.variant}
        previewUrl={previewUrl}
        fileName={fileName}
        busy={props.busy}
        error={props.error}
        hint={showImage && fileKey && !previewUrl ? `Image attached. ${props.hint}` : props.hint}
        onRemove={props.onClear}
        onFiles={async (files) => {
          const f = files[0];
          const key = await props.onPick(f);
          if (key && f) setPicked({ key, name: f.name });
        }}
      />
      {fileKey && !props.busy && (
        <button type="button" className="mt-1 text-xs text-brand-700 underline" onClick={() => filesApi.open(fileKey)}>
          Open
        </button>
      )}
    </div>
  );
}

// ── Prices & pack sizes ─────────────────────────────────────────────────────
export function ProductPricesModal({
  product,
  canEdit,
  onClose,
  onChanged,
}: {
  product: Product | null;
  canEdit: boolean;
  onClose: () => void;
  onChanged: (p: Product) => void;
}) {
  const [p, setP] = useState<(Product & { tiers?: PriceColumn[] }) | null>(null);
  const [packId, setPackId] = useState('');
  const [newSize, setNewSize] = useState('');
  const [newUnit, setNewUnit] = useState<PackUnit>('ML');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setP(null);
    setError(null);
    setNewSize('');
    if (product)
      productsApi
        .get(product.id)
        .then((d) => {
          setP(d);
          setPackId(d.packs.find((k) => k.isActive)?.id ?? d.packs[0]?.id ?? '');
        })
        .catch((e) => setError(toApiError(e).message));
  }, [product]);

  async function apply(fn: () => Promise<Product>, msg: string) {
    setBusy(true);
    setError(null);
    try {
      const next = await fn();
      setP((old) => ({ ...next, tiers: next.tiers ?? old?.tiers }));
      onChanged(next);
      toast.success(msg);
      return next;
    } catch (err) {
      setError(toApiError(err).message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const pack = p?.packs.find((k) => k.id === packId) ?? null;
  return (
    <Modal open={!!product} onClose={onClose} busy={busy} size="xl" title={product ? `Prices: ${product.name}` : ''}>
      {error && <Alert tone="error">{error}</Alert>}
      {!p ? (
        !error && <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[14rem_1fr]">
          <aside className="space-y-2">
            <p className="text-sm font-semibold text-slate-800">Pack sizes</p>
            <ul className="space-y-1">
              {p.packs.map((k) => (
                <li key={k.id}>
                  <button
                    type="button"
                    onClick={() => setPackId(k.id)}
                    className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                      k.id === packId ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className={k.isActive ? 'font-medium' : 'text-slate-400 line-through'}>{k.label}</span>
                    {k.isActive && !k.pricingComplete && (
                      <AlertTriangle className="size-4 text-amber-600" aria-label="Pricing incomplete" />
                    )}
                  </button>
                </li>
              ))}
            </ul>
            {canEdit && (
              <form
                className="flex items-end gap-1"
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!(Number(newSize) > 0)) return setError('Pack size: a number more than 0');
                  const next = await apply(() => productsApi.addPack(p.id, Number(newSize), newUnit), 'Pack size added');
                  if (next) {
                    setNewSize('');
                    setPackId(next.packs[next.packs.length - 1]!.id);
                  }
                }}
              >
                <TextField
                  className="w-20"
                  label="Size"
                  required
                  inputMode="decimal"
                  value={newSize}
                  onChange={(e) => setNewSize(e.target.value)}
                />
                <Select
                  className="w-24"
                  label="Unit"
                  required
                  options={PACK_UNITS}
                  value={newUnit}
                  onChange={(e) => setNewUnit(e.target.value as PackUnit)}
                />
                <Button type="submit" variant="secondary" aria-label="Add pack size">
                  <Plus className="size-4" />
                </Button>
              </form>
            )}
          </aside>
          {pack && p.tiers && (
            <PackPrices
              key={pack.id}
              product={p}
              pack={pack}
              cols={p.tiers}
              canEdit={canEdit}
              busy={busy}
              onToggle={() =>
                apply(
                  () => productsApi.setPackStatus(p.id, pack.id, !pack.isActive),
                  pack.isActive ? 'Pack size deactivated' : 'Pack size activated',
                )
              }
              onSave={async (input) => {
                setBusy(true);
                setError(null);
                try {
                  const r = await productsApi.setPrices(p.id, pack.id, input);
                  setP((old) => ({ ...r.product, tiers: r.product.tiers ?? old?.tiers }));
                  onChanged(r.product);
                  if (r.warnings.length) toast.info(`Saved with ${r.warnings.length} warning(s)`);
                  else toast.success('Prices saved');
                  return true;
                } catch (err) {
                  setError(toApiError(err).message);
                  return false;
                } finally {
                  setBusy(false);
                }
              }}
            />
          )}
        </div>
      )}
    </Modal>
  );
}

function PackPrices({
  product,
  pack,
  cols,
  canEdit,
  busy,
  onToggle,
  onSave,
}: {
  product: Product;
  pack: Pack;
  cols: PriceColumn[];
  canEdit: boolean;
  busy: boolean;
  onToggle: () => Promise<unknown>;
  onSave: (input: Parameters<typeof productsApi.setPrices>[2]) => Promise<boolean>;
}) {
  const latest = pack.upcoming[pack.upcoming.length - 1] ?? pack.current;
  const start = (v: number | undefined) => (v === undefined ? '' : String(v));
  const [effectiveFrom, setEffectiveFrom] = useState(todayIst());
  const [base, setBase] = useState(start(latest?.basePrice));
  const [farmer, setFarmer] = useState(start(latest?.farmerPrice));
  const [roles, setRoles] = useState<Record<string, string>>(() =>
    Object.fromEntries(cols.map((c) => [c.id, start(latest?.rolePrices.find((r) => r.tierId === c.id)?.price)])),
  );
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const hasPrices = !!pack.current || pack.upcoming.length > 0;

  const warnings = useMemo(() => {
    const all = [base, farmer, ...cols.map((c) => roles[c.id] ?? '')];
    if (!all.every((v) => MONEY_RE.test(v))) return [];
    return priceWarnings(
      { basePrice: Number(base), farmerPrice: Number(farmer), rolePrices: cols.map((c) => ({ tierId: c.id, price: Number(roles[c.id]) })) },
      cols,
    );
  }, [base, farmer, roles, cols]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    const check = (k: string, v: string) => {
      if (!MONEY_RE.test(v.trim()) || !(Number(v) > 0)) fe[k] = '₹ more than 0, up to 2 decimals';
    };
    check('base', base);
    check('farmer', farmer);
    cols.forEach((c) => check(c.id, roles[c.id] ?? ''));
    if (effectiveFrom < todayIst()) fe.effectiveFrom = 'Today or later';
    if (hasPrices && (reason.trim().length < 10 || reason.trim().length > 250)) fe.reason = 'Reason: 10–250 characters';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    const ok = await onSave({
      effectiveFrom,
      basePrice: Number(base),
      farmerPrice: Number(farmer),
      rolePrices: cols.map((c) => ({ tierId: c.id, price: Number(roles[c.id]) })),
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
    if (ok) setReason('');
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-base font-semibold text-slate-900">{pack.label}</h3>
        {/* onToggle shows its own toast and error, so the switch does not. */}
        <StatusToggle
          active={pack.isActive}
          entityLabel={`pack ${pack.label}`}
          readOnly={!canEdit}
          disabled={busy}
          notify={false}
          onToggle={onToggle}
        />
        {pack.isActive && !pack.pricingComplete && <Badge tone="amber">Pricing incomplete</Badge>}
      </div>
      <p className="text-sm text-slate-600">
        Current:{' '}
        {pack.current
          ? `from ${pack.current.effectiveFrom} · base ${inr(pack.current.basePrice)} · farmer ${inr(pack.current.farmerPrice)}`
          : 'no price yet'}
        {pack.upcoming.map((u) => (
          <span key={u.id} className="ml-2 text-sky-700">
            · from {u.effectiveFrom}: farmer {inr(u.farmerPrice)}
          </span>
        ))}
      </p>
      {canEdit ? (
        <form onSubmit={submit} noValidate className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField
              label="Effective from"
              required
              type="date"
              min={todayIst()}
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              error={errors.effectiveFrom}
            />
            <TextField
              label="Company / Base price (₹)"
              required
              inputMode="decimal"
              value={base}
              onChange={(e) => setBase(e.target.value)}
              error={errors.base}
              hint="Admin only, never on invoices"
            />
            {cols.map((c) => (
              <TextField
                key={c.id}
                label={`${c.label} (₹)`}
                required
                inputMode="decimal"
                value={roles[c.id] ?? ''}
                onChange={(e) => setRoles((r) => ({ ...r, [c.id]: e.target.value }))}
                error={errors[c.id]}
              />
            ))}
            <TextField
              label="Farmer Selling Price (₹)"
              required
              inputMode="decimal"
              value={farmer}
              onChange={(e) => setFarmer(e.target.value)}
              error={errors.farmer}
            />
          </div>
          {hasPrices && (
            <TextArea
              label="Reason for the change"
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              error={errors.reason}
              maxLength={250}
            />
          )}
          {warnings.length > 0 && (
            <Alert tone="warning">
              <ul className="list-disc pl-4">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              You can still save.
            </Alert>
          )}
          <p className="text-xs text-slate-500">
            Margins are labels only: every tier price is entered by hand. Saving on a date that already has prices replaces them.
          </p>
          <div className="flex justify-end">
            <Button type="submit" loading={busy}>
              Save prices
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-slate-500">You can view prices only. {product.name}</p>
      )}
    </section>
  );
}

// ── Price history ───────────────────────────────────────────────────────────
export function PriceHistoryModal({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const [rows, setRows] = useState<PriceHistoryRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setRows(null);
    setError(null);
    if (product)
      productsApi
        .history(product.id)
        .then(setRows)
        .catch((e) => setError(toApiError(e).message));
  }, [product]);
  return (
    <Modal open={!!product} onClose={onClose} size="xl" title={product ? `Price history: ${product.name}` : ''}>
      {error && <Alert tone="error">{error}</Alert>}
      {!rows ? (
        !error && <p className="text-sm text-slate-500">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">No prices yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500">
              <tr>
                <th className="py-2 pr-3">Pack</th>
                <th className="py-2 pr-3">Effective</th>
                <th className="py-2 pr-3">Base</th>
                <th className="py-2 pr-3">Tier prices</th>
                <th className="py-2 pr-3">Farmer</th>
                <th className="py-2 pr-3">Reason</th>
                <th className="py-2">By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{r.pack}</td>
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {r.effectiveFrom} {r.upcoming && <Badge tone="blue">Upcoming</Badge>}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{inr(r.basePrice)}</td>
                  <td className="py-2 pr-3">
                    {r.rolePrices.map((x) => (
                      <div key={x.tierId} className="whitespace-nowrap">
                        {x.tier}
                        {x.marginPercent !== null ? ` (${x.marginPercent}%)` : ''}: <span className="tabular-nums">{inr(x.price)}</span>
                      </div>
                    ))}
                  </td>
                  <td className="py-2 pr-3 tabular-nums">{inr(r.farmerPrice)}</td>
                  <td className="py-2 pr-3">
                    {r.reason ?? '—'}
                    {r.source === 'bulk' && <span className="ml-1 text-xs text-slate-500">(bulk upload)</span>}
                  </td>
                  <td className="py-2 text-slate-600">
                    {r.by ?? '—'}
                    <div className="text-xs text-slate-400">{formatDateTime(r.createdAt)}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
