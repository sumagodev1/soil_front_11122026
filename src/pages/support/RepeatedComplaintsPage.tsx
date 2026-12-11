import { useState } from 'react';
import { errorMessage } from '@/api/errors';
import { supportTicketsApi, type SupportTicket } from '@/api/support.api';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { BAD_RANGE_MESSAGE, badRange, downloadCsv, istStamp } from '@/pages/schedules/scheduleParts';
import { TicketDetailModal } from './TicketDetailModal';
import { ExportButton, exportQuery, TicketFilterBar, useOpenTicket, useTicketColumns } from './ticketParts';

const FILTERS = ['status', 'typeId', 'route', 'assigneeId', 'locationId', 'from', 'to', 'farmerId'] as const;

/**
 * Repeated Complaints queue (Admin Panel §6.5): the 3rd and later complaint of the same Complaint Type by
 * the same farmer, with how many times it was raised. Opens with every status but Closed. A row opens the
 * ticket (earlier tickets listed there). Needs support_tickets:list; the detail support_tickets:view;
 * Export CSV support_tickets:export (the tickets export, repeated only).
 */
export function RepeatedComplaintsPage() {
  const { can } = useCan();
  const list = useListQuery<SupportTicket>({
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : supportTicketsApi.repeated(q, signal),
    defaultSort: { sortBy: 'lastMessageAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const typeRules = useAsync(() => supportTicketsApi.typeRules(), []);
  const assignees = useAsync(() => supportTicketsApi.assignees(), [], can('support_tickets:edit'));
  const canView = can('support_tickets:view');
  const { openId, setOpenId, close } = useOpenTicket(canView);
  const columns = useTicketColumns({ onOpen: canView ? setOpenId : undefined, repeated: true });
  const [locationKey, setLocationKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  async function exportCsv() {
    if (rangeBad) return;
    setExporting(true);
    try {
      // Both default to every status but Closed.
      const text = await supportTicketsApi.exportCsv({ ...exportQuery(params), repeated: true });
      downloadCsv(text, `support-tickets-${istStamp()}.csv`);
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(`Export failed: ${errorMessage(err)}`);
    } finally {
      setExporting(false);
    }
  }

  const clearAll = () => {
    list.clearFilters([]);
    setLocationKey((k) => k + 1);
  };

  return (
    <>
      <PageHeader
        title="Repeated Complaints"
        description="The 3rd and later complaint of the same type by the same farmer. Open one to see the earlier tickets and follow up."
        actions={can('support_tickets:export') && <ExportButton loading={exporting} rangeBad={rangeBad} onClick={() => void exportCsv()} />}
      />
      <TicketFilterBar
        filters={f}
        search={params.search}
        setFilter={setFilter}
        setSearch={(search) => setParams({ search })}
        hasFilters={list.hasFilters([])}
        onReset={clearAll}
        typeRules={typeRules.data}
        assignees={assignees.data}
        complaintsOnly
        showLocation={can('locations:list')}
        locationKey={locationKey}
      />

      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(t) => t.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? (t) => setOpenId(t.id) : undefined}
        rowClassName={(t) => (t.status === 'CLOSED' ? 'text-slate-500' : '')}
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No repeated complaints found' : 'No repeated complaints'}
        emptyText={
          rangeBad
            ? `Raised: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'A farmer’s 3rd complaint of the same type appears here.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <TicketDetailModal ticketId={openId} onClose={close} onChanged={reload} />
    </>
  );
}
