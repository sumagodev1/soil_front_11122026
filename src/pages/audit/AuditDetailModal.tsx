import { auditApi, type AuditEntry } from '@/api/audit.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { actionLabel } from './auditFormat';

/** One audit record: who, what, when, from where, and a field-by-field before/after table. */
export function AuditDetailModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const entry = useAsync(() => (id ? auditApi.get(id) : Promise.resolve(null)), [id], !!id);
  const e = entry.data;

  return (
    <Modal
      open={!!id}
      onClose={onClose}
      size="xl"
      title={e ? actionLabel(e.action) : 'Audit entry'}
      description={e ? formatDateTime(e.createdAt) : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {entry.loading && (
        <div className="flex justify-center py-10">
          <Spinner className="size-6" />
        </div>
      )}
      {entry.error && <Alert tone="error">{entry.error}</Alert>}
      {e && !entry.loading && (
        <div className="space-y-5">
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <Field label="Actor">
              {e.actor ? `${e.actor.name} (${e.actor.email})` : <span className="text-slate-400">System / anonymous</span>}
            </Field>
            <Field label="Action">
              <code className="font-mono text-xs">{e.action}</code>
            </Field>
            <Field label="Entity">
              {e.entityType ?? '—'}
              {e.entityId && <code className="ml-2 break-all font-mono text-xs text-slate-500">{e.entityId}</code>}
            </Field>
            <Field label="IP address">{e.ipAddress ?? '—'}</Field>
            <Field label="Request id">{e.requestId ? <code className="break-all font-mono text-xs">{e.requestId}</code> : '—'}</Field>
            <Field label="User agent">
              <span className="break-words text-xs text-slate-600">{e.userAgent ?? '—'}</span>
            </Field>
          </dl>
          <ChangesTable entry={e} />
        </div>
      )}
    </Modal>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-slate-800">{children}</dd>
    </div>
  );
}

const show = (v: unknown) => (v === undefined ? '' : typeof v === 'string' ? v : JSON.stringify(v, null, 2));

function ChangesTable({ entry }: { entry: AuditEntry }) {
  const before = entry.oldValues ?? {};
  const after = entry.newValues ?? {};
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  if (!keys.length) return <p className="text-sm text-slate-500">No field values were recorded for this event.</p>;
  const hasBefore = entry.oldValues !== null;

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
          <tr>
            <th className="px-3 py-2 font-medium">Field</th>
            {hasBefore && <th className="px-3 py-2 font-medium">Before</th>}
            <th className="px-3 py-2 font-medium">{hasBefore ? 'After' : 'Value'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 align-top">
          {keys.map((k) => {
            const changed = hasBefore && show(before[k]) !== show(after[k]);
            return (
              <tr key={k}>
                <td className="px-3 py-2 font-mono text-xs text-slate-700">{k}</td>
                {hasBefore && (
                  <td className={`px-3 py-2 ${changed ? 'bg-red-50/60' : ''}`}>
                    <pre className="whitespace-pre-wrap break-all font-mono text-xs text-slate-600">{show(before[k])}</pre>
                  </td>
                )}
                <td className={`px-3 py-2 ${changed ? 'bg-emerald-50/60' : ''}`}>
                  <pre className="whitespace-pre-wrap break-all font-mono text-xs text-slate-800">{show(after[k])}</pre>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
