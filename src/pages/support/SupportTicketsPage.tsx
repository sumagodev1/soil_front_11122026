import { useState } from 'react';
import { Settings2 } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { supportTicketsApi, type SupportTicket, type TicketCounts } from '@/api/support.api';
import { Button } from '@/components/common/Button';
import { DataTable } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { BAD_RANGE_MESSAGE, badRange, downloadCsv, istStamp } from '@/pages/schedules/scheduleParts';
import { TicketDetailModal } from './TicketDetailModal';
import { TicketTypeRulesModal } from './TicketTypeRulesModal';
import { ExportButton, exportQuery, TicketFilterBar, useOpenTicket, useTicketColumns } from './ticketParts';

const FILTERS = ['status', 'requestType', 'typeId', 'route', 'assigneeId', 'repeated', 'locationId', 'from', 'to', 'farmerId'] as const;

/** The count chips: each is a quick filter (status / repeated / assignee; the other filters are kept). */
type Chip = { key: keyof TicketCounts; label: string; filters: Record<string, string> };
const CHIPS: Chip[] = [
  { key: 'open', label: 'Open', filters: { status: 'OPEN', repeated: '', assigneeId: '' } },
  { key: 'inProgress', label: 'In progress', filters: { status: 'IN_PROGRESS', repeated: '', assigneeId: '' } },
  { key: 'resolved', label: 'Resolved', filters: { status: 'RESOLVED', repeated: '', assigneeId: '' } },
  { key: 'repeatedOpen', label: 'Repeated', filters: { status: 'OPEN,IN_PROGRESS', repeated: 'true', assigneeId: '' } },
  { key: 'unassigned', label: 'Unassigned', filters: { status: 'OPEN,IN_PROGRESS', repeated: '', assigneeId: 'none' } },
];

/**
 * Support Tickets (Admin Panel §6.5): farmer complaints and queries with count chips, filters, assignment,
 * thread and status in the detail dialog. Needs support_tickets:list; the detail support_tickets:view;
 * reply / internal note support_tickets:create; assign, status and "Ticket types & routing"
 * support_tickets:edit; Export CSV support_tickets:export. `?open=<ticketId>` opens a ticket (with support_tickets:view; otherwise a "no access" toast).
 */
export function SupportTicketsPage() {
  const { can } = useCan();
  const list = useListQuery<SupportTicket>({
    // An inverted date range is shown as a field error; no request is sent (the server would answer 400).
    fetcher: (q, signal) =>
      badRange(q.from as string | undefined, q.to as string | undefined)
        ? Promise.resolve({ data: [] })
        : supportTicketsApi.list(q, signal),
    defaultSort: { sortBy: 'lastMessageAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: FILTERS,
  });
  const { params, setParams, reload, rows } = list;
  const f = params.filters;
  const counts = useAsync(() => supportTicketsApi.counts(), []);
  const typeRules = useAsync(() => supportTicketsApi.typeRules(), []);
  const canEdit = can('support_tickets:edit');
  const assignees = useAsync(() => supportTicketsApi.assignees(), [], canEdit);
  const canView = can('support_tickets:view');
  const { openId, setOpenId, close } = useOpenTicket(canView);
  const columns = useTicketColumns({ onOpen: canView ? setOpenId : undefined });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [locationKey, setLocationKey] = useState(0);
  const [exporting, setExporting] = useState(false);
  const rangeBad = badRange(f.from, f.to);
  const setFilter = (patch: Record<string, string>) => setParams({ filters: patch });

  const changed = () => {
    reload();
    void counts.reload();
  };

  async function exportCsv() {
    if (rangeBad) return;
    setExporting(true);
    try {
      const text = await supportTicketsApi.exportCsv(exportQuery(params));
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
  const chipOn = (c: Chip) => Object.entries(c.filters).every(([k, v]) => (f[k] ?? '') === v);

  return (
    <>
      <PageHeader
        title="Support Tickets"
        description="Complaints and queries raised by farmers. Assign a ticket, reply in the thread and move it to Resolved or Closed."
        actions={
          <>
            {canEdit && (
              <Button variant="secondary" onClick={() => setRulesOpen(true)}>
                <Settings2 className="size-4" /> Ticket types &amp; routing
              </Button>
            )}
            {can('support_tickets:export') && <ExportButton loading={exporting} rangeBad={rangeBad} onClick={() => void exportCsv()} />}
          </>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Ticket counts">
        {CHIPS.map((c) => {
          const on = chipOn(c);
          const n = counts.data?.[c.key];
          return (
            <button
              key={c.key}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(on ? { status: '', repeated: '', assigneeId: '' } : c.filters)}
              className={cn(
                'flex items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-inset',
                on
                  ? 'bg-accent-100 font-semibold text-accent-700 ring-accent-200'
                  : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50',
              )}
            >
              {c.label}
              <span className="text-base font-semibold tabular-nums">{n ?? (counts.error ? '–' : '…')}</span>
            </button>
          );
        })}
      </div>

      <TicketFilterBar
        filters={f}
        search={params.search}
        setFilter={setFilter}
        setSearch={(search) => setParams({ search })}
        hasFilters={list.hasFilters([])}
        onReset={clearAll}
        typeRules={typeRules.data}
        assignees={assignees.data}
        showLocation={can('locations:list')}
        locationKey={locationKey}
      />
      {f.farmerId && (
        <p className="mb-3 text-sm text-slate-600">
          Showing one farmer&rsquo;s tickets.{' '}
          <button type="button" className="text-brand-700 underline" onClick={() => setFilter({ farmerId: '' })}>
            Show all
          </button>
        </p>
      )}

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
        emptyTitle={rangeBad ? 'Check the dates' : list.hasFilters([]) ? 'No tickets found' : 'No open tickets'}
        emptyText={
          rangeBad
            ? `Raised: ${BAD_RANGE_MESSAGE.toLowerCase()}.`
            : list.hasFilters([])
              ? 'Try a different search or filter.'
              : 'Tickets appear here when farmers raise a complaint or a query in the app.'
        }
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />

      <TicketDetailModal ticketId={openId} onClose={close} onChanged={changed} />
      <TicketTypeRulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} onSaved={() => void typeRules.reload()} />
    </>
  );
}
