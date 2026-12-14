import { useMemo, useState } from 'react';
import { Ban, Eye, Send } from 'lucide-react';
import { APP_LABEL, CAMPAIGN_APPS, notificationsApi, type Campaign, type CampaignStatus } from '@/api/notifications.api';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useListQuery } from '@/hooks/useListQuery';
import { formatDateTime } from '@/lib/format';
import { CampaignDetailModal } from './CampaignDetailModal';
import { SendNotificationModal } from './SendNotificationModal';

export const STATUS_BADGE: Record<CampaignStatus, { label: string; tone: BadgeTone }> = {
  SCHEDULED: { label: 'Scheduled', tone: 'amber' },
  SENT: { label: 'Sent', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'gray' },
  FAILED: { label: 'Failed', tone: 'red' },
};

export function audienceText(c: Pick<Campaign, 'audience'>) {
  const a = c.audience;
  if (a.mode === 'ALL') return 'Everyone';
  if (a.mode === 'SELECTED') return `${a.profileIds.length} selected`;
  const parts = [a.locationIds.length && `${a.locationIds.length} area(s)`, a.tierIds.length && `${a.tierIds.length} role(s)`].filter(
    Boolean,
  );
  return `Filtered: ${parts.join(', ') || 'none'}`;
}

const FILTERS = ['app', 'status'] as const;

/** Engagement → Notifications: send to Farmer, Distributor or Officer apps, history with read status (A16). */
export function NotificationsPage() {
  const { can } = useCan();
  const list = useListQuery<Campaign>({
    fetcher: (q, signal) => notificationsApi.list(q, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload } = list;
  const [sending, setSending] = useState(false);
  const [viewing, setViewing] = useState<{ id: string; cancel?: boolean } | null>(null);

  const columns = useMemo<Column<Campaign>[]>(
    () => [
      {
        key: 'title',
        header: 'Message',
        cell: (c) => (
          <div className="max-w-md">
            <p className="font-medium text-slate-900">{c.title}</p>
            <p className="truncate text-xs text-slate-500">{c.message}</p>
          </div>
        ),
      },
      { key: 'app', header: 'To', cell: (c) => <Badge tone="brand">{APP_LABEL[c.app]}</Badge> },
      { key: 'audience', header: 'Audience', cell: (c) => <span className="text-sm text-slate-700">{audienceText(c)}</span> },
      { key: 'status', header: 'Status', cell: (c) => <Badge tone={STATUS_BADGE[c.status].tone}>{STATUS_BADGE[c.status].label}</Badge> },
      {
        key: 'reads',
        header: 'Read',
        cell: (c) =>
          c.status === 'SENT' ? (
            <span className="tabular-nums text-slate-700">
              {c.readCount} / {c.recipientCount}
            </span>
          ) : (
            <span className="text-slate-500 tabular-nums">{c.recipientCount} planned</span>
          ),
      },
      {
        key: 'when',
        header: 'When',
        cell: (c) => (
          <span className="whitespace-nowrap text-slate-600">
            {formatDateTime(c.sentAt ?? c.scheduleAt ?? c.createdAt)}
            {c.status === 'SCHEDULED' && <span className="block text-xs text-amber-700">scheduled</span>}
          </span>
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (c) => (
          <RowActions
            label={`Actions for ${c.title}`}
            actions={[
              { label: 'View details', icon: Eye, hidden: !can('notifications:view'), onClick: () => setViewing({ id: c.id }) },
              {
                label: 'Cancel scheduled',
                icon: Ban,
                danger: true,
                hidden: c.status !== 'SCHEDULED' || !can('notifications:edit'),
                onClick: () => setViewing({ id: c.id, cancel: true }),
              },
            ]}
          />
        ),
      },
    ],
    [can],
  );

  return (
    <>
      <PageHeader
        title="Notifications"
        description="Messages to the Farmer, Distributor and Officer apps. Only active profiles with an app login receive them."
        actions={
          can('notifications:create') && (
            <Button onClick={() => setSending(true)}>
              <Send className="size-4" /> Send notification
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput
          className="w-full sm:w-72"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search title or message"
        />
        <Select
          className="w-44"
          aria-label="App"
          placeholder="All apps"
          options={CAMPAIGN_APPS.map((a) => ({ value: a, label: APP_LABEL[a] }))}
          value={params.filters.app}
          onChange={(e) => setParams({ filters: { app: e.target.value } })}
        />
        <Select
          className="w-44"
          aria-label="Status"
          placeholder="All statuses"
          options={(Object.keys(STATUS_BADGE) as CampaignStatus[]).map((s) => ({ value: s, label: STATUS_BADGE[s].label }))}
          value={params.filters.status}
          onChange={(e) => setParams({ filters: { status: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(c) => c.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        emptyTitle="No messages yet"
        emptyText={
          list.hasFilters() || params.search ? 'Try a different search or filter.' : 'Messages you send appear here with their read status.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
      <SendNotificationModal
        open={sending}
        onClose={() => setSending(false)}
        onSent={() => {
          // The new message is the newest: back to page 1, where it is on top.
          setParams({ page: 1 });
          reload();
        }}
      />
      <CampaignDetailModal target={viewing} onClose={() => setViewing(null)} onChanged={reload} />
    </>
  );
}
