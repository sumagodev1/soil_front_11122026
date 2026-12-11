import { useEffect, useState } from 'react';
import { errorMessage } from '@/api/errors';
import { usersApi, type User } from '@/api/users.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { RolePicker } from '@/components/access/RolePicker';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useRoleOptions } from '@/hooks/useRoleOptions';
import { fullName } from '@/lib/format';

interface Props {
  user: User | null;
  onClose: () => void;
  onSaved: (user: User) => void;
}

export function AssignRolesModal({ user, onClose, onSaved }: Props) {
  const { isSuperAdmin } = useCan();
  const options = useRoleOptions();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSelected(user?.roles.map((r) => r.id) ?? []);
    setError(null);
  }, [user]);

  const unchanged = !!user && selected.length === user.roles.length && user.roles.every((r) => selected.includes(r.id));

  async function save() {
    if (!user) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await usersApi.setRoles(user.id, selected);
      toast.success(`Roles updated for ${fullName(user)}. Their open sessions pick up the change automatically.`);
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!user}
      onClose={onClose}
      busy={saving}
      title={user ? `Roles of ${fullName(user)}` : 'Roles'}
      description="The user gets the combined permissions of all selected active roles."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} loading={saving} disabled={unchanged}>
            Save roles
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Alert tone="error">{error}</Alert>}
        {options.error && <Alert tone="error">{options.error}</Alert>}
        <RolePicker
          roles={options.roles}
          loading={options.loading}
          value={selected}
          onChange={setSelected}
          actorIsSuperAdmin={isSuperAdmin}
          disabled={saving}
        />
        {selected.length === 0 && <p className="text-xs text-amber-700">Without a role the user can sign in but has no permissions.</p>}
      </div>
    </Modal>
  );
}
