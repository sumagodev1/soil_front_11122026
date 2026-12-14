import { useEffect, useState, type FormEvent } from 'react';
import { Link2, Plus, X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationsApi, type LocationLevel, type LocationOption } from '@/api/locations.api';
import {
  ACCOUNT_STATUS_LABEL,
  PROFILE_STATUS_LABEL,
  VERIFICATION_LABEL,
  type AccountStatus,
  type VerificationStatus,
  type AreaRef,
  type LinkableUser,
  type LinkedUser,
  type ProfileStatus,
  type StatusChange,
} from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';

/** Shared pieces of the Officer, Distributor and Farmer screens. */

const STATUS_TONE: Record<ProfileStatus, BadgeTone> = {
  PENDING: 'amber',
  ACTIVE: 'green',
  REJECTED: 'red',
  SUSPENDED: 'gray',
  DEACTIVATED: 'red',
};
const ACCOUNT_TONE: Record<AccountStatus, BadgeTone> = {
  PENDING_ACTIVATION: 'amber',
  ACTIVE: 'green',
  SUSPENDED: 'gray',
  DEACTIVATED: 'red',
};
const VERIFICATION_TONE: Record<VerificationStatus, BadgeTone> = {
  NOT_STARTED: 'gray',
  DRAFT: 'gray',
  PENDING_VERIFICATION: 'amber',
  APPROVED: 'green',
  REJECTED: 'red',
};

/** Distributor: Account Status (usable?) and Profile Verification Status (business verified?) side by side. */
export function DistributorStatusBadges({
  account,
  verification,
  reason,
  loginEnabled,
}: {
  account: AccountStatus;
  verification: VerificationStatus;
  reason?: string | null;
  loginEnabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone={ACCOUNT_TONE[account]} title={reason ?? undefined}>
        {ACCOUNT_STATUS_LABEL[account]}
      </Badge>
      <span className="text-xs text-slate-500">
        Profile: <Badge tone={VERIFICATION_TONE[verification]}>{VERIFICATION_LABEL[verification]}</Badge>
      </span>
      {loginEnabled === false && <span className="text-xs text-slate-500">Login off</span>}
    </div>
  );
}

export function ProfileStatusBadge({
  status,
  reason,
  loginEnabled,
}: {
  status: ProfileStatus;
  reason?: string | null;
  loginEnabled?: boolean;
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      <Badge tone={STATUS_TONE[status]} title={reason ?? undefined}>
        {PROFILE_STATUS_LABEL[status]}
      </Badge>
      {loginEnabled === false && <span className="text-xs text-slate-500">Login off</span>}
    </div>
  );
}

export const STATUS_FILTER = (['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'DEACTIVATED'] as const).map((s) => ({
  value: s,
  label: PROFILE_STATUS_LABEL[s],
}));

export function LinkedUserCell({ user }: { user: LinkedUser | null }) {
  if (!user) return <span className="text-xs text-slate-400">Not linked</span>;
  return (
    <div className="min-w-28">
      <p className="text-sm text-slate-800">{user.name}</p>
      <p className="text-xs text-slate-500">@{user.username}</p>
    </div>
  );
}

// ── Status change (suspend / reactivate / approve / reject / resubmit / login switch) ──────────────
export interface StatusAction {
  label: string;
  change: StatusChange;
  /** Ask for a reason (required). */
  reason?: boolean;
  tone?: 'danger' | 'primary';
  message: string;
}

