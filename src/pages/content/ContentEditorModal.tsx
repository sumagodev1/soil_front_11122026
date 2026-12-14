import { useEffect, useState, type FormEvent } from 'react';
import {
  BANNER_SCREENS,
  contentApi,
  KIND_CONFIG,
  TECH_SECTIONS,
  type ContentDetail,
  type ContentItem,
  type ContentSlug,
  type Lang3,
} from '@/api/content.api';
import { cropsApi } from '@/api/crops.api';
import { mastersApi } from '@/api/masters.api';
import { productsApi } from '@/api/products.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import {
  audienceOf,
  AudienceFields,
  errorText,
  FileField,
  LabeledSwitch,
  LangFields,
  LANGS,
  videoDuration,
  type AudienceDraft,
} from './ContentParts';

type Form = {
  title: Lang3;
  body: Lang3;
  videoKey: string | null;
  durationSec: string;
  thumbnailKey: string | null;
  imageKeys: Lang3;
  isMandatory: boolean;
  minReadSeconds: string;
  readMinutes: string;
  language: string;
  audience: AudienceDraft;
  dueDate: string;
  tags: string;
  cropIds: string[];
  productIds: string[];
  relatedIds: string[];
  isPinned: boolean;
  section: string;
  cropId: string;
  categoryId: string;
  stageId: string;
  linkScreen: string;
  linkParams: Record<string, string>;
  startDate: string;
  endDate: string;
};

function initial(item: ContentDetail | null): Form {
  return {
    title: item?.title ?? {},
    body: item?.body ?? {},
    videoKey: item?.videoKey ?? null,
    durationSec: item?.durationSec ? String(item.durationSec) : '',
    thumbnailKey: item?.thumbnailKey ?? null,
    imageKeys: item?.imageKeys ?? {},
    isMandatory: item?.isMandatory ?? true,
    minReadSeconds: item?.minReadSeconds === null || item?.minReadSeconds === undefined ? '' : String(item.minReadSeconds),
    readMinutes: item?.readMinutes ? String(item.readMinutes) : '',
    language: item?.language ?? 'en',
    audience: {
      mode: item?.audience?.mode ?? 'ALL',
      areas: item?.audienceLabels?.locations ?? [],
      tierIds: item?.audience?.mode === 'FILTERED' ? item.audience.tierIds : [],
      picked: item?.audienceLabels?.profiles ?? [],
    },
    dueDate: item?.dueDate ?? '',
    tags: (item?.tags ?? []).join(', '),
    cropIds: item?.cropIds ?? [],
    productIds: item?.productIds ?? [],
    relatedIds: item?.relatedIds ?? [],
    isPinned: item?.isPinned ?? false,
    section: item?.section ?? 'PILLAR',
    cropId: item?.cropId ?? '',
    categoryId: item?.categoryId ?? '',
    stageId: item?.stageId ?? '',
    linkScreen: item?.linkScreen ?? 'NONE',
    linkParams: item?.linkParams ?? {},
    startDate: item?.startDate ?? '',
    endDate: item?.endDate ?? '',
  };
}

const int = (v: string) => (v.trim() === '' ? null : Number(v));
const opt = (l: Lang3) => Object.fromEntries(Object.entries(l).filter(([, v]) => v && v.trim())) as Lang3;

