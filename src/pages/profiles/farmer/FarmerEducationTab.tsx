import { contentApi, PROGRESS_LABEL, type ProfileEducation, type ProgressStatus } from '@/api/content.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/common/DataTable';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';

const STATUS_TONE: Record<ProgressStatus, BadgeTone> = {
  NOT_STARTED: 'gray',
  IN_PROGRESS: 'blue',
  SUMMARY_NOTE_PENDING: 'amber',
  COMPLETED: 'green',
};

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

/** Education tab: every live farmer education item and how far this farmer got (step 11 progress). */
export function FarmerEducationTab({ farmerId }: { farmerId: string }) {
  const data = useAsync(() => contentApi.forProfile('farmer', farmerId), [farmerId]);
  const items = data.data?.items ?? [];
  const done = items.filter((i) => i.status === 'COMPLETED').length;
  const overdue = items.filter((i) => i.isOverdue).length;
  return (
    <div className="space-y-3">
      {data.error && <Alert tone="error">{data.error}</Alert>}
      {data.data && !data.data.hasLogin && (
        <Alert tone="info">No app login is linked, so nothing is tracked yet. These are the items they will have to complete.</Alert>
      )}
      {data.data && items.length > 0 && (
        <p className="text-sm text-slate-600">
          <strong>{done}</strong> of <strong>{items.length}</strong> completed
          {overdue > 0 && <>, {overdue} overdue</>}.
        </p>
      )}
      <DataTable
        columns={columns}
        rows={items}
        rowKey={(r) => r.contentId}
        loading={data.loading}
        emptyTitle="Nothing to complete"
        emptyText="No live farmer education content applies to them."
      />
    </div>
  );
}