export function StatusActionModal({
  target,
  action,
  onClose,
  run,
}: {
  target: string | null;
  action: StatusAction | null;
  onClose: () => void;
  run: (change: StatusChange) => Promise<unknown>;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason('');
    setError(null);
  }, [action]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (action?.reason && reason.trim().length < 3) return setError('Give a reason (at least 3 characters).');
    setBusy(true);
    setError(null);
    try {
      await run({ ...action!.change, ...(action!.reason ? { reason: reason.trim() } : {}) });
      toast.success(`${target}: ${action!.label.toLowerCase()} done`);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!action}
      onClose={onClose}
      busy={busy}
      size="sm"
      title={action ? `${action.label}: ${target}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="status-form" loading={busy} variant={action?.tone === 'danger' ? 'danger' : 'primary'}>
            {action?.label}
          </Button>
        </>
      }
    >
      <form id="status-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-slate-600">{action?.message}</p>
        {action?.reason && (
          <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        )}
      </form>
    </Modal>
  );
}

// ── Link an RBAC user ───────────────────────────────────────────────────────
export function LinkUserModal({
  open,
  roleCode,
  profileLabel,
  current,
  load,
  link,
  onClose,
}: {
  open: boolean;
  roleCode: string;
  profileLabel: string;
  current: LinkedUser | null;
  load: (search?: string) => Promise<LinkableUser[]>;
  link: (userId: string | null) => Promise<unknown>;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const users = useAsync(() => load(search || undefined), [search, open], open);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setSearch('');
    setError(null);
  }, [open]);

  async function choose(userId: string | null) {
    setBusy(true);
    setError(null);
    try {
      await link(userId);
      toast.success(userId ? 'User linked' : 'User unlinked');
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
      size="md"
      title={`Login user for ${profileLabel}`}
      description={`Only users who hold the ${roleCode} role and have no ${roleCode.toLowerCase()} profile yet are listed. Create the user and assign the role in Users first.`}
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {current && (
          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
            <LinkedUserCell user={current} />
            <Button variant="secondary" onClick={() => choose(null)} disabled={busy}>
              Unlink
            </Button>
          </div>
        )}
        <SearchInput value={search} onChange={setSearch} placeholder="Search username, email or name" />
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
          {users.loading && <li className="px-3 py-4 text-sm text-slate-500">Loading…</li>}
          {users.error && <li className="px-3 py-4 text-sm text-red-600">{users.error}</li>}
          {users.data?.length === 0 && (
            <li className="px-3 py-4 text-sm text-slate-500">No users with the {roleCode} role are free to link.</li>
          )}
          {users.data?.map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">
                  {u.name} <span className="font-normal text-slate-500">@{u.username}</span>
                </p>
                <p className="truncate text-xs text-slate-500">{u.email}</p>
              </div>
              <Button onClick={() => choose(u.id)} disabled={busy}>
                <Link2 className="size-4" /> Link
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  );
}

// ── Location pickers ────────────────────────────────────────────────────────
const RANK: Record<LocationLevel, number> = { STATE: 0, DIVISION: 1, DISTRICT: 2, TALUKA: 3, VILLAGE: 4 };

interface Step {
  options: LocationOption[];
  selected: string;
}

/**
 * Cascading selects from State down to `target` (Division is skipped when a State has Districts
 * directly). Calls `onPick` with the chosen location and its path when the target level is reached.
 */
export function LocationCascade({
  target,
  onPick,
  resetOnPick,
}: {
  target: LocationLevel;
  onPick: (loc: LocationOption, path: string[]) => void;
  /** Clear the last select after a pick (for adding several areas). */
  resetOnPick?: boolean;
}) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<string | null>(null);
  const keep = (opts: LocationOption[]) => opts.filter((o) => RANK[o.level] <= RANK[target]);

  useEffect(() => {
    locationsApi
      .options('root')
      .then((o) => setSteps([{ options: keep(o), selected: '' }]))
      .catch((e) => setError(toApiError(e).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  async function select(i: number, id: string) {
    const next = steps.slice(0, i + 1).map((s, j) => (j === i ? { ...s, selected: id } : s));
    setSteps(next);
    if (!id) return;
    const opt = steps[i]!.options.find((o) => o.id === id)!;
    if (opt.level === target) {
      const path = next.map((s) => s.options.find((o) => o.id === s.selected)?.name ?? '').reverse();
      onPick(opt, path);
      if (resetOnPick) setSteps(next.map((s, j) => (j === i ? { ...s, selected: '' } : s)));
      return;
    }
    try {
      const children = keep(await locationsApi.options(id));
      setSteps([...next, { options: children, selected: '' }]);
    } catch (e) {
      setError(toApiError(e).message);
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {steps.map((s, i) => {
        const levels = [...new Set(s.options.map((o) => LEVEL_LABEL[o.level]))].join(' / ') || 'Location';
        return (
          <Select
            searchable
            key={i}
            aria-label={levels}
            placeholder={s.options.length ? `Choose ${levels}` : 'Nothing active here'}
            disabled={!s.options.length}
            options={s.options.map((o) => ({ value: o.id, label: o.name }))}
            value={s.selected}
            onChange={(e) => void select(i, e.target.value)}
          />
        );
      })}
    </div>
  );
}

/** Several areas of one level, as removable chips, plus a cascade to add more. */
export function AreaListPicker({
  label,
  level,
  value,
  onChange,
  error,
  hint,
  required,
}: {
  label: string;
  level: LocationLevel;
  value: AreaRef[];
  onChange: (v: AreaRef[]) => void;
  error?: string;
  hint?: string;
  /** Mandatory: a red "*" after the label (the form keeps its own check). */
  required?: boolean;
}) {
  return (
    <fieldset>
      <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', required && REQUIRED_MARK)}>{label}</legend>
      <div className="mb-2 flex min-h-9 flex-wrap gap-1.5 rounded-lg border border-dashed border-slate-300 p-1.5">
        {value.length === 0 && <span className="px-1.5 py-1 text-sm text-slate-400">None chosen</span>}
        {value.map((a) => (
          <span
            key={a.id}
            className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-sm text-brand-800 ring-1 ring-brand-100"
          >
            {a.name}
            <button
              type="button"
              aria-label={`Remove ${a.name}`}
              onClick={() => onChange(value.filter((x) => x.id !== a.id))}
              className="rounded-full p-0.5 hover:bg-brand-100"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
      </div>
      <p className="mb-1.5 flex items-center gap-1 text-xs text-slate-500">
        <Plus className="size-3.5" /> Add a {LEVEL_LABEL[level].toLowerCase()}:
      </p>
      <LocationCascade
        target={level}
        resetOnPick
        onPick={(o) => !value.some((v) => v.id === o.id) && onChange([...value, { id: o.id, name: o.name, code: o.code, level: o.level }])}
      />
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-500">{hint}</p> : null}
    </fieldset>
  );
}

export const fullName = (first: string, last: string | null) => [first, last].filter(Boolean).join(' ');
export const MOBILE_RE = /^[6-9]\d{9}$/;
export const cleanMobile = (v: string) =>
  v
    .trim()
    .replace(/^(\+91|0)/, '')
    .replace(/[\s-]/g, '');
