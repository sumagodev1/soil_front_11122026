import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { toApiError } from '@/api/errors';
import { filesApi } from '@/api/notifications.api';
import {
  ACCOUNT_STATUS_LABEL,
  officerExtrasApi,
  officersApi,
  PROFILE_STATUS_LABEL,
  type DeactivatePreview,
  type Officer,
  type OfficerActivity,
} from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatDateTime } from '@/lib/format';

const ACTION_LABEL: Record<string, string> = {
  OFFICER_CREATED: 'Created',
  OFFICER_UPDATED: 'Profile edited',
  OFFICER_STATUS_CHANGED: 'Status or login changed',
  OFFICER_DEACTIVATED: 'Deactivated',
  OFFICER_USER_LINKED: 'Login user changed',
  OFFICER_DELETED: 'Deleted',
  OFFICER_RESTORED: 'Restored',
};

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold text-slate-900 tabular-nums">{value}</p>
    </div>
  );
}

/** Officer Profile & Activity (A04). Tasks, reports and visits appear here when those steps are built. */
export function OfficerActivityModal({ officer, onClose }: { officer: Officer | null; onClose: () => void }) {
  const { can } = useCan();
  const [data, setData] = useState<OfficerActivity | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setData(null);
    setPhoto(null);
    setError(null);
    if (!officer) return;
    officerExtrasApi
      .activity(officer.id)
      .then((a) => {
        setData(a);
        if (a.profile.photoKey)
          filesApi
            .url(a.profile.photoKey)
            .then(setPhoto)
            .catch(() => undefined);
      })
      .catch((e) => setError(toApiError(e).message));
  }, [officer]);

  const p = data?.profile;
  return (
    <Modal open={!!officer} onClose={onClose} size="lg" title={officer ? `${officer.name} (${officer.code})` : ''}>
      {error && <Alert tone="error">{error}</Alert>}
      {!data || !p ? (
        !error && <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <div className="space-y-5">
          <section className="flex gap-4">
            <div className="size-20 shrink-0 overflow-hidden rounded-full border border-slate-200 bg-slate-100">
              {photo && <img src={photo} alt={p.name} className="size-full object-cover" />}
            </div>
            <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1 text-sm">
              <dt className="text-slate-500">Employee ID</dt>
              <dd className="text-slate-900">{p.employeeId ?? '—'}</dd>
              <dt className="text-slate-500">Designation</dt>
              <dd className="text-slate-900">{p.designation?.name ?? '—'}</dd>
              <dt className="text-slate-500">Mobile</dt>
              <dd className="text-slate-900 tabular-nums">{p.mobile}</dd>
              <dt className="text-slate-500">Date of birth</dt>
              <dd className="text-slate-900">{formatDate(p.dateOfBirth)}</dd>
              <dt className="text-slate-500">Status</dt>
              <dd>
                <Badge tone={p.status === 'ACTIVE' ? 'green' : p.status === 'DEACTIVATED' ? 'red' : 'gray'}>
                  {PROFILE_STATUS_LABEL[p.status]}
                </Badge>
                {!p.loginEnabled && <span className="ml-2 text-xs text-slate-500">Login off</span>}
              </dd>
              <dt className="text-slate-500">Districts</dt>
              <dd className="text-slate-900">{p.districts.map((d) => d.name).join(', ') || '—'}</dd>
              <dt className="text-slate-500">Address</dt>
              <dd className="text-slate-900">{p.address ?? '—'}</dd>
            </dl>
          </section>
          <section className="grid grid-cols-3 gap-3">
            <Stat label="Farmers" value={data.farmers.total} />
            <Stat label="Distributors" value={data.distributors.length} />
            <Stat label="Unread notifications" value={data.unreadNotifications} />
          </section>
          {can('officer_distributor_map:list') && (
            <p className="text-sm">
              <Link
                to={`/field/officer-distributor-mapping?officerId=${encodeURIComponent(p.id)}`}
                className="font-medium text-brand-700 underline-offset-2 hover:underline"
              >
                Manage distributors
              </Link>{' '}
              <span className="text-slate-500">(assign, move or remove this officer's distributors)</span>
            </p>
          )}
          {data.distributors.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Mapped distributors</h3>
              <ul className="max-h-40 space-y-1 overflow-y-auto text-sm">
                {data.distributors.map((d) => (
                  <li key={d.id}>
                    {d.businessName}{' '}
                    <span className="text-slate-500">
                      ({d.code}, {d.tier.name}, {ACCOUNT_STATUS_LABEL[d.accountStatus]})
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.farmers.recent.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Latest farmers</h3>
              <ul className="space-y-1 text-sm">
                {data.farmers.recent.map((f) => (
                  <li key={f.id}>
                    {f.name}{' '}
                    <span className="text-slate-500">
                      ({f.code}, {f.village})
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {data.reassignments.length > 0 && (
            <section>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Reassignments</h3>
              <ul className="space-y-1 text-sm">
                {data.reassignments.map((r) => (
                  <li key={r.id}>
                    <Badge tone={r.direction === 'IN' ? 'green' : 'amber'}>{r.direction === 'IN' ? 'Received' : 'Handed over'}</Badge>{' '}
                    {r.direction === 'IN' ? `from ${r.officer?.name ?? '?'}` : `to ${r.replacement?.name ?? '?'}`}: {r.farmers} farmer(s),{' '}
                    {r.distributors} distributor(s) · {formatDate(r.createdAt)} · {r.reason}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section>
            <h3 className="mb-2 text-sm font-semibold text-slate-800">History</h3>
            <ul className="max-h-48 space-y-1 overflow-y-auto text-sm">
              {data.history.map((h) => (
                <li key={h.id} className="text-slate-700">
                  <span className="text-slate-500">{formatDateTime(h.createdAt)}</span> · {ACTION_LABEL[h.action] ?? h.action}
                  {h.by ? ` · ${h.by}` : ''}
                </li>
              ))}
            </ul>
          </section>
          <p className="text-xs text-slate-500">Tasks, daily reports, visits and enquiries appear here when those modules are built.</p>
        </div>
      )}
    </Modal>
  );
}

/** Deactivate Officer & Reassignment (A05): choose the replacement, check conflicts, then move everything at once. */
export function DeactivateOfficerModal({ officer, onClose, onDone }: { officer: Officer | null; onClose: () => void; onDone: () => void }) {
  const open = !!officer;
  const options = useAsync(() => officersApi.options(), [officer?.id], open);
  const [replacementId, setReplacementId] = useState('');
  const [preview, setPreview] = useState<DeactivatePreview | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReplacementId('');
    setPreview(null);
    setReason('');
    setError(null);
  }, [officer]);

  async function check(id: string) {
    setReplacementId(id);
    setPreview(null);
    setError(null);
    if (!id) return;
    try {
      setPreview(await officerExtrasApi.previewDeactivate(officer!.id, id));
    } catch (err) {
      setError(toApiError(err).message);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!preview) return setError('Choose the replacement officer');
    if (preview.conflicts.length) return setError('Resolve the conflicts first');
    if (reason.trim().length < 5) return setError('Reason: at least 5 characters');
    setBusy(true);
    setError(null);
    try {
      await officerExtrasApi.deactivate(officer!.id, replacementId, reason.trim());
      toast.success(`${officer!.name} deactivated; work moved to ${preview.replacement.name}`);
      onDone();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={officer ? `Deactivate ${officer.name}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="deactivate-form" variant="danger" loading={busy} disabled={!preview || preview.conflicts.length > 0}>
            Deactivate and reassign
          </Button>
        </>
      }
    >
      <form id="deactivate-form" onSubmit={submit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-slate-600">
          All farmers and distributors of this officer move to the replacement in one step. The officer's sessions end and login is turned
          off. History is kept.
        </p>
        <Select
          searchable
          label="Replacement officer"
          required
          placeholder="Choose an active officer"
          options={(options.data ?? [])
            .filter((o) => o.id !== officer?.id)
            .map((o) => ({ value: o.id, label: `${o.name} (${o.code})${o.designation ? ` · ${o.designation}` : ''}` }))}
          value={replacementId}
          onChange={(e) => check(e.target.value)}
        />
        {preview && (
          <>
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Farmers to move" value={preview.counts.farmers} />
              <Stat label="Distributors to move" value={preview.counts.distributors} />
              <Stat label="Open tasks" value={preview.counts.openTasks} />
            </div>
            {preview.conflicts.length > 0 && (
              <Alert tone="warning">
                {preview.replacement.name} does not cover: {preview.conflicts.map((c) => `${c.name} (${c.farmers} farmer(s))`).join(', ')}.
                Add these Districts to the replacement officer first, or choose another officer.
              </Alert>
            )}
            <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
          </>
        )}
      </form>
    </Modal>
  );
}
