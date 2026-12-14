import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  contentApi,
  duration,
  KIND_CONFIG,
  PROGRESS_LABEL,
  type ContentDetail,
  type ContentItem,
  type ContentSlug,
  type ProfileEducation,
  type ProgressRow,
  type ProgressStatus,
  type WorkflowAction,
} from '@/api/content.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { Pagination } from '@/components/common/Pagination';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { errorText } from './ContentParts';

const ACTION_TEXT: Record<WorkflowAction, { title: string; button: string; done: string }> = {
  submit_review: { title: 'Send for review', button: 'Send for review', done: 'Sent for review' },
  return_draft: { title: 'Return to draft', button: 'Return to draft', done: 'Returned to draft' },
  publish: { title: 'Publish', button: 'Publish', done: 'Published' },
  archive: { title: 'Archive', button: 'Archive', done: 'Archived' },
  unpublish: { title: 'Unpublish', button: 'Unpublish', done: 'Unpublished' },
  restore: { title: 'Restore as draft', button: 'Restore', done: 'Restored as a draft' },
};

/** One workflow step, with its note and, for a replacement of live educational content, the redo choice. */
export function WorkflowModal({
  slug,
  item,
  action,
  onClose,
  onDone,
}: {
  slug: ContentSlug;
  item: ContentItem | null;
  action: WorkflowAction | null;
  onClose: () => void;
  onDone: (i: ContentDetail) => void;
}) {
  const cfg = KIND_CONFIG[slug];
  const [note, setNote] = useState('');
  const [redo, setRedo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setNote('');
    setRedo('');
    setError(null);
  }, [item, action]);
  if (!item || !action) return null;
  const t = ACTION_TEXT[action];
  const askRedo = action === 'publish' && !!cfg.app && item.liveVersion !== null;
  const needsNote = action === 'return_draft';

  async function go() {
    if (askRedo && !redo)
      return setError(cfg.app === 'FARMER' ? 'Choose whether farmers must complete it again' : 'Choose what happens to completions');
    if (needsNote && note.trim().length < 5) return setError('Say what to change (at least 5 characters)');
    setBusy(true);
    setError(null);
    try {
      const r = await contentApi.workflow(slug, item!.id, {
        action: action!,
        // Refused (409) if someone changed the item after this list was loaded.
        expectedUpdatedAt: item!.updatedAt,
        ...(askRedo ? { requireRedo: redo === 'yes' } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success(t.done);
      onDone(r);
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      busy={busy}
      size="md"
      title={`${t.title}: ${item.title.en ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant={action === 'archive' || action === 'unpublish' ? 'danger' : 'primary'} onClick={go} loading={busy}>
            {t.button}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        {error && <Alert tone="error">{error}</Alert>}
        {action === 'publish' && (
          <p className="text-slate-600">
            {item.liveVersion === null
              ? 'It appears in the app as version 1.'
              : `It replaces version ${item.liveVersion} in the app. Version ${item.liveVersion} is kept in the history.`}
          </p>
        )}
        {(action === 'archive' || action === 'unpublish') && (
          <p className="text-slate-600">
            It is removed from the app{cfg.app ? ' and from pending counts' : ''}. Its history and progress are kept; you can restore it as
            a draft later.
          </p>
        )}
        {askRedo && (
          <Select
            label={cfg.app === 'FARMER' ? 'Farmers who completed the earlier version' : 'Distributors who completed the earlier version'}
            required
            placeholder="Choose"
            options={
              cfg.app === 'FARMER'
                ? [
                    { value: 'no', label: 'Keep their completion (small change)' },
                    { value: 'yes', label: `Must ${cfg.media === 'VIDEO' ? 'watch' : 'read'} it again (replaced / major update)` },
                  ]
                : [
                    { value: 'no', label: 'Keep their completion' },
                    { value: 'yes', label: 'Reassign: they must complete it again' },
                  ]
            }
            value={redo}
            onChange={(e) => setRedo(e.target.value)}
          />
        )}
        {(needsNote || action === 'submit_review' || action === 'archive' || action === 'unpublish') && (
          <TextArea
            label={needsNote ? 'What should be changed' : 'Note (optional)'}
            required={needsNote}
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
          />
        )}
      </div>
    </Modal>
  );
}

/** Published versions of an item, each viewable as it was published. */
export function VersionsModal({ slug, item, onClose }: { slug: ContentSlug; item: ContentItem | null; onClose: () => void }) {
  const detail = useAsync(() => contentApi.get(slug, item!.id), [slug, item?.id], !!item);
  const [shown, setShown] = useState<number | null>(null);
  const version = useAsync(() => contentApi.version(slug, item!.id, shown!), [slug, item?.id, shown], !!item && shown !== null);
  useEffect(() => setShown(null), [item]);
  // Only the snapshot of the version (and item) shown now: a late answer for an earlier one is ignored.
  const snap = version.data && version.data.contentId === item?.id && version.data.version === shown ? version.data.snapshot : undefined;
  return (
    <Modal open={!!item} onClose={onClose} size="lg" title={`Versions: ${item?.title.en ?? ''}`}>
      {detail.error && <Alert tone="error">{detail.error}</Alert>}
      <ul className="divide-y divide-slate-100 text-sm">
        {(detail.data?.versions ?? []).map((v) => (
          <li key={v.version} className="flex flex-wrap items-center gap-3 py-2">
            <span className="font-semibold text-slate-900">Version {v.version}</span>
            {v.version === detail.data?.liveVersion && detail.data.isLive && <Badge tone="green">Live</Badge>}
            {v.requireRedo && <Badge tone="amber">Completion required again</Badge>}
            <span className="text-slate-600">
              {formatDateTime(v.publishedAt)}
              {v.publishedBy ? ` · ${v.publishedBy}` : ''}
            </span>
            <Button variant="ghost" className="ml-auto" onClick={() => setShown(v.version)}>
              View
            </Button>
          </li>
        ))}
        {detail.data && !detail.data.versions.length && <li className="py-2 text-slate-500">Not published yet.</li>}
      </ul>
      {snap && (
        <div className="mt-4 space-y-2 rounded-xl border border-slate-200 p-4 text-sm">
          <p className="font-semibold text-slate-900">
            Version {shown}: {snap.title?.en}
          </p>
          {snap.body?.en && <p className="max-h-64 overflow-auto whitespace-pre-line text-slate-700">{snap.body.en}</p>}
        </div>
      )}
    </Modal>
  );
}

const STATUS_TONE: Record<ProgressStatus, 'gray' | 'blue' | 'amber' | 'green'> = {
  NOT_STARTED: 'gray',
  IN_PROGRESS: 'blue',
  SUMMARY_NOTE_PENDING: 'amber',
  COMPLETED: 'green',
};

/** Who must complete an educational item and how far each person got; exports to CSV. */
export function ProgressModal({ slug, item, onClose }: { slug: ContentSlug; item: ContentItem | null; onClose: () => void }) {
  const cfg = KIND_CONFIG[slug];
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [exporting, setExporting] = useState(false);
  const { can } = useCan();
  useEffect(() => {
    setPage(1);
    setSearch('');
    setStatus('');
  }, [item]);
  const data = useAsync(
    () => contentApi.progress(slug, item!.id, { page, limit, ...(search ? { search } : {}), ...(status ? { status } : {}) }),
    [slug, item?.id, page, limit, search, status],
    !!item,
  );
  const video = cfg.media === 'VIDEO';
  const s = data.data?.summary;
  const columns: Column<ProgressRow>[] = [
    {
      key: 'who',
      header: cfg.app === 'FARMER' ? 'Farmer' : 'Distributor',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-900">{r.name}</p>
          <p className="text-xs text-slate-500">
            <span className="font-mono">{r.code}</span> · {r.mobile}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          <Badge tone={STATUS_TONE[r.status]}>{PROGRESS_LABEL[r.status]}</Badge>
          {r.isOverdue && <Badge tone="red">Overdue</Badge>}
        </div>
      ),
    },
    video
      ? {
          key: 'watch',
          header: 'Watched',
          cell: (r) => (
            <span className="text-sm tabular-nums">
              {r.watchedPercent}% · at {duration(r.lastPositionSec)} · {r.sessions} session(s) · {r.skips} skip(s)
            </span>
          ),
        }
      : {
          key: 'read',
          header: 'Reading',
          cell: (r) => (
            <span className="text-sm tabular-nums">
              Opened {r.openedCount}× · {r.maxScrollPercent}% scrolled · {Math.round(r.timeSpentSec / 60)} min
            </span>
          ),
        },
    { key: 'done', header: 'Completed', cell: (r) => (r.completedAt ? formatDateTime(r.completedAt) : '—') },
    ...(cfg.app === 'DISTRIBUTOR' && video
      ? [
          {
            key: 'note',
            header: 'Summary note',
            cell: (r: ProgressRow) => <span className="line-clamp-2 text-sm">{r.summaryNote ?? '—'}</span>,
          },
        ]
      : []),
  ];
  return (
    <Modal open={!!item} onClose={onClose} size="xl" title={`Progress: ${item?.title.en ?? ''}`}>
      {data.error && <Alert tone="error">{data.error}</Alert>}
      {data.data && !data.data.published && <Alert tone="warning">Not published yet: nobody has to complete it.</Alert>}
      {s && data.data?.published && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ['Must complete', s.total],
            ['Completed', s.completed],
            ['In progress', s.inProgress + s.summaryNotePending],
            ['Not started', s.notStarted],
            ['Overdue', s.overdue],
          ].map(([label, n]) => (
            <div key={label} className="rounded-xl border border-slate-200 p-3">
              <p className="text-xs text-slate-500">{label}</p>
              <p className="text-xl font-semibold text-slate-900 tabular-nums">{n}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-64"
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search name, code or mobile"
        />
        <Select
          className="w-52"
          placeholder="All statuses"
          options={[
            ...(Object.keys(PROGRESS_LABEL) as ProgressStatus[])
              .filter((k) => k !== 'SUMMARY_NOTE_PENDING' || (video && cfg.app === 'DISTRIBUTOR'))
              .map((k) => ({ value: k, label: PROGRESS_LABEL[k] })),
            { value: 'OVERDUE', label: 'Overdue' },
          ]}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
        />
        {can(`${cfg.module}:export`) && (
          <Button
            variant="secondary"
            className="ml-auto"
            loading={exporting}
            disabled={!data.data?.published}
            onClick={async () => {
              setExporting(true);
              try {
                await contentApi.exportProgress(slug, item!.id);
              } catch (err) {
                toast.error(errorText(err));
              } finally {
                setExporting(false);
              }
            }}
          >
            <Download className="size-4" /> Export CSV
          </Button>
        )}
      </div>
      <DataTable
        columns={columns}
        rows={data.data?.items ?? []}
        rowKey={(r) => r.userId}
        loading={data.loading}
        emptyTitle="Nobody here"
        emptyText={search || status ? 'Try a different search or filter.' : 'Nobody has to complete this item yet.'}
        footer={
          data.data?.meta && (
            <Pagination
              meta={data.data.meta}
              onPageChange={setPage}
              onLimitChange={(n) => {
                setLimit(n);
                setPage(1);
              }}
            />
          )
        }
      />
    </Modal>
  );
}

/** One farmer's or distributor's education: every live item they must complete and how far they got. */
export function EducationModal({
  app,
  profile,
  onClose,
}: {
  app: 'farmer' | 'distributor';
  profile: { id: string; name: string } | null;
  onClose: () => void;
}) {
  const data = useAsync(() => contentApi.forProfile(app, profile!.id), [app, profile?.id], !!profile);
  type Row = ProfileEducation['items'][number];
  const columns: Column<Row>[] = [
    {
      key: 'title',
      header: 'Content',
      cell: (r) => (
        <div>
          <p className="font-medium text-slate-800">{r.title.en}</p>
          <p className="text-xs text-slate-500">{r.kind.endsWith('VIDEO') ? 'Video' : 'Article'}</p>
        </div>
      ),
    },
    { key: 'due', header: 'Due', cell: (r) => r.dueDate ?? '—' },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone={STATUS_TONE[r.status]}>{PROGRESS_LABEL[r.status]}</Badge>
          {r.isOverdue && <Badge tone="red">Overdue</Badge>}
        </div>
      ),
    },
    {
      key: 'progress',
      header: 'Progress',
      cell: (r) => (r.kind.endsWith('VIDEO') ? `${r.watchedPercent}% watched` : `Opened ${r.openedCount} time(s)`),
    },
    { key: 'done', header: 'Completed', cell: (r) => (r.completedAt ? formatDateTime(r.completedAt) : '—') },
  ];
  const items = data.data?.items ?? [];
  const done = items.filter((i) => i.status === 'COMPLETED').length;
  return (
    <Modal open={!!profile} onClose={onClose} size="xl" title={`Education: ${profile?.name ?? ''}`}>
      {data.error && <Alert tone="error">{data.error}</Alert>}
      {data.data && !data.data.hasLogin && (
        <Alert tone="info">No app login is linked, so nothing is tracked yet. These are the items they will have to complete.</Alert>
      )}
      {data.data && items.length > 0 && (
        <p className="mb-2 text-sm text-slate-600">
          <strong>{done}</strong> of <strong>{items.length}</strong> completed
          {items.some((i) => i.isOverdue) && <>, {items.filter((i) => i.isOverdue).length} overdue</>}.
        </p>
      )}
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(r) => r.contentId}
        loading={data.loading}
        emptyTitle="Nothing to complete"
        emptyText={`No live ${app === 'farmer' ? 'farmer education' : 'distributor learning'} content applies to them.`}
      />
    </Modal>
  );
}
