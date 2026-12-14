import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { authApi } from '@/api/auth.api';
import { toApiError } from '@/api/errors';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { TextField } from '@/components/common/TextField';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';
import { passwordIsValid } from '@/lib/passwordRules';
import { PasswordRules } from '@/components/common/PasswordRules';

export function ResetPasswordPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  // Read the token once, then remove it from the address bar so it is not left in history/screenshots.
  const [token] = useState(() => params.get('token') ?? '');
  useEffect(() => {
    if (params.has('token')) setParams({}, { replace: true });
  }, [params, setParams]);

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!token) {
    return (
      <AuthLayout title="Reset link missing">
        <div className="space-y-4">
          <Alert tone="error">This page needs the link from your reset email. Request a new one below.</Alert>
          <Link to="/forgot-password" className="block text-center text-sm font-medium text-brand-600">
            Request a new link
          </Link>
        </div>
      </AuthLayout>
    );
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!passwordIsValid(password)) next.password = 'The password does not meet all the rules below';
    if (confirm !== password) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    setError(null);
    try {
      await authApi.resetPassword(token, password, confirm);
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (err) {
      const e2 = toApiError(err);
      if (e2.code === 'INVALID_RESET_TOKEN') setError('This reset link is invalid, expired or already used. Request a new one.');
      else if (e2.code === 'VALIDATION_ERROR') setError(Object.values(e2.fieldErrors)[0] ?? e2.message);
      else setError(e2.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Choose a new password" subtitle="All your other sessions will be signed out">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && (
          <Alert tone="error">
            {error}{' '}
            <Link to="/forgot-password" className="font-medium underline">
              Request a new link
            </Link>
          </Alert>
        )}
        <TextField
          label="New password"
          required
          type="password"
          autoComplete="new-password"
          autoFocus
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <PasswordRules value={password} />
        <TextField
          label="Confirm new password"
          required
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          error={errors.confirm}
        />
        <Button type="submit" loading={submitting} className="w-full">
          Reset password
        </Button>
      </form>
    </AuthLayout>
  );
}