/** The request body for a kind: only the fields that kind takes. */
function bodyFor(slug: ContentSlug, f: Form): Record<string, unknown> {
  const media = { videoKey: f.videoKey, durationSec: int(f.durationSec), thumbnailKey: f.thumbnailKey };
  const knowledge = {
    tags: f.tags
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean),
    cropIds: f.cropIds,
    isPinned: f.isPinned,
  };
  switch (slug) {
    case 'farmer-videos':
      return { title: opt(f.title), body: opt(f.body), ...media, isMandatory: f.isMandatory };
    case 'farmer-articles':
      return {
        title: opt(f.title),
        body: opt(f.body),
        thumbnailKey: f.thumbnailKey,
        readMinutes: int(f.readMinutes),
        minReadSeconds: int(f.minReadSeconds),
        isMandatory: f.isMandatory,
      };
    case 'distributor-videos':
      return {
        title: opt(f.title),
        body: opt(f.body),
        language: f.language,
        ...media,
        audience: audienceOf(f.audience),
        dueDate: f.dueDate || null,
      };
    case 'distributor-articles':
      return {
        title: opt(f.title),
        body: opt(f.body),
        language: f.language,
        thumbnailKey: f.thumbnailKey,
        minReadSeconds: int(f.minReadSeconds),
        audience: audienceOf(f.audience),
        dueDate: f.dueDate || null,
      };
    case 'knowledge-videos':
      return { title: opt(f.title), body: opt(f.body), ...media, ...knowledge };
    case 'knowledge-articles':
      return { title: opt(f.title), body: opt(f.body), thumbnailKey: f.thumbnailKey, readMinutes: int(f.readMinutes), ...knowledge };
    case 'faqs':
      return { title: opt(f.title), body: opt(f.body), ...knowledge };
    case 'technology':
      return {
        section: f.section,
        title: opt(f.title),
        body: opt(f.body),
        thumbnailKey: f.thumbnailKey,
        videoKey: f.videoKey,
        durationSec: int(f.durationSec),
      };
    case 'crop-guidance':
      return {
        cropId: f.cropId,
        categoryId: f.categoryId,
        stageId: f.stageId || null,
        title: opt(f.title),
        body: opt(f.body),
        thumbnailKey: f.thumbnailKey,
        productIds: f.productIds,
        relatedIds: f.relatedIds,
      };
    case 'banners': {
      const params = BANNER_SCREENS.find((s) => s.value === f.linkScreen)?.params ?? [];
      return {
        title: opt(f.title),
        imageKeys: opt(f.imageKeys),
        linkScreen: f.linkScreen,
        linkParams: Object.fromEntries(params.map((p) => [p, f.linkParams[p] ?? ''])),
        startDate: f.startDate,
        endDate: f.endDate || null,
      };
    }
  }
}

