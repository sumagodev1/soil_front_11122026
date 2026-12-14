import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { Eye } from 'lucide-react';
import { VERIFICATION_LABEL, type VerificationStatus } from '@/api/profiles.api';
import { tiersApi } from '@/api/tiers.api';
import {
  CHANGE_STATUS_LABEL,
  changeRequestsApi,
  fieldLabel,
  verificationApi,
  type ChangeRequest,
  type ChangeStatus,
  type VerificationQueueItem,
} from '@/api/verification.api';
import { Badge } from '@/components/common/Badge';
import { DataTable, type Column } from '@/components/common/DataTable';
import { PageHeader } from '@/components/common/PageHeader';
import { Pagination } from '@/components/common/Pagination';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { useListQuery } from '@/hooks/useListQuery';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { ChangeStatusBadge, VerificationBadge } from './BusinessProfileParts';
import { ChangeRequestModal, ProfileReviewModal } from './DistributorVerificationDialogs';

type Tab = 'profiles' | 'changes';
const MAIN_COMPANY = 'SCT Main Company';

const PROFILE_STATUSES: VerificationStatus[] = ['PENDING_VERIFICATION', 'REJECTED', 'APPROVED', 'DRAFT', 'NOT_STARTED'];
const CHANGE_STATUSES: ChangeStatus[] = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'];

/** Segmented status buttons; the first value is the default and is kept out of the URL. */
function StatusButtons<V extends string>({
  values,
  labels,
  value,
  onChange,
}: {
  values: V[];
  labels: Record<V, string>;
  value: V;
  onChange: (v: V) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Status">
      {values.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'rounded-lg px-3 py-1.5 text-sm',
            value === v ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
          )}
        >
          {labels[v]}
        </button>
      ))}
    </div>
  );
}

/**
 * Profile Verification (Admin Panel §8.2–8.3): business profiles submitted by Distributors, and
 * change requests to sensitive fields after approval. Approve / Reject need distributors:approve /
 * distributors:reject.
 */
export function DistributorVerificationPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get('tab') === 'changes' ? 'changes' : 'profiles';
  return (
    <>
      <PageHeader
        title="Profile Verification"
        description="Review business profiles Distributors submit from the app, and their requests to change firm, licence, GST, address or map details after approval."
      />
      <Tabs<Tab>
        items={[
          { value: 'profiles', label: 'Profiles to verify' },
          { value: 'changes', label: 'Change requests' },
        ]}
        value={tab}
        // Each tab has its own filters: switching starts clean.
        onChange={(v) => setParams(v === 'profiles' ? {} : { tab: v }, { replace: true })}
      />
      {tab === 'profiles' ? <ProfileQueue /> : <ChangeRequestQueue />}
    </>
  );
}

const PROFILE_FILTERS = ['status', 'tierId'] as const;

