import { useMemo } from 'react';
import { Link } from 'react-router';
import { CONTACT_ACTION_LABEL, farmerRankingApi, type FarmerUsage, type UsageSession } from '@/api/monitoring.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { formatDuration } from '@/pages/monitoring/rankingParts';
import { Section } from '@/pages/profiles/BusinessProfileParts';
import { Stat } from './farmerParts';

/** Props are FIXED by the step 19 contract: FE-1 owns this file, FE-2 renders it from FarmerDetailPage. */
export interface FarmerUsageTabProps {
  farmerId: string;
}

type Contact = FarmerUsage['contacts'][number];

/** "A visit starts when …": the counting rules from Settings → Ranking. */
function rulesNote(r: FarmerUsage['rules']) {
  return `A visit starts when the app is opened, or when it returns after ${r.newVisitGapMinutes} minutes away. Sessions shorter than ${r.minSessionSeconds} seconds are not counted as a visit, and each session counts at most ${r.sessionCapMinutes} minutes. Sessions are counted with the settings in force when they reached the server.`;
}

/**
 * Usage tab of the farmer record (Admin Panel §6.1 / §6.9, GET /farmers/:id/usage; farmers:view and farmer_ranking:list):
 * all-time and last-30-days totals, the counting rules, the newest 50 app sessions (counted or not) and the newest 50
 * Distributor contact taps (Call / WhatsApp / Directions from the Distributor Locator). Never shown to the farmer.
 */
export function FarmerUsageTab({ farmerId }: FarmerUsageTabProps) {
  const { can } = useCan();
  const usage = useAsync(() => farmerRankingApi.usage(farmerId), [farmerId]);
  const u = usage.data;
  const minSec = u?.rules.minSessionSeconds;
  const linkDistributors = can('distributors:list');

  const sessionColumns = useMemo<Column<UsageSession>[]>(
    () => [
      { key: 'startedAt', header: 'Started', cell: (s) => <span className="whitespace-nowrap">{formatDateTime(s.startedAt)}</span> },
      { key: 'endedAt', header: 'Ended', cell: (s) => <span className="whitespace-nowrap">{formatDateTime(s.endedAt)}</span> },
      {
        key: 'foregroundSec',
        header: 'Screen time',
        headerClassName: 'text-right',
        className: 'text-right tabular-nums',
        cell: (s) => formatDuration(s.foregroundSec, 'ms'),
      },
      {
        key: 'counted',
        header: 'Visit',
        cell: (s) =>
          s.counted ? (
            <Badge tone="green">Counted</Badge>
          ) : (
            <Badge tone="gray" title="Shorter than the minimum session when it was received">
              Not counted{minSec !== undefined ? ` (under ${minSec} s)` : ''}
            </Badge>
          ),
      },
      {
        key: 'countedSec',
        header: 'Counted time',
        headerClassName: 'text-right',
        className: 'text-right tabular-nums',
        cell: (s) => (s.counted ? formatDuration(s.countedSec, 'ms') : '—'),
      },
    ],
    [minSec],
  );

  const contactColumns = useMemo<Column<Contact>[]>(
    () => [
      { key: 'at', header: 'Time', cell: (c) => <span className="whitespace-nowrap">{formatDateTime(c.at)}</span> },
      { key: 'action', header: 'Action', cell: (c) => CONTACT_ACTION_LABEL[c.action] ?? c.action },
      {
        key: 'distributor',
        header: 'Distributor',
        cell: (c) => (
          <span>
            {linkDistributors ? (
              <Link
                to={`/profiles/distributors?search=${encodeURIComponent(c.distributor.code)}`}
                className="font-medium text-brand-700 underline"
              >
                {c.distributor.businessName}
              </Link>
            ) : (
              <span className="font-medium">{c.distributor.businessName}</span>
            )}{' '}
            <span className="font-mono text-xs text-slate-500">{c.distributor.code}</span>
          </span>
        ),
      },
    ],
    [linkDistributors],
  );

  if (usage.error && !u)
    return (
      <Alert tone="error">
        {usage.error}
        <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void usage.reload()}>
          Retry
        </Button>
      </Alert>
    );

  return (
    <div className="space-y-4">
      <Section title="All time">
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <Stat label="Visits" value={u ? u.allTime.visits : '—'} />
          <Stat label="Total time" value={u ? formatDuration(u.allTime.totalTimeSec, 'hm') : '—'} />
          <Stat label="Average per visit" value={u ? formatDuration(u.allTime.avgTimeSec, 'ms') : '—'} />
          <Stat label="First active" value={u ? formatDateTime(u.allTime.firstSessionAt) : '—'} />
          <Stat label="Last active" value={u ? formatDateTime(u.allTime.lastActiveAt) : '—'} />
        </div>
      </Section>
      <Section title="Last 30 days">
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="Visits" value={u ? u.last30Days.visits : '—'} />
          <Stat label="Total time" value={u ? formatDuration(u.last30Days.totalTimeSec, 'hm') : '—'} />
          <Stat label="Average per visit" value={u ? formatDuration(u.last30Days.avgTimeSec, 'ms') : '—'} />
        </div>
      </Section>
      {u && <p className="text-xs text-slate-500">{rulesNote(u.rules)}</p>}

      <section aria-label="App sessions">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">App sessions (newest 50)</h3>
        <DataTable
          columns={sessionColumns}
          rows={u?.sessions ?? []}
          rowKey={(s) => s.id}
          loading={usage.loading}
          rowClassName={(s) => (s.counted ? undefined : 'text-slate-500')}
          emptyTitle="No app sessions"
          emptyText="Sessions appear once the farmer uses the Farmer App."
        />
      </section>

      <section aria-label="Distributor contact taps">
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Distributor contact taps (newest 50)</h3>
        <DataTable
          columns={contactColumns}
          rows={u?.contacts ?? []}
          rowKey={(c) => c.id}
          loading={usage.loading}
          emptyTitle="No contact taps"
          emptyText="Call, WhatsApp and Directions taps in the Distributor Locator appear here."
        />
      </section>
    </div>
  );
}
