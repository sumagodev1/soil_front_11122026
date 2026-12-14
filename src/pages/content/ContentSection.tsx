import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Archive, ArrowDown, ArrowUp, BarChart3, CheckCircle2, History, Pencil, Pin, Plus, RotateCcw, Send, Undo2 } from 'lucide-react';
import {
  BANNER_SCREENS,
  contentApi,
  duration,
  KIND_CONFIG,
  STATUS_LABEL,
  TECH_SECTIONS,
  type ContentItem,
  type ContentSlug,
  type ContentStatus,
  type WorkflowAction,
} from '@/api/content.api';
import { cropsApi } from '@/api/crops.api';
import { mastersApi } from '@/api/masters.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { ContentEditorModal } from './ContentEditorModal';
import { ProgressModal, VersionsModal, WorkflowModal } from './ContentDialogs';
import { errorText } from './ContentParts';

const STATUS_TONE: Record<ContentStatus, 'gray' | 'blue' | 'green' | 'red'> = {
  DRAFT: 'gray',
  IN_REVIEW: 'blue',
  PUBLISHED: 'green',
  ARCHIVED: 'red',
};
const FILTERS = ['status', 'live', 'cropId', 'section'] as const;
const LANG_NAME: Record<string, string> = { en: 'English', mr: 'Marathi', hi: 'Hindi' };

/**
 * A content section page: tabs for its kinds (e.g. Videos / Articles), a list with the workflow
 * (Draft → In Review → Published → Archived), versions and, for educational content, progress.
 */
export function ContentSectionPage({
  title,
  description,
  tabs,
}: {
  title: string;
  description: string;
  tabs: { slug: ContentSlug; label: string }[];
}) {
  const [params, setParams] = useSearchParams();
  const slug = (tabs.find((t) => t.slug === params.get('tab'))?.slug ?? tabs[0]!.slug) as ContentSlug;
  const { can } = useCan();
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        title={title}
        description={description}
        actions={
          can(`${KIND_CONFIG[slug].module}:create`) && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" /> New {KIND_CONFIG[slug].label}
            </Button>
          )
        }
      />
      <Tabs
        items={tabs.map((t) => ({ value: t.slug, label: t.label }))}
        value={slug}
        onChange={(v) => setParams({ tab: v }, { replace: true })}
      />
      <ContentList key={slug} slug={slug} creating={creating} onCreatingDone={() => setCreating(false)} />
    </>
  );
}

