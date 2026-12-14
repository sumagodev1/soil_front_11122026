import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { authApi } from '@/api/auth.api';
import { toApiError } from '@/api/errors';
import { AuthLayout } from '@/components/layout/AuthLayout';
import { TextField } from '@/components/common/TextField';
import { Button } from '@/components/common/Button';
import { Alert } from '@/components/common/Alert';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string>();
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!EMAIL.test(email.trim())) {
      setFieldError('Enter a valid email address');
      return;
    }
    setFieldError(undefined);
    setError(null);
    setSubmitting(true);
    try {
      await authApi.forgotPassword(email.trim());
      setSent(true); // same answer whether or not the account exists
    } catch (err) {
      const e2 = toApiError(err);
      setError(e2.code === 'TOO_MANY_REQUESTS' ? 'Too many requests. Please try again in a few minutes.' : e2.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="We'll email you a link to choose a new one">
      {sent ? (
        <div className="space-y-4">
          <Alert tone="success">
            If an active account exists for <strong>{email.trim()}</strong>, a reset link is on its way. The link is valid for a limited
            time and can be used once.
          </Alert>
          <BackToLogin />
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <TextField
            label="Email address"
            required
            type="email"
            name="email"
            autoComplete="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldError}
          />
          <Button type="submit" loading={submitting} className="w-full">
            Send reset link
          </Button>
          <BackToLogin />
        </form>
      )}
    </AuthLayout>
  );
}

function BackToLogin() {
  return (
    <Link to="/login" className="flex items-center justify-center gap-1 text-sm font-medium text-slate-600 hover:text-slate-900">
      <ArrowLeft className="size-4" /> Back to sign in
    </Link>
  );
}
