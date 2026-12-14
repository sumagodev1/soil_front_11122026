import { useMemo, useState } from 'react';
import { Award } from 'lucide-react';
import { recognitionsApi, type Recognition } from '@/api/officerOps.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { BAD_RANGE_MESSAGE, badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { useOpenParam } from '@/pages/support/ticketParts';
import { OfficerSelect } from './officerVisitParts';
import { OfficerCell } from './officerTaskParts';
import { RecognitionCategoryBadge } from './recognitionParts';
import { RecognitionDetailModal } from './RecognitionDetailModal';
import { RecognitionFormModal } from './RecognitionFormModal';
import { NO_RECOGNITION_ACCESS, RECOGNITION_CATEGORIES, RECOGNITION_CATEGORY_LABEL } from './visitParts';

/** Default list order: the most recently sent recognition first. */
const NEWEST_FIRST = { sortBy: 'sentAt', sortOrder: 'desc' } as const;
const FILTERS = ['category', 'officerId', 'from', 'to'] as const;

/**
 * Recognition (Admin Panel A15, /field/recognition, recognitions:list): Send Recognition (recognitions:create) and the
 * history of sent recognitions with recipients and read counts (newest first; never edited or deleted). Filters:
 * search, category, recognised officer, sent date. `?open=<recognitionId>` opens one (recognitions:view).
 */
export function RecognitionPage() {
  const { can } = useCan();
  const list = useListQuery<Recognition>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined) ? Promise.resolve({ data: [] }) : recognitionsApi.list(q, signal),
    defaultSort: NEWEST_FIRST,
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const officers = useAsync(() => recognitionsApi.officers(), []);
  const canView = can('recognitions:view');
  const { openId, setOpenId, close } = useOpenParam(canView, NO_RECOGNITION_ACCESS);
  const [sending, setSending] = useState(false);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  const columns = useMemo<Column<Recognition>[]>(() => {
    const cols: Column<Recognition>[] = [
      {
        key: 'sentAt',
        header: 'Sent',
        cell: (r) => (
          <div className="min-w-32 text-sm text-slate-600">
            <p className="whitespace-nowrap">{formatDateTime(r.sentAt)}</p>
            {r.sentBy && <p className="text-xs text-slate-500">{r.sentBy.name}</p>}
          </div>
        ),
      },
      { key: 'category', header: 'Category', cell: (r) => <RecognitionCategoryBadge category={r.category} /> },
      { key: 'officer', header: 'Recognised officer', cell: (r) => <OfficerCell officer={r.officer} /> },
      { key: 'period', header: 'Period', cell: (r) => <span className="text-sm">{r.period}</span> },
      {
        key: 'title',
        header: 'Title',
        cell: (r) => (
          <p className="line-clamp-2 max-w-64 font-medium text-slate-900" title={r.title}>
            {r.title}
          </p>
        ),
      },
      {
        key: 'recipients',
        header: 'Recipients',
        cell: (r) => (
          <div className="text-sm">
            <p className="tabular-nums">{r.recipientCount}</p>
            <p className="text-xs text-slate-500">{r.recipientsMode === 'ALL' ? 'All active' : 'Selected'}</p>
          </div>
        ),
      },
      {
        key: 'read',
        header: 'Read',
        className: 'text-right tabular-nums',
        headerClassName: 'text-right',
        cell: (r) => `${r.readCount} / ${r.recipientCount}`,
      },
    ];
    if (canView)
      cols.push({
        key: 'open',
        header: <span className="sr-only">Actions</span>,
        className: 'text-right',
        cell: (r) => (
          <Button
            type="button"
            variant="ghost"
            className="px-2 py-1"
            aria-label={`Open recognition ${r.title}`}
            onClick={() => setOpenId(r.id)}
          >
            Open
          </Button>
        ),
      });
    return cols;
  }, [canView, setOpenId]);

  return (
    <>
      <PageHeader
        title="Recognition"
        description="Recognise officers (Employee of the Month, Quarter or Year) with an announcement in the Officer App."
        actions={
          can('recognitions:create') && (
            <Button onClick={() => setSending(true)}>
              <Award className="size-4" /> Send Recognition
            </Button>
          )
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search title, officer name or code"
        />
        <Select
          className="w-52"
          aria-label="Category"
          placeholder="All categories"
          options={RECOGNITION_CATEGORIES.map((c) => ({ value: c, label: RECOGNITION_CATEGORY_LABEL[c] }))}
          value={f.category}
          onChange={(e) => setFilter({ category: e.target.value })}
        />
        <OfficerSelect
          officers={officers.data}
          value={f.officerId}
          label="Recognised officer"
          placeholder="All recognised officers"
          onChange={(officerId) => setFilter({ officerId })}
        />
        <DateRange label="Sent" from={f.from} to={f.to} onChange={(key, value) => setFilter({ [key]: value })} />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        onRowClick={canView ? (r) => setOpenId(r.id) : undefined}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No recognitions found' : 'No recognitions sent yet'}
        emptyText={
          rangeBad
            ? `Sent: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Use Send Recognition to recognise an officer.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <RecognitionDetailModal recognitionId={openId} onClose={close} />
      <RecognitionFormModal
        open={sending}
        onClose={() => setSending(false)}
        onSent={(r) => {
          setSending(false);
          // Page 1 in the default newest-first order, so the new recognition is the top row.
          setParams({ page: 1, ...NEWEST_FIRST });
          reload();
          if (canView) setOpenId(r.id);
        }}
      />
    </>
  );
}
