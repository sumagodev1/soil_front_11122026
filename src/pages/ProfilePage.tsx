import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { Eye, EyeOff, Laptop, LogOut, Smartphone } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { meApi, type SessionInfo } from '@/api/me.api';
import { tokenStore } from '@/api/tokenStore';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { PasswordRules } from '@/components/common/PasswordRules';
import { Spinner } from '@/components/common/Spinner';
import { Tabs } from '@/components/common/Tabs';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { userUpdated } from '@/features/auth/authSlice';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, timeAgo } from '@/lib/format';
import { passwordIsValid } from '@/lib/passwordRules';
import { describeUserAgent } from '@/lib/userAgent';
import { hasErrors, orNull, PHONE_RE } from '@/lib/validators';
import { UserAvatar } from './users/UserAvatar';

type Tab = 'details' | 'password' | 'sessions';

/** Self-service: edit your details, change your password, and see or end your sessions. */
export function ProfilePage() {
  const user = useAppSelector((s) => s.auth.user)!;
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get('tab');
  const tab: Tab = raw === 'password' || raw === 'sessions' ? raw : 'details';

  return (
    <>
      <PageHeader title="My profile" description="Your details, password and signed-in devices." />
      <div className="grid gap-6 lg:grid-cols-[18rem_1fr]">
        <aside className="h-fit rounded-xl bg-white p-5 ring-1 ring-slate-200">
          <div className="flex items-center gap-3">
            <UserAvatar user={user} size="lg" />
            <div className="min-w-0">
              <p className="truncate font-semibold text-slate-900">
                {user.firstName} {user.lastName ?? ''}
              </p>
              <p className="truncate text-sm text-slate-500">@{user.username}</p>
            </div>
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <Info label="Email">{user.email}</Info>
            <Info label="Roles">
              {user.roles.length ? (
                <div className="flex flex-wrap gap-1">
                  {user.roles.map((r) => (
                    <Badge key={r.id} tone="brand">
                      {r.name}
                    </Badge>
                  ))}
                </div>
              ) : (
                'None'
              )}
            </Info>
            <Info label="Last sign-in">{user.lastLoginAt ? formatDateTime(user.lastLoginAt) : '—'}</Info>
          </dl>
          <p className="mt-5 text-xs text-slate-500">Your email, username and roles can be changed only by an administrator.</p>
        </aside>

        <div className="min-w-0">
          <Tabs<Tab>
            value={tab}
            onChange={(t) => setSearchParams(t === 'details' ? {} : { tab: t })}
            items={[
              { value: 'details', label: 'Details' },
              { value: 'password', label: 'Password' },
              { value: 'sessions', label: 'Sessions' },
            ]}
          />
          <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
            {tab === 'details' && <DetailsForm />}
            {tab === 'password' && <PasswordForm />}
            {tab === 'sessions' && <Sessions />}
          </div>
        </div>
      </div>
    </>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 break-words text-slate-800">{children}</dd>
    </div>
  );
}

// ------------------------------------------------------------------ details

type DetailErrors = Partial<Record<'firstName' | 'lastName' | 'phone' | 'avatarUrl', string>>;

