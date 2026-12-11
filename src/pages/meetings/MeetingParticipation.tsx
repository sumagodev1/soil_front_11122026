import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { meetingsApi, type MeetingApp, type ParticipationRow, type ParticipationStatus } from '@/api/meetings.api';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { downloadCsv } from '@/pages/schedules/scheduleParts';
import { formatIstDateTime, PARTICIPATION_LABEL } from './meetingParts';

const STATUSES: ParticipationStatus[] = ['JOINED', 'NOT_JOINED'];

export interface MeetingParticipationProps {
  meetingId: string;
  app: MeetingApp;
  /** Size of the audience snapshot (summary); omitted = the unfiltered row count. */
  targetCount?: number;
  /** Targets with at least one join attempt (summary). */
  joinedCount?: number;
  /** IST start date YYYY-MM-DD of the meeting, used in the export filename. */
  date?: string;
}

/**
 * Participation of a meeting (Admin Panel DA28, GET /meetings/:id/participation; meetings:view): every current
 * target with their join attempts, filters Joined / Not joined and search, Export CSV (meetings:export).
 * A join attempt only records the Join tap in the app, not real attendance.
 */
export function MeetingParticipation({ meetingId, app, targetCount, joinedCount, date }: MeetingParticipationProps) {
  const { can } = useCan();
  const [status, setStatus] = useState<ParticipationStatus | ''>('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [exporting, setExporting] = useState(false);

  const filters = useMemo(() => {
    const q: Record<string, string> = {};
    if (status) q.status = status;
    if (search) q.search = search;
    return q;
  }, [status, search]);

  const list = useAsync(() => meetingsApi.participation(meetingId, { ...filters, page, limit }), [meetingId, filters, page, limit]);
  const rows = list.data?.data ?? [];
  const meta = list.data?.meta;
  const filtered = !!status || !!search;
  const isDistributor = app === 'DISTRIBUTOR';
  const who = isDistributor ? 'distributors' : 'farmers';

  async function exportCsv() {
    setExporting(true);
    try {
      const text = await meetingsApi.exportParticipationCsv(meetingId, filters);
      // Same name as the server's Content-Disposition: meeting-participation-YYYYMMDD-<first 8 of id>.csv (IST start date).
      const day = date ? `${date.replace(/-/g, '')}-` : '';
      downloadCsv(text, `meeting-participation-${day}${meetingId.slice(0, 8)}.csv`);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(`Export failed: ${errorMessage(err)}`);
    } finally {
      setExporting(false);
    }
  }

  const columns = useMemo<Column<ParticipationRow>[]>(
    () => [
      {
        key: 'code',
        header: 'Code',
        cell: (r) => <span className="font-mono text-xs whitespace-nowrap text-slate-700">{r.profile.code}</span>,
      },
      { key: 'name', header: 'Name', cell: (r) => <span className="font-medium text-slate-900">{r.profile.name}</span> },
      { key: 'mobile', header: 'Mobile', cell: (r) => <span className="tabular-nums">{r.profile.mobile}</span> },
      ...(isDistributor
        ? [{ key: 'tier', header: 'Role', cell: (r: ParticipationRow) => r.profile.tier ?? <span className="text-slate-400">—</span> }]
        : []),
      {
        key: 'place',
        header: isDistributor ? 'Area' : 'Village',
        cell: (r) => (
          <span className="line-clamp-1 max-w-56 text-sm text-slate-600" title={r.profile.place}>
            {r.profile.place || '—'}
          </span>
        ),
      },
      {
        key: 'status',
        header: 'Status',
        cell: (r) =>
          r.status === 'JOINED' ? (
            <Badge tone="green">{PARTICIPATION_LABEL.JOINED}</Badge>
          ) : (
            <Badge>{PARTICIPATION_LABEL.NOT_JOINED}</Badge>
          ),
      },
      {
        key: 'first',
        header: 'First join',
        cell: (r) => <span className="whitespace-nowrap text-slate-600">{r.firstJoinedAt ? formatIstDateTime(r.firstJoinedAt) : '—'}</span>,
      },
      {
        key: 'latest',
        header: 'Latest join',
        cell: (r) => <span className="whitespace-nowrap text-slate-600">{r.lastJoinedAt ? formatIstDateTime(r.lastJoinedAt) : '—'}</span>,
      },
      { key: 'attempts', header: 'Join attempts', cell: (r) => <span className="tabular-nums">{r.attempts}</span> },
    ],
    [isDistributor],
  );

  const total = targetCount ?? (!filtered && meta ? meta.total : undefined);

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700" aria-live="polite">
        {total !== undefined ? (
          <>
            <strong>{total}</strong> {who} in the audience
            {joinedCount !== undefined && (
              <>
                {' · '}
                <strong>{joinedCount}</strong> tapped Join
              </>
            )}
          </>
        ) : (
          <span className="text-slate-500">Loading participation…</span>
        )}
      </p>
      <p className="text-xs text-slate-500">A join attempt only records that the person tapped Join; it does not confirm attendance.</p>

      <div className="flex flex-wrap items-end gap-2">
        <Select
          className="w-40"
          aria-label="Participation status"
          placeholder="Everyone"
          options={STATUSES.map((s) => ({ value: s, label: PARTICIPATION_LABEL[s] }))}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ParticipationStatus | '');
            setPage(1);
          }}
        />
        <SearchInput
          className="w-64"
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search name, mobile or code"
        />
        {can('meetings:export') && (
          <Button variant="secondary" className="ml-auto" loading={exporting} onClick={() => void exportCsv()}>
            <Download className="size-4" /> Export CSV
          </Button>
        )}
      </div>

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(r) => r.profile.id}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        emptyTitle={filtered ? 'No matching participants' : 'No participants'}
        emptyText={filtered ? 'Change the filters to see more people.' : `The ${who} this meeting targets appear here.`}
        footer={
          meta && meta.total > 0 ? (
            <Pagination
              meta={meta}
              onPageChange={setPage}
              onLimitChange={(l) => {
                setLimit(l);
                setPage(1);
              }}
            />
          ) : undefined
        }
      />
    </div>
  );
}
