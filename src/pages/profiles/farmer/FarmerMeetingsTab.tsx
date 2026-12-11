import { useMemo, useState } from 'react';
import { farmerMeetingsApi, type FarmerMeeting, type MeetingType } from '@/api/meetings.api';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Pagination } from '@/components/common/Pagination';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { MeetingDetailModal } from '@/pages/meetings/MeetingDetailModal';
import {
  formatDuration,
  formatIstDate,
  formatIstDateTime,
  formatIstTime,
  MEETING_TYPE_LABEL,
  MEETING_TYPES,
  MeetingStatusBadge,
  MeetingTypeBadge,
  ZoomModeBadge,
} from '@/pages/meetings/meetingParts';

/**
 * Farmer record Meetings tab (?tab=meetings; Admin Panel §6.1, GET /farmers/:id/meetings): group and one-to-one
 * meetings that target this farmer, newest first, with the farmer's own join taps; rows open MeetingDetailModal
 * (meetings:view). Shown with farmers:view AND meetings:list. `version` changes reload the list (e.g. after
 * "Schedule one-to-one").
 */
export function FarmerMeetingsTab({ farmerId, version = 0 }: { farmerId: string; version?: number }) {
  const { can } = useCan();
  const canView = can('meetings:view');
  const [type, setType] = useState<MeetingType | ''>('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [openId, setOpenId] = useState<string | null>(null);

  const list = useAsync(
    () => farmerMeetingsApi.list(farmerId, { ...(type ? { type } : {}), page, limit }),
    [farmerId, type, page, limit, version],
  );
  const rows = list.data?.data ?? [];
  const meta = list.data?.meta;

  const columns = useMemo<Column<FarmerMeeting>[]>(
    () => [
      {
        key: 'title',
        header: 'Meeting',
        cell: (m) => (
          <div className="min-w-48">
            <p className="font-medium text-slate-900">{m.title}</p>
            <div className="mt-0.5 flex flex-wrap gap-1">
              <MeetingTypeBadge type={m.type} />
              <ZoomModeBadge mode={m.zoomMode} />
            </div>
          </div>
        ),
      },
      {
        key: 'when',
        header: 'Date / time (IST)',
        cell: (m) => (
          <div className="text-sm whitespace-nowrap">
            <p className="text-slate-800">{formatIstDate(m.startAt)}</p>
            <p className="text-xs text-slate-500">{formatIstTime(m.startAt)}</p>
          </div>
        ),
      },
      { key: 'duration', header: 'Duration', cell: (m) => <span className="whitespace-nowrap">{formatDuration(m.durationMinutes)}</span> },
      { key: 'status', header: 'Status', cell: (m) => <MeetingStatusBadge status={m.status} isToday={m.isToday} /> },
      {
        key: 'joins',
        header: 'Farmer’s joins',
        cell: (m) =>
          m.farmerJoins.attempts > 0 ? (
            <div className="text-sm whitespace-nowrap">
              <p className="text-slate-800">
                {m.farmerJoins.attempts} {m.farmerJoins.attempts === 1 ? 'tap' : 'taps'}
              </p>
              <p className="text-xs text-slate-500">Latest {formatIstDateTime(m.farmerJoins.lastJoinedAt)}</p>
            </div>
          ) : (
            <span className="text-sm text-slate-500">Not joined</span>
          ),
      },
      ...(canView
        ? [
            {
              key: 'open',
              header: <span className="sr-only">Actions</span>,
              cell: (m: FarmerMeeting) => (
                <Button variant="ghost" className="px-2 py-1" aria-label={`Open meeting ${m.title}`} onClick={() => setOpenId(m.id)}>
                  Open
                </Button>
              ),
            },
          ]
        : []),
    ],
    [canView],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <Select
          className="w-44"
          aria-label="Meeting type"
          placeholder="All types"
          options={MEETING_TYPES.map((t) => ({ value: t, label: MEETING_TYPE_LABEL[t] }))}
          value={type}
          onChange={(e) => {
            setType(e.target.value as MeetingType | '');
            setPage(1);
          }}
        />
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(m) => m.id}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        onRowClick={canView ? (m) => setOpenId(m.id) : undefined}
        rowClassName={(m) => (m.status === 'CANCELLED' ? 'text-slate-500' : undefined)}
        emptyTitle="No meetings"
        emptyText="Group and one-to-one meetings that include this farmer appear here."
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
      <MeetingDetailModal meetingId={openId} onClose={() => setOpenId(null)} onChanged={() => void list.reload()} />
    </div>
  );
}
