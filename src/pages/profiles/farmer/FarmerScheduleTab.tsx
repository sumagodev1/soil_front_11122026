import { useMemo, useState } from 'react';
import { Camera, MessageSquare } from 'lucide-react';
import { farmerScheduleApi, type ActivityStatus, type ScheduleActivityItem } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Checkbox } from '@/components/common/Checkbox';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { ActivityDetailModal } from '@/pages/schedules/ActivityDetailModal';
import { Section } from '../BusinessProfileParts';
import { ACTIVITY_STATUS, ActivityStatusBadges, formatDay } from './farmerParts';

const STATUSES: ActivityStatus[] = ['UPCOMING', 'DUE_TODAY', 'COMPLETED', 'MISSED'];

type Group = { key: string; plantation: ScheduleActivityItem['plantation']; rows: ScheduleActivityItem[]; current: boolean };

/** Rows (by due date) grouped by plantation, in the order each plantation first appears. */
function byPlantation(rows: ScheduleActivityItem[]): Group[] {
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const g = groups.get(r.plantation.id);
    if (!g) groups.set(r.plantation.id, { key: r.plantation.id, plantation: r.plantation, rows: [r], current: !r.superseded });
    else {
      g.rows.push(r);
      // Replaced rows carry the crop they belonged to: head the group with the current crop.
      if (!g.current && !r.superseded) Object.assign(g, { plantation: r.plantation, current: true });
    }
  }
  return [...groups.values()];
}

/**
 * Schedule tab (Admin Panel §6.1, GET /farmers/:id/schedule, farmers:view): every activity of the
 * farmer's plantations with its status (Upcoming / Due today / Completed / Missed / Missed before
 * registration). A row opens the activity (form answers, proof photos, follow-up remarks). Activities
 * replaced by a crop correction are hidden unless asked for, and shown greyed.
 */
export function FarmerScheduleTab({ farmerId }: { farmerId: string }) {
  const [status, setStatus] = useState<ActivityStatus | ''>('');
  const [includeSuperseded, setIncludeSuperseded] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const list = useAsync(
    () =>
      farmerScheduleApi.schedule(farmerId, {
        ...(status ? { status } : {}),
        ...(includeSuperseded ? { includeSuperseded: true } : {}),
      }),
    [farmerId, status, includeSuperseded],
  );
  const groups = useMemo(() => byPlantation(list.data ?? []), [list.data]);
  const filtered = !!status || includeSuperseded;

  const columns = useMemo<Column<ScheduleActivityItem>[]>(
    () => [
      {
        key: 'day',
        header: 'Day',
        className: 'w-16 tabular-nums text-slate-500',
        cell: (a) => a.dayOffset,
      },
      {
        key: 'title',
        header: 'Activity',
        cell: (a) => (
          <span className="flex flex-wrap items-center gap-1.5">
            <button type="button" className="text-left font-medium text-slate-900 hover:underline" onClick={() => setOpenId(a.id)}>
              {a.title}
            </button>
            {a.photoRequired && <Camera className="size-3.5 text-slate-400" aria-label="Photo required" />}
          </span>
        ),
      },
      {
        key: 'due',
        header: 'Due',
        className: 'whitespace-nowrap',
        cell: (a) => (
          <>
            {formatDay(a.dueDate)}
            {a.windowEndDate !== a.dueDate && <span className="block text-xs text-slate-500">until {formatDay(a.windowEndDate)}</span>}
          </>
        ),
      },
      { key: 'status', header: 'Status', cell: (a) => <ActivityStatusBadges item={a} /> },
      {
        key: 'done',
        header: 'Completed / missed',
        className: 'whitespace-nowrap text-slate-600',
        cell: (a) =>
          a.completedAt ? (
            formatDateTime(a.completedAt)
          ) : a.missedOn ? (
            `Missed on ${formatDay(a.missedOn)}`
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'remarks',
        header: 'Remarks',
        className: 'w-20',
        cell: (a) =>
          a.remarkCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-slate-600" title={`${a.remarkCount} follow-up remarks`}>
              <MessageSquare className="size-3.5" aria-hidden /> {a.remarkCount}
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
    ],
    [],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4">
        <Select
          className="w-44"
          aria-label="Status"
          placeholder="All statuses"
          value={status}
          onChange={(e) => setStatus(e.target.value as ActivityStatus | '')}
          options={STATUSES.map((s) => ({ value: s, label: ACTIVITY_STATUS[s].label }))}
        />
        <Checkbox
          label="Show replaced activities"
          description="Activities of a crop replaced by a correction (history; never counted)"
          checked={includeSuperseded}
          onChange={(e) => setIncludeSuperseded(e.target.checked)}
        />
        {list.loading && list.data && <Spinner className="size-4" />}
      </div>

      {list.error && <Alert tone="error">{list.error}</Alert>}
      {!list.data && !list.error && <Spinner />}
      {list.data &&
        (groups.length === 0 ? (
          <p className="text-sm text-slate-500">
            {filtered ? 'No activities match the filter.' : 'No schedule yet. Activities appear when the farmer registers a plantation.'}
          </p>
        ) : (
          groups.map((g) => {
            const p = g.plantation;
            const name = `${p.crop.name}${p.variety ? ` · ${p.variety}` : ''}`;
            return (
              <Section key={g.key} title={`${name} on ${p.farm.name}`}>
                <p className="-mt-2 mb-3 flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
                  Planted {formatDay(p.plantationDate)}
                  {p.status === 'HARVESTED' && <Badge>Harvested</Badge>}
                </p>
                <DataTable<ScheduleActivityItem>
                  columns={columns}
                  rows={g.rows}
                  rowKey={(a) => a.id}
                  loading={list.loading}
                  rowClassName={(a) => (a.superseded ? 'bg-slate-50 text-slate-400 opacity-60' : undefined)}
                  onRowClick={(a) => setOpenId(a.id)}
                />
              </Section>
            );
          })
        ))}

      <ActivityDetailModal activityId={openId} farmerId={farmerId} onClose={() => setOpenId(null)} onChanged={() => void list.reload()} />
    </div>
  );
}
