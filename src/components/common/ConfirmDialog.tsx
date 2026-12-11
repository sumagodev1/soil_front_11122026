import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/api/errors';
import { Alert } from './Alert';
import { Button } from './Button';
import { Modal } from './Modal';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  /** The action. If it fails the dialog stays open and shows the server's message. */
  onConfirm: () => Promise<unknown>;
}

export function ConfirmDialog({ open, onClose, title, message, confirmLabel = 'Confirm', tone = 'danger', onConfirm }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setError(null);
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={title}
      size="sm"
      busy={busy}
      footer={
        <>
          <Button variant="secondary" onClick={close} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant={tone}
            loading={busy}
            data-autofocus
            onClick={async () => {
              setBusy(true);
              setError(null);
              try {
                await onConfirm();
                close();
              } catch (err) {
                setError(errorMessage(err));
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3 text-sm text-slate-600">
        {error && <Alert tone="error">{error}</Alert>}
        <div>{message}</div>
      </div>
    </Modal>
  );
}
