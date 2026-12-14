import { useEffect, useState, type FormEvent } from 'react';
import { toApiError } from '@/api/errors';
import { rolesApi, type Role } from '@/api/roles.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { hasErrors, orNull, ROLE_CODE_RE } from '@/lib/validators';

interface Props {
  open: boolean;
  onClose: () => void;
  role?: Role | null;
  onSaved: (role: Role, created: boolean) => void;
}

type Fields = { name: string; code: string; description: string; isActive: boolean };
type Errors = Partial<Record<'name' | 'code' | 'description', string>>;

/** "Content Editor" -> "CONTENT_EDITOR" */
const toCode = (name: string) =>
  name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^[^A-Z]+/, '')
    .replace(/_+$/, '')
    .slice(0, 50);

/**
 * Edit a role's name and description (new roles are made in NewRoleWizard).
 * The code is permanent: it is what code and seeders refer to.
 */
export function RoleFormModal({ open, onClose, role, onSaved }: Props) {
  const editing = !!role;
  const [form, setForm] = useState<Fields>({ name: '', code: '', description: '', isActive: true });
  const [codeTouched, setCodeTouched] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setFormError(null);
    setCodeTouched(false);
    setForm(
      role
        ? { name: role.name, code: role.code, description: role.description ?? '', isActive: role.isActive }
        : { name: '', code: '', description: '', isActive: true },
    );
  }, [open, role]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const next: Errors = {};
    const name = form.name.trim();
    if (name.length < 2 || name.length > 100) next.name = 'Name must be 2–100 characters';
    if (!editing) {
      if (form.code.length < 2) next.code = 'Code must be at least 2 characters';
      else if (!ROLE_CODE_RE.test(form.code)) next.code = 'A–Z, 0–9 and _ only, starting with a letter';
    }
    if (form.description.length > 500) next.description = 'At most 500 characters';
    setErrors(next);
    if (hasErrors(next)) return;

    setSaving(true);
    setFormError(null);
    try {
      if (role) {
        const patch: { name?: string; description?: string | null } = {};
        if (name !== role.name) patch.name = name;
        if (orNull(form.description) !== role.description) patch.description = orNull(form.description);
        if (Object.keys(patch).length === 0) {
          onClose();
          return;
        }
        const saved = await rolesApi.update(role.id, patch);
        toast.success('Role updated');
        onSaved(saved, false);
      } else {
        const saved = await rolesApi.create({
          name,
          code: form.code,
          description: orNull(form.description),
          isActive: form.isActive,
          permissions: [],
        });
        toast.success(`Role ${saved.name} created. Now choose its permissions and sidebar menus.`);
        onSaved(saved, true);
      }
      onClose();
    } catch (err) {
      const apiErr = toApiError(err);
      const fields = apiErr.fieldErrors as Errors;
      if (hasErrors(fields)) setErrors(fields);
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
      title={editing ? `Edit ${role!.name}` : 'New role'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="role-form" loading={saving}>
            {editing ? 'Save changes' : 'Create role'}
          </Button>
        </>
      }
    >
      <form id="role-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <Alert tone="error">{formError}</Alert>}
        <TextField
          label="Name"
          required
          value={form.name}
          maxLength={100}
          disabled={editing && role!.isSystem}
          hint={editing && role!.isSystem ? 'System roles cannot be renamed.' : undefined}
          error={errors.name}
          onChange={(e) => {
            const name = e.target.value;
            setForm((f) => ({ ...f, name, code: editing || codeTouched ? f.code : toCode(name) }));
          }}
        />
        <TextField
          label="Code"
          required={!editing}
          value={form.code}
          maxLength={50}
          disabled={editing}
          error={errors.code}
          hint={editing ? 'The code cannot be changed.' : 'Permanent identifier, e.g. CONTENT_EDITOR.'}
          onChange={(e) => {
            setCodeTouched(true);
            setForm((f) => ({ ...f, code: e.target.value.toUpperCase().replace(/\s+/g, '_') }));
          }}
          className="font-mono"
        />
        <TextArea
          label="Description"
          value={form.description}
          maxLength={500}
          error={errors.description}
          hint="Optional. What this role is for."
          onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        />
        {!editing && (
          <Checkbox
            label="Active"
            description="Users get the permissions of active roles only."
            checked={form.isActive}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />
        )}
      </form>
    </Modal>
  );
}