function DetailsForm() {
  const user = useAppSelector((s) => s.auth.user)!;
  const dispatch = useAppDispatch();
  const [firstName, setFirstName] = useState(user.firstName);
  const [lastName, setLastName] = useState(user.lastName ?? '');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl ?? '');
  const [errors, setErrors] = useState<DetailErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty =
    firstName.trim() !== user.firstName ||
    orNull(lastName) !== user.lastName ||
    orNull(phone) !== user.phone ||
    orNull(avatarUrl) !== user.avatarUrl;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: DetailErrors = {};
    if (!firstName.trim()) fe.firstName = 'First name is required';
    else if (firstName.trim().length > 100) fe.firstName = 'At most 100 characters';
    if (lastName.trim().length > 100) fe.lastName = 'At most 100 characters';
    if (phone.trim() && !PHONE_RE.test(phone.trim())) fe.phone = 'Invalid phone number';
    if (avatarUrl.trim()) {
      try {
        const u = new URL(avatarUrl.trim());
        if (u.protocol !== 'https:' && u.protocol !== 'http:') fe.avatarUrl = 'Must be an http(s) URL';
      } catch {
        fe.avatarUrl = 'Enter a full URL, e.g. https://…';
      }
      if (avatarUrl.trim().length > 500) fe.avatarUrl = 'At most 500 characters';
    }
    setErrors(fe);
    if (hasErrors(fe)) return;

    setSaving(true);
    setError(null);
    try {
      const updated = await meApi.updateProfile({
        firstName: firstName.trim(),
        lastName: orNull(lastName),
        phone: orNull(phone),
        avatarUrl: orNull(avatarUrl),
      });
      dispatch(userUpdated(updated));
      toast.success('Profile saved');
    } catch (err) {
      const apiErr = toApiError(err);
      const f = apiErr.fieldErrors;
      setErrors({ firstName: f.firstName, lastName: f.lastName, phone: f.phone, avatarUrl: f.avatarUrl });
      setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-xl space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="First name"
          required
          value={firstName}
          maxLength={100}
          onChange={(e) => setFirstName(e.target.value)}
          error={errors.firstName}
          autoComplete="given-name"
        />
        <TextField
          label="Last name"
          value={lastName}
          maxLength={100}
          onChange={(e) => setLastName(e.target.value)}
          error={errors.lastName}
          autoComplete="family-name"
        />
      </div>
      <TextField
        label="Phone"
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={errors.phone}
        autoComplete="tel"
        hint="Optional, e.g. +91 98765 43210"
      />
      <div className="flex items-start gap-3">
        <div className="flex-1">
          <TextField
            label="Avatar URL"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            error={errors.avatarUrl}
            hint="Optional. A link to an image; leave empty to show your initials."
            type="url"
          />
        </div>
        <div className="mt-6">
          <UserAvatar
            user={{
              firstName: firstName || user.firstName,
              lastName: orNull(lastName),
              avatarUrl: errors.avatarUrl ? null : orNull(avatarUrl),
            }}
          />
        </div>
      </div>
      <div className="flex gap-2 pt-2">
        <Button type="submit" loading={saving} disabled={!dirty}>
          Save changes
        </Button>
        {dirty && (
          <Button
            variant="secondary"
            disabled={saving}
            onClick={() => {
              setFirstName(user.firstName);
              setLastName(user.lastName ?? '');
              setPhone(user.phone ?? '');
              setAvatarUrl(user.avatarUrl ?? '');
              setErrors({});
              setError(null);
            }}
          >
            Discard
          </Button>
        )}
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ password

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'currentPassword' | 'newPassword' | 'confirmPassword', string>>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: typeof errors = {};
    if (!current) fe.currentPassword = 'Enter your current password';
    if (!passwordIsValid(next)) fe.newPassword = 'The new password does not meet the rules below';
    else if (next === current) fe.newPassword = 'Must differ from the current password';
    if (confirm !== next) fe.confirmPassword = 'Passwords do not match';
    setErrors(fe);
    if (hasErrors(fe)) return;

    setSaving(true);
    setError(null);
    setDone(null);
    try {
      const r = await meApi.changePassword(current, next, confirm);
      // This session stays signed in with a fresh access token; every other session was revoked.
      tokenStore.set(r.accessToken);
      setDone(r.sessionsRevoked);
      setCurrent('');
      setNext('');
      setConfirm('');
      toast.success('Password changed');
    } catch (err) {
      const apiErr = toApiError(err);
      const f = apiErr.fieldErrors;
      setErrors({ currentPassword: f.currentPassword, newPassword: f.newPassword, confirmPassword: f.confirmPassword });
      setError(apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  const type = show ? 'text' : 'password';
  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-4">
      {error && <Alert tone="error">{error}</Alert>}
      {done !== null && (
        <Alert tone="success">
          Password changed. {done > 0 ? `${done} other session(s) were signed out.` : 'You had no other sessions.'} This device stays signed
          in.
        </Alert>
      )}
      <TextField
        label="Current password"
        required
        type={type}
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        error={errors.currentPassword}
        autoComplete="current-password"
      />
      <TextField
        label="New password"
        required
        type={type}
        value={next}
        onChange={(e) => setNext(e.target.value)}
        error={errors.newPassword}
        autoComplete="new-password"
      />
      <PasswordRules value={next} />
      <TextField
        label="Confirm new password"
        required
        type={type}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        error={errors.confirmPassword}
        autoComplete="new-password"
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />} {show ? 'Hide passwords' : 'Show passwords'}
      </button>
      <p className="text-xs text-slate-500">Changing your password signs you out everywhere except this device.</p>
      <Button type="submit" loading={saving}>
        Change password
      </Button>
    </form>
  );
}

