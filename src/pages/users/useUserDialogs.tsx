import { useState } from 'react';
import { usersApi, type User } from '@/api/users.api';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { toast } from '@/components/feedback/toast';
import { fullName } from '@/lib/format';
import { AssignRolesModal } from './AssignRolesModal';
import { ResetPasswordModal } from './ResetPasswordModal';
import { UserFormModal } from './UserFormModal';

type Dialog = { kind: 'create' } | { kind: 'edit' | 'roles' | 'reset' | 'unlock' | 'delete' | 'restore'; user: User } | null;

/**
 * All user dialogs in one place, shared by the list and the detail page.
 * `onChanged(user)` receives the saved user, or null when the user left the current view
 * (deleted / restored).
 */
export function useUserDialogs(onChanged: (user: User | null) => void) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const close = () => setDialog(null);
  const target = dialog && 'user' in dialog ? dialog.user : null;

  const element = (
    <>
      <UserFormModal
        open={dialog?.kind === 'create' || dialog?.kind === 'edit'}
        user={dialog?.kind === 'edit' ? dialog.user : null}
        onClose={close}
        onSaved={onChanged}
      />
      <AssignRolesModal user={dialog?.kind === 'roles' ? dialog.user : null} onClose={close} onSaved={onChanged} />
      <ResetPasswordModal user={dialog?.kind === 'reset' ? dialog.user : null} onClose={close} />
      <ConfirmDialog
        open={dialog?.kind === 'unlock'}
        onClose={close}
        tone="primary"
        title="Unlock account"
        confirmLabel="Unlock"
        message={
          target && (
            <>
              Clear the failed sign-in counter and unlock <strong>{fullName(target)}</strong> now?
            </>
          )
        }
        onConfirm={async () => {
          const u = await usersApi.unlock(target!.id);
          toast.success(`${fullName(u)} unlocked`);
          onChanged(u);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'delete'}
        onClose={close}
        title="Delete user"
        confirmLabel="Delete"
        message={
          target && (
            <>
              Delete <strong>{fullName(target)}</strong> ({target.email})? They are signed out immediately and can no longer sign in. The
              account can be restored later from the <em>Deleted</em> tab.
            </>
          )
        }
        onConfirm={async () => {
          await usersApi.remove(target!.id);
          toast.success(`${fullName(target!)} deleted`);
          onChanged(null);
        }}
      />
      <ConfirmDialog
        open={dialog?.kind === 'restore'}
        onClose={close}
        tone="primary"
        title="Restore user"
        confirmLabel="Restore"
        message={
          target && (
            <>
              Restore <strong>{fullName(target)}</strong>? Their previous roles come back with the account. The account stays{' '}
              <strong>inactive</strong> until you activate it.
            </>
          )
        }
        onConfirm={async () => {
          await usersApi.restore(target!.id);
          toast.success(`${fullName(target!)} restored`);
          onChanged(null);
        }}
      />
    </>
  );

  return { open: setDialog, element };
}
