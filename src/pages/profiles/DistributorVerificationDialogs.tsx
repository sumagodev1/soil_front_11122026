import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { toApiError } from '@/api/errors';
import {
  changeRequestsApi,
  fieldLabel,
  SENSITIVE_FIELDS,
  verificationApi,
  type ChangeRequest,
  type DistributorFullProfile,
  type SensitiveFields,
} from '@/api/verification.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { BusinessProfileView, ChangeStatusBadge, DocumentPreview, MapLink } from './BusinessProfileParts';

/** Review of a Distributor's business profile and of a change request, with Approve / Reject (Admin Panel §8.2–8.3). */

type Failure = { message: string; conflict: boolean };
const failure = (err: unknown): Failure => {
  const e = toApiError(err);
  return { message: e.message, conflict: e.status === 409 };
};
const REMARKS_MIN = 5;
const REMARKS_MAX = 500;

/**
 * Approve / reject state shared by both dialogs. Reject first opens the remarks box; the second
 * click sends it. Both send the record's updatedAt so a change made meanwhile answers 409.
 */
function useDecision() {
  const [rejecting, setRejecting] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | undefined>();
  const [error, setError] = useState<Failure | null>(null);
  const [busy, setBusy] = useState<'approve' | 'reject' | null>(null);
  const reset = useCallback(() => {
    setRejecting(false);
    setRemarks('');
    setRemarksError(undefined);
    setError(null);
    setBusy(null);
  }, []);

  async function run(kind: 'approve' | 'reject', call: (remarks: string) => Promise<unknown>) {
    if (kind === 'reject') {
      if (!rejecting) return setRejecting(true);
      const r = remarks.trim();
      if (r.length < REMARKS_MIN || r.length > REMARKS_MAX)
        return setRemarksError(`Give the reason (${REMARKS_MIN}–${REMARKS_MAX} characters). The Distributor sees it.`);
    }
    setRemarksError(undefined);
    setError(null);
    setBusy(kind);
    try {
      await call(remarks.trim());
    } catch (err) {
      setError(failure(err));
    } finally {
      setBusy(null);
    }
  }
  return { rejecting, setRejecting, remarks, setRemarks, remarksError, error, setError, busy, reset, run };
}
type Decision = ReturnType<typeof useDecision>;

function DecisionError({ error, onReload }: { error: Failure | null; onReload: () => void }) {
  if (!error) return null;
  return (
    <Alert tone="error">
      {error.message}
      {error.conflict && (
        <Button variant="ghost" className="ml-2 px-2 py-0.5" onClick={onReload}>
          Reload
        </Button>
      )}
    </Alert>
  );
}

function RemarksBox({ d, what }: { d: Decision; what: string }) {
  if (!d.rejecting) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/40 p-4">
      <TextArea
        label="Reason for rejection"
        required
        data-autofocus
        value={d.remarks}
        onChange={(e) => d.setRemarks(e.target.value)}
        error={d.remarksError}
        hint={`${REMARKS_MIN}–${REMARKS_MAX} characters. The Distributor is notified with this reason; ${what}`}
        maxLength={REMARKS_MAX}
        rows={3}
      />
    </div>
  );
}

function DecisionFooter({
  d,
  canApprove,
  canReject,
  onApprove,
  onReject,
  onClose,
  approveLabel = 'Approve',
}: {
  d: Decision;
  canApprove: boolean;
  canReject: boolean;
  onApprove: () => void;
  onReject: () => void;
  onClose: () => void;
  approveLabel?: string;
}) {
  return (
    <>
      {d.rejecting ? (
        <Button variant="secondary" onClick={() => d.setRejecting(false)} disabled={!!d.busy}>
          Back
        </Button>
      ) : (
        <Button variant="secondary" onClick={onClose} disabled={!!d.busy}>
          Close
        </Button>
      )}
      {canReject && (
        <Button variant="danger" onClick={onReject} loading={d.busy === 'reject'} disabled={!!d.busy}>
          {d.rejecting ? 'Confirm rejection' : 'Reject'}
        </Button>
      )}
      {canApprove && !d.rejecting && (
        <Button onClick={onApprove} loading={d.busy === 'approve'} disabled={!!d.busy}>
          {approveLabel}
        </Button>
      )}
    </>
  );
}

// ── Business profile review ─────────────────────────────────────────────────
/**
 * The full business profile of one Distributor. Approve / Reject appear only while it is Pending
 * Verification and only with distributors:approve / distributors:reject.
 */
