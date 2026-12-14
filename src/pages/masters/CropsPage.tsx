import { useEffect, useState, type FormEvent } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { cropsApi, type Crop, type CropStage, type CropVariety } from '@/api/crops.api';
import { toApiError } from '@/api/errors';
import { filesApi, uploadFile } from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { FileDropzone } from '@/components/common/FileDropzone';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { StatusToggle } from '@/components/common/StatusToggle';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { LabeledSwitch } from '@/pages/content/ContentParts';
import { cn } from '@/lib/cn';

type Editing =
  | { kind: 'crop'; crop: Crop | null }
  | { kind: 'variety'; crop: Crop; item: CropVariety | null }
  | { kind: 'stage'; crop: Crop; item: CropStage | null };

/** Crop, Crop Variety and Crop Stage masters. Values are deactivated, never deleted. Uses crops:*. */
export function CropsPage() {
  const { can } = useCan();
  const edit = can('crops:edit');
  const [search, setSearch] = useState('');
  // Newest first here; pickers elsewhere keep the crop order.
  const crops = useAsync(() => cropsApi.list({ sort: 'newest', ...(search ? { search } : {}) }), [search]);
  const [selectedId, setSelectedId] = useState('');
  const [editing, setEditing] = useState<Editing | null>(null);
  const selected = crops.data?.find((c) => c.id === selectedId) ?? crops.data?.[0] ?? null;
  const replace = (c: Crop) => crops.setData((rows) => (rows ? rows.map((r) => (r.id === c.id ? c : r)) : rows));

  return (
    <>
      <PageHeader
        title="Crops"
        description="Crops farmers plant, with their varieties and growth stages (days since plantation). Used by plantations, crop guidance and schedules."
        actions={
          can('crops:create') && (
            <Button onClick={() => setEditing({ kind: 'crop', crop: null })}>
              <Plus className="size-4" /> Add crop
            </Button>
          )
        }
      />
      {crops.error && <Alert tone="error">{crops.error}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Crops" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:self-start">
          <SearchInput value={search} onChange={setSearch} placeholder="Search crop" />
          <ul className="space-y-0.5">
            {(crops.data ?? []).map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(c.id)}
                  aria-current={c.id === selected?.id ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm',
                    c.id === selected?.id ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-700 hover:bg-slate-50',
                    !c.isActive && 'text-slate-400',
                  )}
                >
                  <span className="truncate">{c.name}</span>
                  {!c.isActive && <span className="text-xs">Inactive</span>}
                </button>
              </li>
            ))}
            {crops.data && !crops.data.length && <li className="px-3 py-2 text-sm text-slate-500">No crops yet.</li>}
          </ul>
        </nav>
        {selected && (
          <section aria-label={selected.name} className="min-w-0 space-y-5">
            <CropHeader crop={selected} canEdit={edit} onEdit={() => setEditing({ kind: 'crop', crop: selected })} onChange={replace} />
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Varieties</h2>
                {edit && (
                  <Button variant="secondary" onClick={() => setEditing({ kind: 'variety', crop: selected, item: null })}>
                    <Plus className="size-4" /> Add variety
                  </Button>
                )}
              </div>
              <ItemTable
                // Newest first: a variety is numbered in the order it was added (pickers keep that order).
                rows={[...selected.varieties].reverse()}
                extra={() => null}
                canEdit={edit}
                onEdit={(v) => setEditing({ kind: 'variety', crop: selected, item: v })}
                onToggle={async (v, next) => replace(await cropsApi.setVarietyStatus(selected.id, v.id, next))}
                empty="No varieties yet."
              />
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-semibold text-slate-900">Stages</h2>
                {edit && (
                  <Button variant="secondary" onClick={() => setEditing({ kind: 'stage', crop: selected, item: null })}>
                    <Plus className="size-4" /> Add stage
                  </Button>
                )}
              </div>
              <ItemTable
                rows={selected.stages}
                extra={(s) => (
                  <span className="tabular-nums">
                    Day {s.startDay}–{s.endDay}
                  </span>
                )}
                canEdit={edit}
                onEdit={(s) => setEditing({ kind: 'stage', crop: selected, item: s })}
                onToggle={async (s, next) => replace(await cropsApi.setStageStatus(selected.id, s.id, next))}
                empty="No stages yet. The app shows the current stage from the days since plantation."
              />
            </div>
          </section>
        )}
      </div>
      <EditModal
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={(c, isNew) => {
          if (isNew) {
            crops.reload();
            setSelectedId(c.id);
          } else replace(c);
        }}
      />
    </>
  );
}

