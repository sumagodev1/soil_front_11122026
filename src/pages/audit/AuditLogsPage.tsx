import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Download, Eye, X } from 'lucide-react';
import { auditApi, type AuditEntry, type LoginAttempt } from '@/api/audit.api';
import { errorMessage } from '@/api/errors';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery, type ListParams } from '@/hooks/useListQuery';
import { formatDateTime, fullName, timeAgo } from '@/lib/format';
import { AuditDetailModal } from './AuditDetailModal';
import { actionLabel, actionTone, localDayRange } from './auditFormat';

type Tab = 'activity' | 'logins';

export function AuditLogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'logins' ? 'logins' : 'activity';
  const { scopeOf } = useCan();
  const ownOnly = scopeOf('audit_logs:list') === 'OWN';

  return (
    <>
      <PageHeader
        title="Audit logs"
        description={
          ownOnly
            ? 'Your own actions. Audit records are append-only: they cannot be edited or deleted.'
            : 'Every change and sign-in, with who did it and from where. Records are append-only.'
        }
      />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setSearchParams(t === 'logins' ? { tab: 'logins' } : {})}
        items={[
          { value: 'activity', label: 'Activity' },
          { value: 'logins', label: 'Login attempts' },
        ]}
      />
      {tab === 'logins' ? <LoginAttempts /> : <Activity />}
    </>
  );
}

/** Date inputs hold local days; the API gets exact instants. */
function withDayRange(query: Record<string, string | number>): Record<string, string | number> {
  const { from, to, sortBy: _sortBy, ...rest } = query;
  return { ...rest, ...localDayRange(String(from ?? ''), String(to ?? '')) };
}

function DateRange({ params, setParams }: { params: ListParams; setParams: (p: Partial<ListParams>) => void }) {
  const invalid = params.filters.from && params.filters.to && params.filters.from > params.filters.to;
  return (
    <div className="flex items-end gap-2">
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">From</span>
        <input
          type="date"
          value={params.filters.from}
          max={params.filters.to || undefined}
          onChange={(e) => setParams({ filters: { from: e.target.value } })}
          className="rounded-lg border border-slate-300 px-2.5 py-2 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-slate-700">To</span>
        <input
          type="date"
          value={params.filters.to}
          min={params.filters.from || undefined}
          onChange={(e) => setParams({ filters: { to: e.target.value } })}
          className={`rounded-lg border px-2.5 py-2 text-sm outline-none focus:ring-2 focus:ring-brand-100 ${invalid ? 'border-red-400' : 'border-slate-300 focus:border-brand-500'}`}
          aria-invalid={!!invalid}
        />
      </label>
    </div>
  );
}

// ------------------------------------------------------------------ activity

