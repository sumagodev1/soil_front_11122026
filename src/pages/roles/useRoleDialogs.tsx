import { useState } from 'react';
import { rolesApi, type Role } from '@/api/roles.api';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { toast } from '@/components/feedback/toast';
import { NewRoleWizard } from './NewRoleWizard';
import { RoleFormModal } from './RoleFormModal';

type Dialog = { kind: 'create' } | { kind: 'edit' | 'delete'; role: Role } | null;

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
              Delete the role <strong>{target.name}</strong>? It no longer appears in the role list and can no longer be assigned.
            </>
          )
        }
        onConfirm={async () => {
          await rolesApi.remove(target!.id);
          toast.success(`Role ${target!.name} deleted`);
          handlers.onGone(target!);
        }}
      />
    </>
  );
  return { open: setDialog, element };
}