export function ProfileReviewModal({
  distributor,
  onClose,
  onDecided,
}: {
  distributor: { id: string; businessName: string; code?: string } | null;
  onClose: () => void;
  onDecided?: (p: DistributorFullProfile) => void;
}) {
  const { can } = useCan();
  const [loaded, setLoaded] = useState<DistributorFullProfile | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const d = useDecision();
  const id = distributor?.id;
  /** The row shown now: a late answer for a row selected earlier is dropped. */
  const currentId = useRef(id);

  const load = useCallback(() => {
    if (!id) return;
    setLoadError(null);
    verificationApi
      .get(id)
      .then((p) => {
        if (currentId.current === id && p.id === id) setLoaded(p);
      })
      .catch((e) => {
        if (currentId.current === id) setLoadError(toApiError(e).message);
      });
  }, [id]);

  useEffect(() => {
    currentId.current = id;
    setLoaded(null);
    d.reset();
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load]);

  // Never show or act on a profile that is not the selected row's.
  const profile = loaded && loaded.id === id ? loaded : null;
  const pending = profile?.verificationStatus === 'PENDING_VERIFICATION';
  const canApprove = pending && can('distributors:approve');
  const canReject = pending && can('distributors:reject');
  const name = profile?.businessName ?? distributor?.businessName ?? '';

  const done = (verb: string) => (next: DistributorFullProfile) => {
    toast.success(`${name}: profile ${verb}`);
    onDecided?.(next);
    onClose();
  };
  const approve = () => {
    if (!profile) return;
    const { id: shownId, updatedAt } = profile;
    return d.run('approve', () => verificationApi.approve(shownId, { expectedUpdatedAt: updatedAt }).then(done('approved')));
  };
  const reject = () => {
    if (!profile) return;
    const { id: shownId, updatedAt } = profile;
    return d.run('reject', (remarks) => verificationApi.reject(shownId, { remarks, expectedUpdatedAt: updatedAt }).then(done('rejected')));
  };

  return (
    <Modal
      open={!!distributor}
      onClose={onClose}
      busy={!!d.busy}
      size="2xl"
      title={distributor ? `Business profile: ${name}${profile || distributor.code ? ` (${profile?.code ?? distributor.code})` : ''}` : ''}
      footer={
        <DecisionFooter
          d={d}
          canApprove={canApprove}
          canReject={canReject}
          onApprove={approve}
          onReject={reject}
          onClose={onClose}
          approveLabel="Approve profile"
        />
      }
    >
      <div className="space-y-4">
        {loadError && <Alert tone="error">{loadError}</Alert>}
        <DecisionError
          error={d.error}
          onReload={() => {
            d.setError(null);
            load();
          }}
        />
        {profile?.pendingChangeRequestId && (
          <Alert tone="info">
            A change request from this Distributor is waiting. Review it under Profile Verification → Change requests.
          </Alert>
        )}
        {profile ? <BusinessProfileView profile={profile} /> : !loadError && <p className="text-sm text-slate-500">Loading…</p>}
        <RemarksBox d={d} what="they can correct the profile and submit it again." />
      </div>
    </Modal>
  );
}

// ── Change request review ───────────────────────────────────────────────────
function shown(v: unknown): ReactNode {
  if (v === null || v === undefined || v === '') return <span className="text-slate-400">Not set</span>;
  return String(v);
}

function ValueCell({ field, values, req }: { field: keyof SensitiveFields; values: Partial<SensitiveFields>; req: ChangeRequest }) {
  const v = values[field];
  if (v === null || v === undefined || v === '') return shown(v);
  if (field === 'villageId') return <>{req.villages.find((x) => x.id === v)?.path ?? String(v)}</>;
  if (field === 'licenseDocKey') return <DocumentPreview fileKey={String(v)} />;
  return shown(v);
}

type Row = { key: string; label: string; previous: ReactNode; current: ReactNode; requested: ReactNode; drifted: boolean };

const norm = (v: unknown) => JSON.stringify(v === undefined || v === '' ? null : v);
/** True when the live value of a field differs from the one recorded with the request. */
const differs = (req: ChangeRequest, f: keyof SensitiveFields) =>
  !!req.current && f in req.current && norm(req.current[f]) !== norm(req.previous[f]);

/**
 * Field | value when requested | current (live) value | requested value. Latitude and longitude form
 * one "Map pin" row with a maps link. drifted = the live value no longer matches the one the
 * Distributor saw (an admin corrected it since).
 */
function changeRows(req: ChangeRequest): Row[] {
  const fields = SENSITIVE_FIELDS.filter((f) => req.fields.includes(f));
  const live = req.current ?? {};
  const rows: Row[] = [];
  let pinDone = false;
  const pin = (lat: number | null | undefined, lng: number | null | undefined) =>
    lat != null && lng != null ? <MapLink lat={lat} lng={lng} /> : shown([lat, lng].filter((x) => x != null).join(', '));
  for (const f of fields) {
    if (f === 'latitude' || f === 'longitude') {
      if (pinDone) continue;
      pinDone = true;
      const { latitude: prevLat, longitude: prevLng } = req.previous;
      const curLat = 'latitude' in live ? live.latitude : prevLat;
      const curLng = 'longitude' in live ? live.longitude : prevLng;
      const newLat = 'latitude' in req.changes ? req.changes.latitude : curLat;
      const newLng = 'longitude' in req.changes ? req.changes.longitude : curLng;
      rows.push({
        key: 'pin',
        label: 'Map pin',
        previous: pin(prevLat, prevLng),
        current: pin(curLat, curLng),
        requested: pin(newLat, newLng),
        drifted: differs(req, 'latitude') || differs(req, 'longitude'),
      });
      continue;
    }
    rows.push({
      key: f,
      label: fieldLabel(f),
      previous: <ValueCell field={f} values={req.previous} req={req} />,
      current: <ValueCell field={f} values={live} req={req} />,
      requested: <ValueCell field={f} values={req.changes} req={req} />,
      drifted: differs(req, f),
    });
  }
  return rows;
}