function ContentList({ slug, creating, onCreatingDone }: { slug: ContentSlug; creating: boolean; onCreatingDone: () => void }) {
  const cfg = KIND_CONFIG[slug];
  const { can } = useCan();
  const edit = can(`${cfg.module}:edit`);
  const approve = can(`${cfg.module}:approve`);
  const view = can(`${cfg.module}:view`);
  const list = useListQuery<ContentItem>({
    fetcher: (q, signal) => contentApi.list(slug, q, signal),
    // Newest first; the Order column (sortBy=sequence asc) shows the app order, where items can be moved.
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
    syncUrl: false,
  });
  const { params, setParams, reload, updateRow } = list;
  const needsCrops = slug === 'crop-guidance' || slug === 'knowledge-videos' || slug === 'knowledge-articles' || slug === 'faqs';
  const crops = useAsync(() => cropsApi.list(), [], needsCrops);
  const categories = useAsync(() => mastersApi.list('guidance_category'), [], slug === 'crop-guidance');
  const [editing, setEditing] = useState<ContentItem | null>(null);
  const [flow, setFlow] = useState<{ item: ContentItem; action: WorkflowAction } | null>(null);
  const [versions, setVersions] = useState<ContentItem | null>(null);
  const [progress, setProgress] = useState<ContentItem | null>(null);
  const ordered = params.sortBy === 'sequence' && params.sortOrder === 'asc' && !list.hasFilters() && !params.search;

  /** One place up or down in the whole section's order (the server renumbers the section; it changes the live list at once). */
  async function move(item: ContentItem, dir: -1 | 1) {
    try {
      await contentApi.move(slug, item.id, dir < 0 ? 'up' : 'down');
      reload();
    } catch (err) {
      toast.error(errorText(err));
    }
  }

  const cropName = (id: string | null) => crops.data?.find((c) => c.id === id)?.name ?? '';
  const columns = useMemo<Column<ContentItem>[]>(
    () => [
      {
        key: 'order',
        header: 'Order',
        sortKey: 'sequence',
        className: 'w-16',
        cell: (r: ContentItem) =>
          ordered && approve ? (
            <div className="flex gap-0.5">
              <Button variant="ghost" className="px-1" aria-label={`Move ${r.title.en} up`} onClick={() => move(r, -1)}>
                <ArrowUp className="size-4" />
              </Button>
              <Button variant="ghost" className="px-1" aria-label={`Move ${r.title.en} down`} onClick={() => move(r, 1)}>
                <ArrowDown className="size-4" />
              </Button>
            </div>
          ) : (
            <span className="text-sm text-slate-500 tabular-nums">{r.sequence}</span>
          ),
      },
      {
        key: 'title',
        header: slug === 'faqs' ? 'Question' : 'Title',
        cell: (r) => (
          <div className="min-w-56">
            <p className="font-medium text-slate-900">
              {r.isPinned && <Pin className="mr-1 inline size-3.5 text-accent-600" aria-label="Pinned" />}
              {r.title.en}
            </p>
            {(r.title.mr || r.title.hi) && <p className="text-xs text-slate-500">{[r.title.mr, r.title.hi].filter(Boolean).join(' · ')}</p>}
            <p className="mt-0.5 text-xs text-slate-500">{details(slug, r, cropName, categories.data ?? [])}</p>
          </div>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (r) => (
          <div className="flex flex-col items-start gap-1">
            <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
            {r.isLive ? (
              <Badge tone="green">Live v{r.liveVersion}</Badge>
            ) : (
              r.liveVersion !== null && r.status !== 'ARCHIVED' && <Badge tone="gray">Not live</Badge>
            )}
            {r.isLive && r.hasChanges && <Badge tone="amber">Changes not published</Badge>}
            {r.bannerState && (
              <Badge tone={r.bannerState === 'RUNNING' ? 'green' : r.bannerState === 'SCHEDULED' ? 'blue' : 'gray'}>
                {r.bannerState === 'RUNNING' ? 'Showing now' : r.bannerState === 'SCHEDULED' ? 'Scheduled' : 'Ended'}
              </Badge>
            )}
            {r.isOverdue && <Badge tone="red">Due date passed</Badge>}
            {r.status === 'DRAFT' && r.reviewNote && (
              <span className="max-w-48 text-xs text-amber-700" title={r.reviewNote}>
                Returned: {r.reviewNote}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'updated',
        header: 'Updated',
        sortKey: 'updatedAt',
        cell: (r) => <span className="text-sm text-slate-600">{new Date(r.updatedAt).toLocaleDateString()}</span>,
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (r) => (
          <RowActions
            label={`Actions for ${r.title.en}`}
            actions={[
              { label: 'Edit', icon: Pencil, hidden: !edit || r.status === 'ARCHIVED', onClick: () => setEditing(r) },
              {
                label: 'Send for review',
                icon: Send,
                hidden: !edit || r.status !== 'DRAFT',
                onClick: () => setFlow({ item: r, action: 'submit_review' }),
              },
              {
                label: 'Return to draft',
                icon: Undo2,
                hidden: !approve || r.status !== 'IN_REVIEW',
                onClick: () => setFlow({ item: r, action: 'return_draft' }),
              },
              {
                label: 'Publish',
                icon: CheckCircle2,
                hidden: !approve || (r.status !== 'DRAFT' && r.status !== 'IN_REVIEW'),
                onClick: () => setFlow({ item: r, action: 'publish' }),
              },
              { label: 'Progress', icon: BarChart3, hidden: !view || !cfg.app || r.liveVersion === null, onClick: () => setProgress(r) },
              { label: 'Versions', icon: History, hidden: !view || r.liveVersion === null, onClick: () => setVersions(r) },
              {
                label: cfg.app === 'DISTRIBUTOR' ? 'Unpublish' : 'Archive',
                icon: Archive,
                danger: true,
                hidden: !approve || r.status === 'ARCHIVED',
                onClick: () => setFlow({ item: r, action: cfg.app === 'DISTRIBUTOR' ? 'unpublish' : 'archive' }),
              },
              {
                label: 'Restore as draft',
                icon: RotateCcw,
                hidden: !approve || r.status !== 'ARCHIVED',
                onClick: () => setFlow({ item: r, action: 'restore' }),
              },
            ]}
          />
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slug, ordered, edit, approve, view, crops.data, categories.data, list.rows],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search title or tag"
        />
        <Select
          className="w-40"
          placeholder="All statuses"
          options={(Object.keys(STATUS_LABEL) as ContentStatus[]).map((s) => ({ value: s, label: STATUS_LABEL[s] }))}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <Select
          className="w-40"
          placeholder="Live or not"
          options={[
            { value: 'true', label: 'Live in the app' },
            { value: 'false', label: 'Not live' },
          ]}
          value={params.filters.live}
          onChange={(e) => setParams({ filters: { live: e.target.value } })}
        />
        {needsCrops && (
          <Select
            searchable
            className="w-44"
            placeholder="All crops"
            options={(crops.data ?? []).map((c) => ({ value: c.id, label: c.name }))}
            value={params.filters.cropId}
            onChange={(e) => setParams({ filters: { cropId: e.target.value } })}
          />
        )}
        {slug === 'technology' && (
          <Select
            className="w-40"
            placeholder="All cards"
            options={TECH_SECTIONS.map((s) => ({ value: s.value, label: s.label }))}
            value={params.filters.section}
            onChange={(e) => setParams({ filters: { section: e.target.value } })}
          />
        )}
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        emptyTitle={`No ${cfg.label === 'FAQ' ? 'FAQs' : `${cfg.label}s`} found`}
        emptyText={list.hasFilters() || params.search ? 'Try a different search or filter.' : 'Create the first one.'}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <ContentEditorModal
        slug={slug}
        item={creating ? 'new' : editing}
        onClose={() => {
          setEditing(null);
          onCreatingDone();
        }}
        onSaved={(i) => {
          if (!creating) return updateRow((x) => x.id === i.id, i);
          // A new item is the newest: back to page 1, where it is on top.
          setParams({ page: 1 });
          reload();
        }}
      />
      <WorkflowModal
        slug={slug}
        item={flow?.item ?? null}
        action={flow?.action ?? null}
        onClose={() => setFlow(null)}
        onDone={(i) => {
          updateRow((x) => x.id === i.id, i);
          if (flow?.action === 'publish') reload();
        }}
      />
      <VersionsModal slug={slug} item={versions} onClose={() => setVersions(null)} />
      <ProgressModal slug={slug} item={progress} onClose={() => setProgress(null)} />
    </>
  );
}

/** One line of kind-specific facts under the title. */
function details(slug: ContentSlug, r: ContentItem, cropName: (id: string | null) => string, categories: { id: string; name: string }[]) {
  const bits: string[] = [];
  if (r.durationSec && KIND_CONFIG[slug].media === 'VIDEO') bits.push(duration(r.durationSec));
  if (KIND_CONFIG[slug].media === 'ARTICLE') {
    bits.push(`${r.wordCount} words`);
    if (r.effectiveMinReadSeconds) bits.push(`min ${r.effectiveMinReadSeconds} s reading`);
  }
  if (KIND_CONFIG[slug].app === 'FARMER') bits.push(r.isMandatory ? 'Mandatory' : 'Optional');
  if (KIND_CONFIG[slug].app === 'DISTRIBUTOR') {
    if (r.language) bits.push(LANG_NAME[r.language] ?? r.language);
    bits.push(
      r.audience?.mode === 'ALL' ? 'All distributors' : r.audience?.mode === 'FILTERED' ? 'By role / area' : 'Selected distributors',
    );
    if (r.dueDate) bits.push(`due ${r.dueDate}`);
  }
  if (r.tags.length) bits.push(r.tags.map((t) => `#${t}`).join(' '));
  if (r.cropIds.length) bits.push(r.cropIds.map(cropName).filter(Boolean).join(', '));
  if (slug === 'technology' && r.section) bits.push(TECH_SECTIONS.find((s) => s.value === r.section)?.label ?? r.section);
  if (slug === 'crop-guidance')
    bits.push([cropName(r.cropId), categories.find((c) => c.id === r.categoryId)?.name].filter(Boolean).join(' · '));
  if (slug === 'banners') {
    bits.push(`${r.startDate} → ${r.endDate ?? 'no end'}`);
    bits.push(`opens ${BANNER_SCREENS.find((s) => s.value === r.linkScreen)?.label ?? 'nothing'}`);
  }
  return bits.filter(Boolean).join(' · ');
}
