import { useMemo, useState } from 'react';
import { farmerTicketsApi, type SupportTicket } from '@/api/support.api';
import { DataTable, type Column } from '@/components/common/DataTable';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, timeAgo } from '@/lib/format';
import { TicketDetailModal } from '@/pages/support/TicketDetailModal';
import { RepeatedBadge, REQUEST_TYPE_LABEL, TicketStatusBadge } from '@/pages/support/ticketParts';

/**
 * Support tab of the farmer record (Admin Panel §6.1 / §6.5, GET /farmers/:id/tickets; farmers:view and
 * support_tickets:list): every ticket of the farmer, newest first, with the Repeated badge. A ticket opens
 * the ticket dialog (support_tickets:view).
 */
export function FarmerTicketsTab({ farmerId }: { farmerId: string }) {
  const { can } = useCan();
  const canView = can('support_tickets:view');
  const list = useAsync(() => farmerTicketsApi.list(farmerId), [farmerId]);
  const [openId, setOpenId] = useState<string | null>(null);

  const columns = useMemo<Column<SupportTicket>[]>(
    () => [
      {
        key: 'ticketNo',
        header: 'Ticket',
        cell: (t) => (
          <span className="flex flex-wrap items-center gap-1.5">
            {canView ? (
              <button
                type="button"
                className="text-left font-mono text-sm font-medium text-slate-900 hover:underline focus-visible:underline"
                aria-label={`Open ticket ${t.ticketNo}`}
                onClick={() => setOpenId(t.id)}
              >
                {t.ticketNo}
              </button>
            ) : (
              <span className="font-mono text-sm font-medium text-slate-900">{t.ticketNo}</span>
            )}
            {t.isRepeated && <RepeatedBadge count={t.repeatCount} />}
          </span>
        ),
      },
      {
        key: 'type',
        header: 'Type',
        cell: (t) => (
          <div className="text-sm">
            <p className="text-slate-800">{t.type.name}</p>
            <p className="text-xs text-slate-500">{REQUEST_TYPE_LABEL[t.requestType] ?? t.requestType}</p>
          </div>
        ),
      },
      {
        key: 'subject',
        header: 'Subject',
        cell: (t) => (
          <p className="line-clamp-2 max-w-72 text-sm text-slate-700" title={t.subject}>
            {t.subject}
          </p>
        ),
      },
      { key: 'status', header: 'Status', cell: (t) => <TicketStatusBadge status={t.status} /> },
      {
        key: 'createdAt',
        header: 'Raised',
        cell: (t) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(t.createdAt)}</span>,
      },
      {
        key: 'lastMessageAt',
        header: 'Last update',
        cell: (t) => (
          <span className="whitespace-nowrap text-slate-600" title={formatDateTime(t.lastMessageAt)}>
            {timeAgo(t.lastMessageAt)}
          </span>
        ),
      },
    ],
    [canView],
  );

  return (
    <>
      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(t) => t.id}
        loading={list.loading}
        error={list.error}
        onRetry={() => void list.reload()}
        onRowClick={canView ? (t) => setOpenId(t.id) : undefined}
        rowClassName={(t) => (t.status === 'CLOSED' ? 'text-slate-500' : '')}
        emptyTitle="No support tickets"
        emptyText="Complaints and queries this farmer raises in the app appear here."
      />
      <TicketDetailModal ticketId={openId} onClose={() => setOpenId(null)} onChanged={() => void list.reload()} hideFarmerLink />
    </>
  );
}