function ProfileQueue() {
  const tiers = useAsync(() => tiersApi.list(), []);
  const list = useListQuery<VerificationQueueItem>({
    fetcher: (q, signal) => verificationApi.queue({ status: 'PENDING_VERIFICATION', ...q }, signal),
    defaultSort: { sortBy: 'submittedAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: PROFILE_FILTERS,
  });
  const { params, setParams, reload } = list;
  const status = (params.filters.status || 'PENDING_VERIFICATION') as VerificationStatus;
  const [reviewing, setReviewing] = useState<VerificationQueueItem | null>(null);
  // The review dialog loads GET /profile-verifications/:id, which needs distributors:view.
  const canView = useCan().can('distributors:view');

  const columns = useMemo<Column<VerificationQueueItem>[]>(
    () => [
      {
        key: 'code',
        header: 'Code',
        sortKey: 'code',
        cell: (d) => <span className="font-mono text-xs whitespace-nowrap">{d.code}</span>,
      },
      {
        key: 'name',
        header: 'Firm & owner',
        sortKey: 'businessName',
        cell: (d) => (
          <div className="min-w-44">
            <p className="font-medium text-slate-900">{d.businessName}</p>
            <p className="text-xs text-slate-500">
              {d.ownerName}
              {d.village && ` · ${d.village.name}`}
            </p>
          </div>
        ),
      },
      { key: 'mobile', header: 'Mobile', cell: (d) => <span className="whitespace-nowrap tabular-nums">{d.mobile}</span> },
      { key: 'tier', header: 'Role', cell: (d) => <Badge tone="brand">{d.tier.name}</Badge> },
      {
        key: 'parent',
        header: 'Under',
        cell: (d) =>
          d.parent ? (
            <span className="text-sm" title={d.parent.code}>
              {d.parent.businessName}
            </span>
          ) : (
            <span className="text-sm text-slate-500">{MAIN_COMPANY}</span>
          ),
      },
      {
        key: 'submittedAt',
        header: 'Submitted',
        sortKey: 'submittedAt',
        cell: (d) => <span className="text-sm whitespace-nowrap text-slate-600">{formatDateTime(d.submittedAt)}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        cell: (d) => (
          <div className="flex flex-col items-start gap-1">
            <VerificationBadge status={d.verificationStatus} />
            {d.hasPendingChangeRequest && <Badge tone="blue">Change request pending</Badge>}
            {d.verificationStatus === 'REJECTED' && d.verificationRemarks && (
              <span className="max-w-48 truncate text-xs text-red-700" title={d.verificationRemarks}>
                {d.verificationRemarks}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (d) => (
          <RowActions
            label={`Actions for ${d.businessName}`}
            actions={[{ label: 'Review', icon: Eye, onClick: () => setReviewing(d), hidden: !canView }]}
          />
        ),
      },
    ],
    [canView],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StatusButtons
          values={PROFILE_STATUSES}
          labels={VERIFICATION_LABEL}
          value={status}
          onChange={(v) => setParams({ filters: { status: v === 'PENDING_VERIFICATION' ? '' : v } })}
        />
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search code, firm, owner or mobile"
        />
        <Select
          searchable
          className="w-40"
          aria-label="Role"
          placeholder="All roles"
          options={(tiers.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
          value={params.filters.tierId}
          onChange={(e) => setParams({ filters: { tierId: e.target.value } })}
        />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(d) => d.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? setReviewing : undefined}
        emptyTitle={status === 'PENDING_VERIFICATION' ? 'No profiles waiting for verification' : 'No profiles found'}
        emptyText={params.search || params.filters.tierId ? 'Try a different search or filter.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
      <ProfileReviewModal distributor={reviewing} onClose={() => setReviewing(null)} onDecided={reload} />
    </>
  );
}

const CHANGE_FILTERS = ['status'] as const;

function ChangeRequestQueue() {
  const list = useListQuery<ChangeRequest>({
    fetcher: (q, signal) => changeRequestsApi.list({ status: 'PENDING', ...q }, signal),
    defaultSort: { sortBy: 'createdAt', sortOrder: 'desc' },
    defaultLimit: 20,
    filterKeys: CHANGE_FILTERS,
  });
  const { params, setParams, reload } = list;
  const status = (params.filters.status || 'PENDING') as ChangeStatus;
  const [reviewing, setReviewing] = useState<ChangeRequest | null>(null);
  // The review dialog (and its Reload, GET /profile-change-requests/:id) needs distributors:view.
  const canView = useCan().can('distributors:view');

  const columns = useMemo<Column<ChangeRequest>[]>(
    () => [
      {
        key: 'distributor',
        header: 'Distributor',
        cell: (r) => (
          <div className="min-w-44">
            <p className="font-medium text-slate-900">{r.distributor.businessName}</p>
            <p className="text-xs text-slate-500">
              <span className="font-mono">{r.distributor.code}</span> · {r.distributor.ownerName}
            </p>
          </div>
        ),
      },
      {
        key: 'fields',
        header: 'Fields changed',
        cell: (r) => (
          <span className="text-sm text-slate-700">
            {[...new Set(r.fields.map((f) => (f === 'latitude' || f === 'longitude' ? 'Map pin' : fieldLabel(f))))].join(', ')}
          </span>
        ),
      },
      {
        key: 'createdAt',
        header: 'Requested',
        sortKey: 'createdAt',
        cell: (r) => <span className="text-sm whitespace-nowrap text-slate-600">{formatDateTime(r.createdAt)}</span>,
      },
      {
        key: 'status',
        header: 'Status',
        cell: (r) => (
          <div className="flex flex-col items-start gap-1">
            <ChangeStatusBadge status={r.status} />
            {r.decidedAt && (
              <span className="text-xs whitespace-nowrap text-slate-500">
                {formatDateTime(r.decidedAt)}
                {r.decidedBy && ` · ${r.decidedBy}`}
              </span>
            )}
          </div>
        ),
      },
      {
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (r) => (
          <RowActions
            label={`Actions for the request of ${r.distributor.businessName}`}
            actions={[{ label: 'Review', icon: Eye, onClick: () => setReviewing(r), hidden: !canView }]}
          />
        ),
      },
    ],
    [canView],
  );

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <StatusButtons
          values={CHANGE_STATUSES}
          labels={CHANGE_STATUS_LABEL}
          value={status}
          onChange={(v) => setParams({ filters: { status: v === 'PENDING' ? '' : v } })}
        />
        <SearchInput
          className="w-full sm:w-64"
          value={params.search}
          onChange={(search) => setParams({ search })}
          placeholder="Search code, firm, owner or mobile"
        />
        <ResetFiltersButton active={list.hasFilters([])} onClick={() => list.clearFilters([])} />
      </div>
      <DataTable
        columns={columns}
        rows={list.rows}
        rowKey={(r) => r.id}
        loading={list.loading}
        error={list.error}
        onRetry={reload}
        sort={{ sortBy: params.sortBy, sortOrder: params.sortOrder }}
        onSortChange={(s) => setParams(s)}
        onRowClick={canView ? setReviewing : undefined}
        emptyTitle={status === 'PENDING' ? 'No change requests waiting' : 'No change requests found'}
        emptyText={params.search ? 'Try a different search.' : undefined}
        footer={
          list.meta && (
            <Pagination meta={list.meta} onPageChange={(page) => setParams({ page })} onLimitChange={(limit) => setParams({ limit })} />
          )
        }
      />
      <ChangeRequestModal request={reviewing} onClose={() => setReviewing(null)} onDecided={reload} />
    </>
  );
}
