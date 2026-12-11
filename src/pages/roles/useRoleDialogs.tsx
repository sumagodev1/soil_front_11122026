import { useState } from 'react';
import { rolesApi, type Role } from '@/api/roles.api';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { toast } from '@/components/feedback/toast';
import { NewRoleWizard } from './NewRoleWizard';
import { RoleFormModal } from './RoleFormModal';

type Dialog = { kind: 'create' } | { kind: 'edit' | 'delete' | 'restore'; role: Role } | null;

/** Role dialogs shared by the list and the detail page. */
export function useRoleDialogs(handlers: { onSaved: (role: Role, created: boolean) => void; onGone: (role: Role) => void }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const target = dialog && 'role' in dialog ? dialog.role : null;

  const element = (
    <>
      <NewRoleWizard open={dialog?.kind === 'create'} onClose={close} onCreated={(role) => handlers.onSaved(role, true)} />
      <RoleFormModal
        open={dialog?.kind === 'edit'}
        role={dialog?.kind === 'edit' ? dialog.role : null}
        onClose={close}
        onSaved={handlers.onSaved}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onClose={close}
        title="Delete role"
        confirmLabel="Delete"
        message={
          target && (
            <>
              Delete the role <strong>{target.name}</strong>? Its permission set is kept, so restoring it from the <em>Deleted</em> tab
              brings everything back.
            </>
          )
        }
        onConfirm={async () => {
          await rolesApi.remove(target!.id);
          toast.success(`Role ${target!.name} deleted`);
          handlers.onGone(target!);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'restore'}
        onClose={close}
        tone="primary"
        title="Restore role"
        confirmLabel="Restore"
        message={
          target && (
            <>
              Restore the role <strong>{target.name}</strong> with its previous permissions? It stays inactive until you activate it.
            </>
          )
        }
        onConfirm={async () => {
          await rolesApi.restore(target!.id);
          toast.success(`Role ${target!.name} restored`);
          handlers.onGone(target!);
        }}
      />
    </>
  );
  return { open: setDialog, element };
}