function CropHeader({
  crop,
  canEdit,
  onEdit,
  onChange,
}: {
  crop: Crop;
  canEdit: boolean;
  onEdit: () => void;
  onChange: (c: Crop) => void;
}) {
  const [img, setImg] = useState<string | null>(null);
  useEffect(() => {
    setImg(null);
    if (crop.imageKey)
      filesApi
        .url(crop.imageKey)
        .then(setImg)
        .catch(() => undefined);
  }, [crop.imageKey]);
  const published = crop.schedules.find((s) => s.status === 'PUBLISHED');
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="size-16 overflow-hidden rounded-xl bg-slate-100">
        {img && <img src={img} alt={crop.name} className="size-full object-cover" />}
      </div>
      <div className="flex-1">
        <h2 className="text-lg font-semibold text-slate-900">{crop.name}</h2>
        <p className="text-sm text-slate-600">
          {[crop.translations.mr, crop.translations.hi].filter(Boolean).join(' · ') || 'No Marathi / Hindi name'}
        </p>
        <div className="mt-1 flex flex-wrap gap-2">
          {crop.isPerennial && <Badge tone="brand">Perennial</Badge>}
          <Badge tone={published ? 'green' : 'amber'}>{published ? `Schedule v${published.version}` : 'No published schedule'}</Badge>
        </div>
      </div>
      <StatusToggle
        active={crop.isActive}
        entityLabel={crop.name}
        readOnly={!canEdit}
        onToggle={async (next) => onChange(await cropsApi.setStatus(crop.id, next))}
      />
      {canEdit && (
        <Button variant="secondary" onClick={onEdit}>
          <Pencil className="size-4" /> Edit
        </Button>
      )}
    </div>
  );
}

