import { useEffect, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { usersApi, type User } from '@/api/users.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { PasswordRules } from '@/components/common/PasswordRules';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { fullName } from '@/lib/format';
import { passwordIsValid } from '@/lib/passwordRules';

/** Administrator sets a new password. The API signs the user out everywhere and unlocks the account. */
export function ResetPasswordModal({ user, onClose }: { user: User | null; onClose: () => void }) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ password?: string; confirm?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPassword('');
    setConfirm('');
    setErrors({});
    setError(null);
  }, [user]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    const next: typeof errors = {};
    if (!passwordIsValid(password)) next.password = 'The password does not meet all the rules';
    if (confirm !== password) next.confirm = 'Passwords do not match';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    setError(null);
    try {
      await usersApi.resetPassword(user.id, password, confirm);
      toast.success(`Password reset for ${fullName(user)}. They have been signed out of all devices.`);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!user}
      onClose={onClose}
      busy={saving}
      size="sm"
      title="Reset password"
      description={user ? `Set a new password for ${fullName(user)} (${user.email}).` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="reset-pw-form" loading={saving}>
            Reset password
          </Button>
        </>
      }
    >
      <form id="reset-pw-form" onSubmit={onSubmit} noValidate className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        <TextField
          label="New password"
          required
          type="password"
          autoComplete="new-password"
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
        <p className="text-xs text-slate-500">All of the user's sessions are ended.</p>
      </form>
    </Modal>
  );
}
