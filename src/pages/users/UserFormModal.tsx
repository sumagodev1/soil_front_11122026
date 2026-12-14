import { useEffect, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { usersApi, type UpdateUserInput, type User } from '@/api/users.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { PasswordRules } from '@/components/common/PasswordRules';
import { TextField } from '@/components/common/TextField';
import { RolePicker } from '@/components/access/RolePicker';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useRoleOptions } from '@/hooks/useRoleOptions';
import { passwordIsValid } from '@/lib/passwordRules';
import { hasErrors, orNull, validateUserProfile } from '@/lib/validators';

interface Props {
  open: boolean;
  onClose: () => void;
  /** Edit this user; omit to create a new one. */
  user?: User | null;
  onSaved: (user: User) => void;
}

const EMPTY = { firstName: '', lastName: '', username: '', email: '', phone: '', password: '', isActive: true, roleIds: [] as string[] };
type FormState = typeof EMPTY;
type FieldErrors = Partial<Record<keyof FormState, string>>;

/**
 * Create or edit a user. Editing changes profile fields only (roles, status and password have
 * their own actions and audit entries), and only the changed fields are sent.
 */
export function UserFormModal({ open, onClose, user, onSaved }: Props) {
  const editing = !!user;
  const { isSuperAdmin } = useCan();
  const roleOptions = useRoleOptions();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setForm(
      user
        ? {
            ...EMPTY,
            firstName: user.firstName,
            lastName: user.lastName ?? '',
            username: user.username,
            email: user.email,
            phone: user.phone ?? '',
          }
        : EMPTY,
    );
  }, [open, user]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: FieldErrors = validateUserProfile(form);
    if (!editing && !passwordIsValid(form.password)) next.password = 'The password does not meet all the rules';
    setErrors(next);
    if (hasErrors(next)) return;

    setSaving(true);
    setFormError(null);
    try {
      let saved: User;
      if (user) {
        const patch: UpdateUserInput = {};
        if (form.firstName.trim() !== user.firstName) patch.firstName = form.firstName.trim();
        if (orNull(form.lastName) !== user.lastName) patch.lastName = orNull(form.lastName);
        if (form.username.trim() !== user.username) patch.username = form.username.trim();
        if (form.email.trim().toLowerCase() !== user.email) patch.email = form.email.trim();
        if (orNull(form.phone) !== user.phone) patch.phone = orNull(form.phone);
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        saved = await usersApi.update(user.id, patch);
        toast.success('User updated');
      } else {
        saved = await usersApi.create({
          firstName: form.firstName.trim(),
          lastName: orNull(form.lastName),
          username: form.username.trim(),
          email: form.email.trim(),
          phone: orNull(form.phone),
          password: form.password,
          isActive: form.isActive,
          roleIds: form.roleIds,
        });
        toast.success(`User ${saved.username} created`);
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const fields = apiErr.fieldErrors as FieldErrors;
      if (hasErrors(fields)) setErrors(fields);
      // 409 = email or username already used.
      setFormError(apiErr.code === 'VALIDATION_ERROR' ? 'Please correct the highlighted fields.' : apiErr.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="lg"
      title={editing ? `Edit ${user!.firstName}` : 'Add user'}
      description={editing ? 'Profile details. Roles, status and password are changed from the row actions.' : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="user-form" loading={saving}>
            {editing ? 'Save changes' : 'Create user'}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="First name"
            required
            value={form.firstName}
            onChange={(e) => set('firstName', e.target.value)}
            error={errors.firstName}
            maxLength={100}
          />
          <TextField
            label="Last name"
            value={form.lastName}
            onChange={(e) => set('lastName', e.target.value)}
            error={errors.lastName}
            maxLength={100}
          />
          <TextField
            label="Username"
            required
            value={form.username}
            onChange={(e) => set('username', e.target.value)}
            error={errors.username}
            autoComplete="off"
            maxLength={50}
          />
          <TextField
            label="Email"
            required
            type="email"
            value={form.email}
            onChange={(e) => set('email', e.target.value)}
            error={errors.email}
            autoComplete="off"
            maxLength={255}
          />
          <TextField
            label="Phone"
            type="tel"
            value={form.phone}
            onChange={(e) => set('phone', e.target.value)}
            error={errors.phone}
            hint="Optional"
          />
        </div>

        {!editing && (
          <>
            <div className="space-y-2">
              <TextField
                label="Initial password"
                required
                type="password"
                value={form.password}
                onChange={(e) => set('password', e.target.value)}
                error={errors.password}
                autoComplete="new-password"
                hint="Share it with the user securely; they can change it after signing in."
              />
              <PasswordRules value={form.password} />
            </div>
            <Checkbox
              label="Active"
              description="Inactive users cannot sign in."
              checked={form.isActive}
              onChange={(e) => set('isActive', e.target.checked)}
            />
            {roleOptions.available && (
              <div>
                <label htmlFor="user-form-roles" className="mb-1.5 block text-sm font-medium text-slate-700">
                  Roles
                </label>
                <RolePicker
                  inputId="user-form-roles"
                  roles={roleOptions.roles}
                  loading={roleOptions.loading}
                  value={form.roleIds}
                  onChange={(ids) => set('roleIds', ids)}
                  actorIsSuperAdmin={isSuperAdmin}
                />
              </div>
            )}
          </>
        )}
      </form>
    </Modal>
  );
}
