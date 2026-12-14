import { useState, type FormEvent, type KeyboardEvent } from 'react';
import { CircleArrowRight, Lock, Mail } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useAppDispatch, useAppSelector } from '@/app/hooks';
import { login } from '@/features/auth/authThunks';
import { noticeCleared } from '@/features/auth/authSlice';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { TextField } from '@/components/common/TextField';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';
import { Checkbox } from '@/components/common/Checkbox';

/**
 * "Remember me" keeps the email or username (never the password) on this device, so the next
 * sign-in only needs the password.
 */
const REMEMBER_KEY = 'sc.rememberedIdentifier';
const remembered = () => {
  try {
    return localStorage.getItem(REMEMBER_KEY) ?? '';
  } catch {
    return '';
  }
};

export function LoginPage() {
  const dispatch = useAppDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const notice = useAppSelector((s) => s.auth.notice);
  const resetDone = (location.state as { passwordReset?: boolean } | null)?.passwordReset;

  const [identifier, setIdentifier] = useState(remembered);
  const [remember, setRemember] = useState(() => remembered() !== '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ identifier?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** Caps Lock is the most common reason a correct password is rejected: say so before it happens. */
  const [capsLock, setCapsLock] = useState(false);
  const [showContact, setShowContact] = useState(false);
  const checkCapsLock = (e: KeyboardEvent<HTMLInputElement>) => setCapsLock(e.getModifierState?.('CapsLock') ?? false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!identifier.trim()) next.identifier = 'Enter your email or username';
    if (!password) next.password = 'Enter your password';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    setFormError(null);
    dispatch(noticeCleared());
    const result = await dispatch(login({ identifier: identifier.trim(), password }));
    setSubmitting(false);
    if (login.rejected.match(result)) {
      setFormError(result.payload ?? 'Sign-in failed');
      setPassword('');
      return;
    }
    try {
      if (remember) localStorage.setItem(REMEMBER_KEY, identifier.trim());
      else localStorage.removeItem(REMEMBER_KEY);
    } catch {
      // Storage blocked (private mode): nothing to remember.
    }
    const from = (location.state as { from?: string } | null)?.from;
    navigate(from && from !== '/login' ? from : '/dashboard', { replace: true });
  }

  return (
    <AuthLayout title="Sign in" subtitle="Use your email address or username">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {resetDone && <Alert tone="success">Your password was reset. Sign in with your new password.</Alert>}
        {notice && !formError && <Alert tone="info">{notice}</Alert>}
        {formError && <Alert tone="error">{formError}</Alert>}

        <TextField
          label="Email or username"
          required
          hideLabel
          placeholder="Email or username"
          icon={Mail}
          name="identifier"
          autoComplete="username"
          autoFocus={!identifier}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          error={errors.identifier}
        />
        <div>
          <TextField
            label="Password"
            required
            hideLabel
            placeholder="Password"
            icon={Lock}
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus={!!identifier}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={checkCapsLock}
            onKeyUp={checkCapsLock}
            onBlur={() => setCapsLock(false)}
            error={errors.password}
            hint={capsLock ? 'Caps Lock is on' : undefined}
          />
          <div className="mt-3 flex items-center justify-between gap-3">
            <Checkbox
              label={<span className="text-sm text-slate-600">Remember me</span>}
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              title="Keep my email or username on this device"
            />
            <Link to="/forgot-password" className="text-sm font-medium text-brand-700 hover:text-brand-800 hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>
        <Button
          type="submit"
          loading={submitting}
          className="auth-shine w-full rounded-full! py-3! text-base! shadow-md shadow-brand-900/20"
        >
          {!submitting && <CircleArrowRight className="size-5" aria-hidden />} Sign in
        </Button>
        <p className="text-center text-sm text-slate-600">
          Don’t have an account?{' '}
          <button
            type="button"
            className="font-semibold text-brand-700 hover:underline"
            aria-expanded={showContact}
            onClick={() => setShowContact((v) => !v)}
          >
            Contact Admin
          </button>
        </p>
        {showContact && (
          <p className="rounded-lg bg-brand-50 px-3 py-2 text-center text-xs text-brand-900" role="status">
            Accounts are created by your administrator. Ask them to add you; you will get your sign-in details from them.
          </p>
        )}
      </form>
    </AuthLayout>
  );
}