/** One change request of an approved Distributor: what changes, and Approve / Reject while it is pending. */
export function ChangeRequestModal({
  request,
  onClose,
  onDecided,
}: {
  request: ChangeRequest | null;
  onClose: () => void;
  onDecided?: (r: ChangeRequest) => void;
}) {
  const { can } = useCan();
  const [loaded, setLoaded] = useState<ChangeRequest | null>(request);
  const d = useDecision();
  /** The request shown now: a late reload answer for one opened earlier is dropped. */
  const currentId = useRef(request?.id);

  useEffect(() => {
    currentId.current = request?.id;
    setLoaded(request);
    d.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  async function reload() {
    const id = request?.id;
    if (!id) return;
    d.setError(null);
    try {
      const fresh = await changeRequestsApi.get(id);
      if (currentId.current === id && fresh.id === id) setLoaded(fresh);
    } catch (err) {
      if (currentId.current === id) d.setError(failure(err));
    }
  }

  // Never show or act on a request other than the selected one.
  const req = loaded && loaded.id === request?.id ? loaded : request;
  const pending = req?.status === 'PENDING';
  const canApprove = pending && can('distributors:approve');
  const canReject = pending && can('distributors:reject');
  const rows = req ? changeRows(req) : [];
  const drifted = pending && rows.some((r) => r.drifted);
  const done = (name: string, verb: string) => (next: ChangeRequest) => {
    toast.success(`${name}: change request ${verb}`);
    onDecided?.(next);
    onClose();
  };
  /** Both versions the admin saw: the request's and the live profile's. */
  const versionOf = (r: ChangeRequest) => ({ expectedUpdatedAt: r.updatedAt, expectedProfileUpdatedAt: r.profileUpdatedAt });
  const approve = () => {
    if (!req) return;
    const r = req;
    return d.run('approve', () => changeRequestsApi.approve(r.id, versionOf(r)).then(done(r.distributor.businessName, 'approved')));
  };
  const reject = () => {
    if (!req) return;
    const r = req;
    return d.run('reject', (remarks) =>
      changeRequestsApi.reject(r.id, { remarks, ...versionOf(r) }).then(done(r.distributor.businessName, 'rejected')),
    );
  };

  return (
    <Modal
      open={!!request}
      onClose={onClose}
      busy={!!d.busy}
      size="2xl"
      title={req ? `Change request: ${req.distributor.businessName} (${req.distributor.code})` : ''}
      description={
        req ? `Requested ${formatDateTime(req.createdAt)} by ${req.distributor.ownerName} · ${req.distributor.mobile}` : undefined
      }
      footer={
        <DecisionFooter
          d={d}
          canApprove={canApprove}
          canReject={canReject}
          onApprove={approve}
          onReject={reject}
          onClose={onClose}
          approveLabel="Approve changes"
        />
      }
    >
      {req && (
        <div className="space-y-4 text-sm">
          <DecisionError error={d.error} onReload={reload} />
          <div className="flex flex-wrap items-center gap-2">
            <ChangeStatusBadge status={req.status} />
            {req.decidedAt && (
              <span className="text-slate-500">
                {formatDateTime(req.decidedAt)}
                {req.decidedBy && ` · ${req.decidedBy}`}
              </span>
            )}
          </div>
          {req.status === 'REJECTED' && req.remarks && <Alert tone="error">Rejected: {req.remarks}</Alert>}
          {drifted && (
            <Alert tone="warning">The profile changed after this request was made — check the current values before approving.</Alert>
          )}
          {pending && <p className="text-slate-600">The current values stay in use until the request is approved.</p>}
          <div className="overflow-x-auto rounded-xl ring-1 ring-slate-200">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  {['Field', 'When requested', 'Current value', 'Requested value'].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2 text-left text-xs font-semibold tracking-wide text-slate-500 uppercase">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const warn = pending && r.drifted;
                  return (
                    <tr key={r.key} className={warn ? 'bg-amber-50/60' : undefined}>
                      <th scope="row" className="px-4 py-2 text-left font-medium text-slate-700">
                        {r.label}
                      </th>
                      <td className="px-4 py-2 text-slate-500">{r.previous}</td>
                      <td className="px-4 py-2 text-slate-700">
                        <div className="flex flex-col items-start gap-1">
                          {r.current}
                          {warn && <Badge tone="amber">Changed since the request</Badge>}
                        </div>
                      </td>
                      <td className="px-4 py-2 font-medium text-slate-900">{r.requested}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Distributor's note</p>
            <p className="mt-1 text-slate-800">{req.note || <span className="text-slate-400">No note</span>}</p>
          </div>
          <RemarksBox d={d} what="the current values stay." />
        </div>
      )}
    </Modal>
  );
}