function Activity() {
  const { can } = useCan();
  const meta = useAsync(() => auditApi.meta(), []);
  const list = useListQuery<AuditEntry>({
    fetcher: (q, signal) => auditApi.list(withDayRange(q), signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: ['action', 'entityType', 'entityId', 'actorId', 'from', 'to'],
  });
  const { params, setParams, reload } = list;
  const [viewing, setViewing] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const f = params.filters;
  const action = f.action ?? '';
  const hasFilters = Object.values(f).some(Boolean) || !!params.search;

  const columns = useMemo<Column<AuditEntry>[]>(
    () => [
      {
        key: 'createdAt',
        header: 'Time',
        sortKey: 'createdAt',
        cell: (e) => (
          <div title={formatDateTime(e.createdAt)}>
            <div className="text-slate-800">{timeAgo(e.createdAt)}</div>
            <div className="text-xs text-slate-500">{formatDateTime(e.createdAt)}</div>
          </div>
        ),
      },
      {
        key: 'actor',
        header: 'Actor',
        cell: (e) =>
          e.actor ? (
            <button
              type="button"
              className="text-left hover:underline"
              onClick={() => setParams({ filters: { actorId: e.actor!.id } })}
              title="Show only this actor"
            >
              <div className="font-medium text-slate-800">{e.actor.name}</div>
              <div className="text-xs text-slate-500">{e.actor.email}</div>
            </button>
          ) : (
            <span className="text-slate-400">System</span>
          ),
      },
      {
        key: 'action',
        header: 'Action',
        cell: (e) => (
          <button type="button" onClick={() => setParams({ filters: { action: e.action } })} title="Show only this action">
            <Badge tone={actionTone(e.action)}>{actionLabel(e.action)}</Badge>
          </button>
        ),
      },
      {
        key: 'entity',
        header: 'Entity',
        cell: (e) =>
          e.entityType ? (
            <div>
              <div className="text-slate-700">{e.entityType}</div>
              {e.entityId && (
                <button
                  type="button"
                  onClick={() => setParams({ filters: { entityType: e.entityType!, entityId: e.entityId! } })}
                  className="font-mono text-xs text-slate-500 hover:underline"
                  title="Show the history of this record"
                >
                  {e.entityId.slice(0, 8)}…
                </button>
              )}
            </div>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      { key: 'ip', header: 'IP address', cell: (e) => <span className="font-mono text-xs text-slate-600">{e.ipAddress ?? '—'}</span> },
      {
        key: 'view',
        header: <span className="sr-only">Details</span>,
        className: 'w-12 text-right',
        cell: (e) =>
          can('audit_logs:view') && (
            <button
              type="button"
              onClick={() => setViewing(e.id)}
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
              aria-label="View details"
            >
              <Eye className="size-4" />
            </button>
          ),
      },
    ],
    [can, setParams],
  );

  async function exportCsv() {
    setExporting(true);
    try {
      const q: Record<string, string | number> = { sortOrder: params.sortOrder };
      if (params.search) q.search = params.search;
      for (const [k, v] of Object.entries(f)) if (v) q[k] = v;
      await auditApi.exportCsv(withDayRange(q));
      toast.success('Export downloaded');
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const actorName = f.actorId ? list.rows.find((r) => r.actor?.id === f.actorId)?.actor?.name : null;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-full sm:w-60"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search action, entity, IP"
        />
        <Select
          className="w-52"
          placeholder="All actions"
          options={(meta.data?.actions ?? []).map((a) => ({ value: a, label: actionLabel(a) }))}
          value={action.includes(',') ? '' : action}
          onChange={(e) => setParams({ filters: { action: e.target.value } })}
        />
        <Select
          className="w-40"
          placeholder="All entities"
          options={(meta.data?.entityTypes ?? []).map((t) => ({ value: t, label: t }))}
          value={f.entityType}
          onChange={(e) => setParams({ filters: { entityType: e.target.value, entityId: '' } })}
        />
        <DateRange params={params} setParams={setParams} />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
        <div className="flex-1" />
        {can('audit_logs:export') && (
          <Button
            variant="secondary"
            onClick={exportCsv}
            loading={exporting}
            title="Download every row matching the current filters (up to the server's limit)"
          >
            <Download className="size-4" /> Export CSV
          </Button>
        )}
      </div>

      {(f.actorId || f.entityId || action.includes(',')) && (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          {f.actorId && (
            <Chip label={`Actor: ${actorName ?? f.actorId.slice(0, 8)}`} onClear={() => setParams({ filters: { actorId: '' } })} />
          )}
          {f.entityId && (
            <Chip label={`Record: ${f.entityType} ${f.entityId.slice(0, 8)}…`} onClear={() => setParams({ filters: { entityId: '' } })} />
          )}
          {action.includes(',') && (
            <Chip label={`Actions: ${action.split(',').length}`} onClear={() => setParams({ filters: { action: '' } })} />
          )}
        </div>
      )}

      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(e) => e.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: 'createdAt', sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams({ sortOrder: s.sortOrder })}
        emptyTitle={hasFilters ? 'No entries match these filters' : 'No audit entries yet'}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
      <AuditDetailModal id={viewing} onClose={() => setViewing(null)} />
    </>
  );
}

function Chip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pl-2.5 pr-1 text-xs text-brand-800 ring-1 ring-brand-100">
      {label}
      <button type="button" onClick={onClear} className="rounded-full p-0.5 hover:bg-brand-100" aria-label={`Remove filter ${label}`}>
        <X className="size-3" />
      </button>
    </span>
  );
}

// ------------------------------------------------------------------ login attempts

function LoginAttempts() {
  const { can } = useCan();
  const list = useListQuery<LoginAttempt>({
    fetcher: (q, signal) => {
      const { search, ...rest } = withDayRange(q);
      // The search box filters by email here.
      return auditApi.loginAttempts(search ? { ...rest, email: search } : rest, signal);
    },
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: ['success', 'ipAddress', 'from', 'to'],
  });
  const { params, setParams, reload } = list;
  const f = params.filters;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <SearchInput
          className="w-full sm:w-60"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Email contains…"
        />
        <Select
          className="w-36"
          placeholder="Any result"
          options={[
            { value: 'true', label: 'Successful' },
            { value: 'false', label: 'Failed' },
          ]}
          value={f.success}
          onChange={(e) => setParams({ filters: { success: e.target.value } })}
        />
        <DateRange params={params} setParams={setParams} />
        <ResetFiltersButton active={list.hasFilters()} onClick={() => list.clearFilters()} />
        {f.ipAddress && <Chip label={`IP: ${f.ipAddress}`} onClear={() => setParams({ filters: { ipAddress: '' } })} />}
      </div>
      <DataTable
        rows={list.rows}
        rowKey={(a) => a.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        emptyTitle="No login attempts match"
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
        columns={[
          {
            key: 'time',
            header: 'Time',
            cell: (a) => (
              <div>
                <div className="text-slate-800">{timeAgo(a.createdAt)}</div>
                <div className="text-xs text-slate-500">{formatDateTime(a.createdAt)}</div>
              </div>
            ),
          },
          {
            key: 'email',
            header: 'Email / user',
            cell: (a) => (
              <div>
                <div className="text-slate-800">{a.email}</div>
                {a.user ? (
                  can('users:view') ? (
                    <Link to={`/users/${a.user.id}`} className="text-xs text-brand-700 hover:underline">
                      {fullName(a.user)}
                    </Link>
                  ) : (
                    <div className="text-xs text-slate-500">{fullName(a.user)}</div>
                  )
                ) : (
                  <div className="text-xs text-slate-400">No such user</div>
                )}
              </div>
            ),
          },
          {
            key: 'result',
            header: 'Result',
            cell: (a) =>
              a.success ? (
                <Badge tone="green">Success</Badge>
              ) : (
                <div className="space-y-0.5">
                  <Badge tone="red">Failed</Badge>
                  {a.failureReason && <div className="text-xs text-slate-500">{actionLabel(a.failureReason)}</div>}
                </div>
              ),
          },
          {
            key: 'ip',
            header: 'IP address',
            cell: (a) =>
              a.ipAddress ? (
                <button
                  type="button"
                  className="font-mono text-xs text-slate-600 hover:underline"
                  onClick={() => setParams({ filters: { ipAddress: a.ipAddress! } })}
                  title="Show only this IP"
                >
                  {a.ipAddress}
                </button>
              ) : (
                '—'
              ),
          },
          {
            key: 'agent',
            header: 'Device',
            cell: (a) => <span className="line-clamp-2 max-w-xs text-xs text-slate-500">{a.userAgent ?? '—'}</span>,
          },
        ]}
      />
    </>
  );
}
