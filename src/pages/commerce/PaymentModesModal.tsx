import { useEffect, useState } from 'react';
import { paymentModesApi, type PaymentModeCode, type PaymentModeSetting } from '@/api/commerce.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { Switch } from '@/components/common/Switch';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { PAYMENT_MODE_CODES, PAYMENT_MODE_LABEL } from './commerceParts';

export interface PaymentModesModalProps {
  open: boolean;
  onClose(): void;
  /** Called after a successful save. */
  onSaved?(): void;
}

const fromServer = (list: PaymentModeSetting[]) =>
  Object.fromEntries(PAYMENT_MODE_CODES.map((m) => [m, !!list.find((x) => x.mode === m)?.enabled])) as Record<PaymentModeCode, boolean>;

export const AT_LEAST_ONE_MODE = 'At least one payment mode must stay enabled.';

/**
 * Payment Modes (DA20): Cash, Online – UPI, Online – Card. Shown with payments:list; the switches and Save need
 * payments:edit. At least one mode stays enabled (checked here and by the server, 422 body.modes). A change applies
 * to new orders and farmer sales at once.
 */
export function PaymentModesModal({ open, onClose, onSaved }: PaymentModesModalProps) {
  const { can } = useCan();
  const canEdit = can('payments:edit');
  const modes = useAsync(() => paymentModesApi.list(), [open], open);
  const [draft, setDraft] = useState<Record<PaymentModeCode, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Failure | null>(null);
  const [local, setLocal] = useState<string | null>(null);

  useEffect(() => {
    if (open && modes.data) setDraft(fromServer(modes.data));
  }, [modes.data, open]);
  useEffect(() => {
    if (!open) {
      setDraft(null);
      setError(null);
      setLocal(null);
    }
  }, [open]);

  const dirty = !!draft && !!modes.data && PAYMENT_MODE_CODES.some((m) => draft[m] !== fromServer(modes.data!)[m]);

  function toggle(mode: PaymentModeCode, on: boolean) {
    if (!draft) return;
    const next = { ...draft, [mode]: on };
    setDraft(next);
    setError(null);
    setLocal(PAYMENT_MODE_CODES.some((m) => next[m]) ? null : AT_LEAST_ONE_MODE);
  }

  async function save() {
    if (!draft) return;
    if (!PAYMENT_MODE_CODES.some((m) => draft[m])) {
      setLocal(AT_LEAST_ONE_MODE);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await paymentModesApi.save(PAYMENT_MODE_CODES.map((mode) => ({ mode, enabled: draft[mode] })));
      modes.setData(saved);
      toast.success('Payment modes saved');
      onSaved?.();
      onClose();
    } catch (err) {
      const f = failure(err);
      if (f.fields['body.modes']) setLocal(f.fields['body.modes']);
      else setError(f);
    } finally {
      setBusy(false);
    }
  }

  const rows = modes.data;
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      title="Payment modes"
      description="The payment modes Distributors can choose for new orders and farmer sales."
      footer={
        canEdit ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={() => void save()} loading={busy} disabled={!draft || !dirty || !!local}>
              Save
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Done
          </Button>
        )
      }
    >
      {modes.error && !rows ? (
        <Alert tone="error">
          {modes.error}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void modes.reload()}>
            Retry
          </Button>
        </Alert>
      ) : !rows || !draft ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading payment modes…
        </p>
      ) : (
        <div className="space-y-3">
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {PAYMENT_MODE_CODES.map((m) => {
              const row = rows.find((r) => r.mode === m);
              const label = row?.label ?? PAYMENT_MODE_LABEL[m];
              return (
                <li key={m} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{label}</p>
                    {row?.updatedAt && (
                      <p className="text-xs text-slate-500">
                        Changed {formatDateTime(row.updatedAt)}
                        {row.updatedBy ? ` by ${row.updatedBy.name}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500">{draft[m] ? 'Enabled' : 'Disabled'}</span>
                    <Switch
                      label={label}
                      checked={draft[m]}
                      disabled={!canEdit || busy}
                      title={canEdit ? undefined : 'You can view the payment modes only'}
                      onChange={(on) => toggle(m, on)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          {local && (
            <p role="alert" className="text-sm text-red-600">
              {local}
            </p>
          )}
          <FailureAlert
            error={error}
            onReload={() => {
              setError(null);
              void modes.reload();
            }}
          />
          {!canEdit && (
            <p className="text-xs text-slate-500">You can view the payment modes. Changing them needs the Payments edit permission.</p>
          )}
        </div>
      )}
    </Modal>
  );
}