function ItemTable<T extends { id: string; name: string; translations: { mr?: string; hi?: string }; isActive: boolean }>({
  rows,
  extra,
  canEdit,
  onEdit,
  onToggle,
  empty,
}: {
  rows: T[];
  extra: (r: T) => React.ReactNode;
  canEdit: boolean;
  onEdit: (r: T) => void;
  onToggle: (r: T, next: boolean) => Promise<void>;
  empty: string;
}) {
  if (!rows.length) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-xs text-slate-500">
        <tr>
          <th className="py-1.5 pr-3">Name</th>
          <th className="py-1.5 pr-3">Marathi · Hindi</th>
          <th className="py-1.5 pr-3" />
          <th className="py-1.5 pr-3">Status</th>
          <th className="py-1.5" />
        </tr>
      </thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="py-2 pr-3 font-medium text-slate-900">{r.name}</td>
            <td className="py-2 pr-3 text-slate-600">{[r.translations.mr, r.translations.hi].filter(Boolean).join(' · ') || '—'}</td>
            <td className="py-2 pr-3">{extra(r)}</td>
            <td className="py-2 pr-3">
              <StatusToggle active={r.isActive} entityLabel={r.name} readOnly={!canEdit} onToggle={(next) => onToggle(r, next)} />
            </td>
            <td className="py-2 text-right">
              {canEdit && (
                <Button variant="ghost" aria-label={`Edit ${r.name}`} onClick={() => onEdit(r)}>
                  <Pencil className="size-4" />
                </Button>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EditModal({
  editing,
  onClose,
  onSaved,
}: {
  editing: Editing | null;
  onClose: () => void;
  onSaved: (c: Crop, isNew: boolean) => void;
}) {
  const [name, setName] = useState('');
  const [mr, setMr] = useState('');
  const [hi, setHi] = useState('');
  const [perennial, setPerennial] = useState(false);
  const [imageKey, setImageKey] = useState<string | null>(null);
  const [startDay, setStartDay] = useState('');
  const [endDay, setEndDay] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ key: string; url: string } | null>(null);
  const imagePreview = imageKey && preview?.key === imageKey ? preview.url : null;

  useEffect(() => {
    if (!imageKey) return;
    let live = true;
    filesApi
      .url(imageKey)
      .then((url) => live && setPreview({ key: imageKey, url }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [imageKey]);

  useEffect(() => {
    if (!editing) return;
    const item = editing.kind === 'crop' ? editing.crop : editing.item;
    setName(item?.name ?? '');
    setMr(item?.translations.mr ?? '');
    setHi(item?.translations.hi ?? '');
    setPerennial(editing.kind === 'crop' ? (editing.crop?.isPerennial ?? false) : false);
    setImageKey(editing.kind === 'crop' ? (editing.crop?.imageKey ?? null) : null);
    setStartDay(editing.kind === 'stage' && editing.item ? String(editing.item.startDay) : '');
    setEndDay(editing.kind === 'stage' && editing.item ? String(editing.item.endDay) : '');
    setError(null);
  }, [editing]);

  const isNew = !editing || (editing.kind === 'crop' ? !editing.crop : !editing.item);
  const what = editing?.kind === 'crop' ? 'crop' : editing?.kind === 'variety' ? 'variety' : 'stage';

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (name.trim().length < 2) return setError('Name: 2–60 characters');
    const translations = { mr: mr.trim() || undefined, hi: hi.trim() || undefined };
    setBusy(true);
    setError(null);
    try {
      let crop: Crop;
      if (editing!.kind === 'crop') {
        const body = { name: name.trim(), translations, isPerennial: perennial, imageKey };
        crop = editing!.crop ? await cropsApi.update(editing!.crop.id, body) : await cropsApi.create(body);
      } else if (editing!.kind === 'variety') {
        const body = { name: name.trim(), translations };
        crop = editing!.item
          ? await cropsApi.updateVariety(editing!.crop.id, editing!.item.id, body)
          : await cropsApi.addVariety(editing!.crop.id, body);
      } else {
        const s = Number(startDay);
        const en = Number(endDay);
        if (startDay === '' || endDay === '' || !Number.isInteger(s) || !Number.isInteger(en) || s < 0 || en < s) {
          setBusy(false);
          return setError('Days: whole numbers, the end on or after the start');
        }
        const body = { name: name.trim(), translations, startDay: s, endDay: en };
        crop = editing!.item
          ? await cropsApi.updateStage(editing!.crop.id, editing!.item.id, body)
          : await cropsApi.addStage(editing!.crop.id, body);
      }
      toast.success(isNew ? `${name.trim()} added` : `${name.trim()} updated`);
      onSaved(crop, editing!.kind === 'crop' && isNew);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!editing}
      onClose={onClose}
      busy={busy}
      size="md"
      title={isNew ? `Add ${what}` : `Edit ${what}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="crop-form" loading={busy} disabled={uploading}>
            {isNew ? 'Add' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="crop-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField label="Name (English)" required value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Marathi (optional)" value={mr} onChange={(e) => setMr(e.target.value)} maxLength={60} />
          <TextField label="Hindi (optional)" value={hi} onChange={(e) => setHi(e.target.value)} maxLength={60} />
        </div>
        {editing?.kind === 'stage' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="From day"
              required
              inputMode="numeric"
              value={startDay}
              onChange={(e) => setStartDay(e.target.value)}
              hint="Days since plantation"
            />
            <TextField label="To day" required inputMode="numeric" value={endDay} onChange={(e) => setEndDay(e.target.value)} />
          </div>
        )}
        {editing?.kind === 'crop' && (
          <>
            <LabeledSwitch label="Perennial crop" checked={perennial} onChange={setPerennial} />
            <FileDropzone
              id="crop-image"
              label="Image (JPG / PNG, 5 MB)"
              accept="image/jpeg,image/png"
              variant="image"
              previewUrl={imagePreview}
              busy={uploading}
              hint={imageKey && !imagePreview ? 'Image attached.' : 'JPG or PNG, up to 5 MB.'}
              onRemove={() => setImageKey(null)}
              onFiles={async (files) => {
                const f = files[0];
                if (!f) return;
                setUploading(true);
                try {
                  setImageKey(await uploadFile('CROP_IMAGE', f));
                } catch (err) {
                  setError(toApiError(err).message);
                } finally {
                  setUploading(false);
                }
              }}
            />
          </>
        )}
      </form>
    </Modal>
  );
}