/** Create or edit any content item. Saving always leaves a draft; publishing is a separate step. */
export function ContentEditorModal({
  slug,
  item,
  onClose,
  onSaved,
}: {
  slug: ContentSlug;
  /** 'new', an item to edit, or null (closed). */
  item: ContentItem | 'new' | null;
  onClose: () => void;
  onSaved: (i: ContentDetail) => void;
}) {
  const cfg = KIND_CONFIG[slug];
  const open = item !== null;
  const editingId = item && item !== 'new' ? item.id : null;
  const detail = useAsync(() => contentApi.get(slug, editingId!), [slug, editingId], !!editingId);
  const [f, setF] = useState<Form>(() => initial(null));
  const [uploads, setUploads] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const needs = {
    crops: ['knowledge-videos', 'knowledge-articles', 'faqs', 'crop-guidance', 'banners'].includes(slug),
    guidance: slug === 'crop-guidance',
    products: slug === 'crop-guidance' || slug === 'banners',
    knowledge: slug === 'crop-guidance' || slug === 'banners',
  };
  const crops = useAsync(() => cropsApi.list(), [], open && needs.crops);
  const categories = useAsync(() => mastersApi.list('guidance_category'), [], open && needs.guidance);
  const products = useAsync(
    () => productsApi.list({ limit: 100, sortBy: 'name', sortOrder: 'asc' }).then((r) => r.data),
    [],
    open && needs.products,
  );
  const knowledge = useAsync(
    async () => {
      const [v, a] = await Promise.all([
        // A picker: the app order (pinned first, then sequence), not the admin table's newest-first default.
        contentApi.list('knowledge-videos', { limit: 100, sortBy: 'sequence', sortOrder: 'asc' }),
        contentApi.list('knowledge-articles', { limit: 100, sortBy: 'sequence', sortOrder: 'asc' }),
      ]);
      return [...v.data, ...a.data].filter((x) => x.status !== 'ARCHIVED');
    },
    [],
    open && needs.knowledge,
  );

  // Only the detail of the item being edited counts (a late answer for an earlier item is ignored).
  const d = editingId && detail.data?.id === editingId ? detail.data : null;
  useEffect(() => {
    if (!open) return;
    setError(null);
    setF(initial(null));
  }, [open, editingId]);
  useEffect(() => {
    if (d) setF(initial(d));
  }, [d]);
  const lookupFailed = [crops, categories, products, knowledge].some((x) => x.error);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  const uploading = (b: boolean) => setUploads((n) => n + (b ? 1 : -1));
  const crop = crops.data?.find((c) => c.id === f.cropId);
  const screen = BANNER_SCREENS.find((s) => s.value === f.linkScreen);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = bodyFor(slug, f);
      const saved = editingId ? await contentApi.update(slug, editingId, body) : await contentApi.create(slug, body);
      toast.success(editingId ? 'Saved as draft' : `New ${cfg.label} saved as draft`);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const isVideo = cfg.media === 'VIDEO';
  const isArticle = cfg.media === 'ARTICLE';
  const titleLabel = slug === 'faqs' ? 'Question' : slug === 'banners' ? 'Banner name' : 'Title';
  const titleMax = slug === 'faqs' ? 300 : slug === 'banners' ? 80 : cfg.app === 'DISTRIBUTOR' || cfg.app === null ? 150 : 120;
  const live = d?.isLive;
  const removed = f.audience.mode === 'SELECTED' && f.audience.picked.some((p) => p.removed);

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="xl"
      title={editingId ? `Edit ${cfg.label}` : `New ${cfg.label}`}
      description={live ? 'The published version stays in the app until you publish the changes.' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="content-form" loading={busy} disabled={uploads > 0 || (!!editingId && !d) || removed}>
            Save draft
          </Button>
        </>
      }
    >
      <form id="content-form" onSubmit={onSubmit} noValidate className="space-y-5">
        {error && <Alert tone="error">{error}</Alert>}
        {editingId && detail.error && <Alert tone="error">Could not load this item: {detail.error}</Alert>}
        {lookupFailed && (
          <Alert tone="warning">
            Some choices (crops, guidance categories, products or knowledge content) could not be loaded. Ask an admin for list access to
            them if you need them.
          </Alert>
        )}
        {removed && <Alert tone="warning">Some selected distributors were removed. Take them out of the audience before saving.</Alert>}
        {d?.reviewNote && d.status === 'DRAFT' && <Alert tone="warning">Returned for changes: {d.reviewNote}</Alert>}

        {slug === 'technology' && (
          <Select
            label="Card"
            required
            options={TECH_SECTIONS.map((s) => ({ value: s.value, label: `${s.label} (up to ${s.limit} live)` }))}
            value={f.section}
            onChange={(e) => set('section', e.target.value)}
          />
        )}
        {slug === 'crop-guidance' && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              searchable
              label="Crop"
              required
              placeholder="Choose"
              options={(crops.data ?? []).filter((c) => c.isActive || c.id === f.cropId).map((c) => ({ value: c.id, label: c.name }))}
              value={f.cropId}
              onChange={(e) => setF((x) => ({ ...x, cropId: e.target.value, stageId: '' }))}
            />
            <Select
              searchable
              label="Guidance category"
              required
              placeholder="Choose"
              options={(categories.data ?? [])
                .filter((c) => c.isActive || c.id === f.categoryId)
                .map((c) => ({ value: c.id, label: c.name }))}
              value={f.categoryId}
              onChange={(e) => set('categoryId', e.target.value)}
            />
            <Select
              searchable
              label="Stage (optional)"
              placeholder="All stages"
              options={(crop?.stages ?? []).map((s) => ({ value: s.id, label: `${s.name} (day ${s.startDay}–${s.endDay})` }))}
              value={f.stageId}
              onChange={(e) => set('stageId', e.target.value)}
            />
          </div>
        )}

        <LangFields label={titleLabel} value={f.title} onChange={(v) => set('title', v)} max={titleMax} />

        {slug === 'banners' ? (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              {LANGS.map((l) => (
                <FileField
                  key={l.code}
                  label={`Image (${l.label})`}
                  purpose="BANNER_IMAGE"
                  accept="image/jpeg,image/png"
                  required={l.code === 'en'}
                  value={f.imageKeys[l.code]}
                  onChange={(k) => setF((x) => ({ ...x, imageKeys: { ...x.imageKeys, [l.code]: k ?? undefined } }))}
                  onUploading={uploading}
                />
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Start date" required type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} />
              <TextField label="End date (optional)" type="date" value={f.endDate} onChange={(e) => set('endDate', e.target.value)} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Tapping the banner opens"
                options={BANNER_SCREENS.map((s) => ({ value: s.value, label: s.label }))}
                value={f.linkScreen}
                onChange={(e) => setF((x) => ({ ...x, linkScreen: e.target.value, linkParams: {} }))}
              />
              {screen?.params.includes('tab') && (
                <Select
                  label="Tab"
                  required
                  placeholder="Choose"
                  options={[
                    { value: 'VIDEOS', label: 'Videos' },
                    { value: 'ARTICLES', label: 'Articles' },
                  ]}
                  value={f.linkParams.tab ?? ''}
                  onChange={(e) => set('linkParams', { tab: e.target.value })}
                />
              )}
              {screen?.params.includes('productId') && (
                <Select
                  searchable
                  label="Product"
                  required
                  placeholder="Choose"
                  options={(products.data ?? []).filter((p) => p.isActive).map((p) => ({ value: p.id, label: p.name }))}
                  value={f.linkParams.productId ?? ''}
                  onChange={(e) => set('linkParams', { productId: e.target.value })}
                />
              )}
              {screen?.params.includes('cropId') && (
                <Select
                  searchable
                  label="Crop"
                  required
                  placeholder="Choose"
                  options={(crops.data ?? []).filter((c) => c.isActive).map((c) => ({ value: c.id, label: c.name }))}
                  value={f.linkParams.cropId ?? ''}
                  onChange={(e) => set('linkParams', { cropId: e.target.value })}
                />
              )}
              {screen?.params.includes('contentId') && (
                <Select
                  searchable
                  label={f.linkScreen === 'KNOWLEDGE_VIDEO' ? 'Video' : 'Article'}
                  required
                  placeholder="Choose"
                  options={(knowledge.data ?? [])
                    .filter((k) => k.kind === f.linkScreen)
                    .map((k) => ({ value: k.id, label: k.title.en ?? '' }))}
                  value={f.linkParams.contentId ?? ''}
                  onChange={(e) => set('linkParams', { contentId: e.target.value })}
                />
              )}
            </div>
          </>
        ) : (
          <LangFields
            label={
              slug === 'faqs' ? 'Answer' : isVideo ? 'Description' : slug === 'technology' || slug === 'crop-guidance' ? 'Text' : 'Article'
            }
            value={f.body}
            onChange={(v) => set('body', v)}
            max={isVideo ? 2000 : slug === 'faqs' ? 3000 : slug === 'technology' ? 5000 : slug === 'crop-guidance' ? 10000 : 20000}
            optionalEn={isVideo}
            multiline
            images={isArticle || slug === 'crop-guidance' || slug === 'technology'}
            onUploading={uploading}
          />
        )}

        {(isVideo || slug === 'technology') && (
          <div className="grid gap-3 sm:grid-cols-3">
            <FileField
              label="Video (MP4)"
              purpose="CONTENT_VIDEO"
              accept="video/mp4"
              required={isVideo}
              value={f.videoKey}
              onChange={(k) => set('videoKey', k)}
              onUploading={uploading}
              onPicked={async (file) => {
                const d = await videoDuration(file);
                if (d) set('durationSec', String(d));
              }}
            />
            <TextField
              label="Duration (seconds)"
              required={isVideo}
              inputMode="numeric"
              value={f.durationSec}
              onChange={(e) => set('durationSec', e.target.value)}
              hint="Filled in from the file when the browser can read it"
            />
          </div>
        )}
        {slug !== 'faqs' && slug !== 'banners' && (
          <FileField
            label={isArticle ? 'Cover image (JPG / PNG, 2 MB)' : 'Thumbnail / image (JPG / PNG, 2 MB)'}
            purpose="CONTENT_THUMBNAIL"
            accept="image/jpeg,image/png"
            required={!!cfg.media}
            value={f.thumbnailKey}
            onChange={(k) => set('thumbnailKey', k)}
            onUploading={uploading}
          />
        )}

        {(slug === 'farmer-articles' || slug === 'knowledge-articles') && (
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Estimated reading time (minutes, optional)"
              inputMode="numeric"
              value={f.readMinutes}
              onChange={(e) => set('readMinutes', e.target.value)}
            />
            {slug === 'farmer-articles' && (
              <TextField
                label="Minimum reading time (seconds)"
                inputMode="numeric"
                value={f.minReadSeconds}
                onChange={(e) => set('minReadSeconds', e.target.value)}
                hint="Blank = the Farmer education setting; 0 = off"
              />
            )}
          </div>
        )}
        {cfg.app === 'FARMER' && (
          <LabeledSwitch
            label="Mandatory"
            checked={f.isMandatory}
            onChange={(v) => set('isMandatory', v)}
            hint="Farmers must complete it; the app reminds them while it is pending."
          />
        )}

        {cfg.app === 'DISTRIBUTOR' && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <Select
                label="Content language"
                required
                options={LANGS.map((l) => ({ value: l.code, label: l.label }))}
                value={f.language}
                onChange={(e) => set('language', e.target.value)}
              />
              <TextField label="Due date (optional)" type="date" value={f.dueDate} onChange={(e) => set('dueDate', e.target.value)} />
              {slug === 'distributor-articles' && (
                <TextField
                  label="Minimum reading time (seconds)"
                  inputMode="numeric"
                  value={f.minReadSeconds}
                  onChange={(e) => set('minReadSeconds', e.target.value)}
                  hint="Blank = word count ÷ reading speed setting"
                />
              )}
            </div>
            <AudienceFields value={f.audience} onChange={(v) => set('audience', v)} />
            {d?.audienceCount && (
              <p className="text-sm text-slate-600">
                Saved audience: <strong>{d.audienceCount.matched}</strong> distributor(s), {d.audienceCount.reachable} with an app login.
              </p>
            )}
          </>
        )}

        {(slug === 'knowledge-videos' || slug === 'knowledge-articles' || slug === 'faqs') && (
          <>
            <TextField
              label="Tags (comma-separated, optional)"
              value={f.tags}
              onChange={(e) => set('tags', e.target.value)}
              hint="Up to 10; used in app search"
            />
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">Crop tags (optional)</legend>
              <div className="flex max-h-28 flex-wrap gap-x-5 gap-y-1 overflow-y-auto">
                {(crops.data ?? []).map((c) => (
                  <Checkbox
                    key={c.id}
                    label={c.name}
                    checked={f.cropIds.includes(c.id)}
                    onChange={(e) => set('cropIds', e.target.checked ? [...f.cropIds, c.id] : f.cropIds.filter((x) => x !== c.id))}
                  />
                ))}
              </div>
            </fieldset>
            <LabeledSwitch label="Pin to top" checked={f.isPinned} onChange={(v) => set('isPinned', v)} />
          </>
        )}

        {slug === 'crop-guidance' && (
          <>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">Related products (optional)</legend>
              <div className="flex max-h-28 flex-wrap gap-x-5 gap-y-1 overflow-y-auto">
                {(products.data ?? []).map((p) => (
                  <Checkbox
                    key={p.id}
                    label={p.name}
                    checked={f.productIds.includes(p.id)}
                    onChange={(e) => set('productIds', e.target.checked ? [...f.productIds, p.id] : f.productIds.filter((x) => x !== p.id))}
                  />
                ))}
                {products.data && !products.data.length && <span className="text-sm text-slate-500">No products yet.</span>}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-1 text-sm font-medium text-slate-700">Related knowledge videos / articles (optional)</legend>
              <div className="flex max-h-28 flex-wrap gap-x-5 gap-y-1 overflow-y-auto">
                {(knowledge.data ?? []).map((k) => (
                  <Checkbox
                    key={k.id}
                    label={`${k.title.en} (${k.kind === 'KNOWLEDGE_VIDEO' ? 'video' : 'article'})`}
                    checked={f.relatedIds.includes(k.id)}
                    onChange={(e) => set('relatedIds', e.target.checked ? [...f.relatedIds, k.id] : f.relatedIds.filter((x) => x !== k.id))}
                  />
                ))}
                {knowledge.data && !knowledge.data.length && <span className="text-sm text-slate-500">No knowledge content yet.</span>}
              </div>
            </fieldset>
          </>
        )}
      </form>
    </Modal>
  );
}