// ------------------------------------------------------------------ sessions

function Sessions() {
  const sessions = useAsync(() => meApi.sessions(), []);
  const [revoking, setRevoking] = useState<SessionInfo | 'others' | null>(null);
  const list = sessions.data ?? [];
  const others = list.filter((s) => !s.current);

  // Keep the "last active" times fresh while the tab is open.
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  if (sessions.loading && !sessions.data) {
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" />
      </div>
    );
  }
  if (sessions.error) return <Alert tone="error">{sessions.error}</Alert>;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">
          {list.length} active session(s). A session lasts until you sign out or its refresh token expires.
        </p>
        {others.length > 0 && (
          <Button variant="secondary" onClick={() => setRevoking('others')}>
            <LogOut className="size-4" /> Sign out other sessions
          </Button>
        )}
      </div>
      <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-200">
        {list.map((s) => {
          const ua = describeUserAgent(s.userAgent);
          const Icon = ua.mobile ? Smartphone : Laptop;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
              <Icon className="size-5 shrink-0 text-slate-400" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">
                    {ua.browser} on {ua.os}
                  </span>
                  {s.current && <Badge tone="green">This device</Badge>}
                </div>
                <p className="mt-0.5 text-xs text-slate-500" title={s.userAgent ?? undefined}>
                  {s.ipAddress ?? 'Unknown IP'} · signed in {formatDateTime(s.signedInAt)} · active {timeAgo(s.lastActiveAt)}
                </p>
              </div>
              {!s.current && (
                <Button variant="ghost" className="text-red-600 hover:bg-red-50" onClick={() => setRevoking(s)}>
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!revoking}
        onClose={() => setRevoking(null)}
        title={revoking === 'others' ? 'Sign out other sessions' : 'Sign out session'}
        confirmLabel="Sign out"
        message={
          revoking === 'others'
            ? `Sign out ${others.length} other session(s)? Those devices must sign in again. This device stays signed in.`
            : revoking &&
              `Sign out ${describeUserAgent(revoking.userAgent).browser} on ${describeUserAgent(revoking.userAgent).os} (${revoking.ipAddress ?? 'unknown IP'})? It must sign in again.`
        }
        onConfirm={async () => {
          const targets = revoking === 'others' ? others : [revoking!];
          // Each revoke is independent; report how many succeeded even if one fails.
          const results = await Promise.allSettled(targets.map((t) => meApi.revokeSession(t.id)));
          const failed = results.filter((r) => r.status === 'rejected').length;
          sessions.reload();
          if (failed) throw new Error(`${targets.length - failed} signed out, ${failed} failed. Try again.`);
          toast.success(targets.length > 1 ? `${targets.length} sessions signed out` : 'Session signed out');
        }}
      />
    </>
  );
}
