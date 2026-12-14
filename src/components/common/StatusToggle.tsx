import { useState, type ReactNode } from 'react';
import { errorMessage } from '@/api/errors';
import { toast } from '@/components/feedback/toast';
import { Switch } from './Switch';

interface Props {
  active: boolean;
  /** Performs the API call; the switch shows a spinner until it settles. */
  onToggle: (next: boolean) => Promise<unknown>;
  entityLabel: string;
  /** Read-only: shows the state without a switch (no edit permission). */
  readOnly?: boolean;
  disabled?: boolean;
  disabledReason?: string;
  /** Show the "… activated / deactivated" toast (default true). Off when onToggle shows its own message or only opens a confirmation. */
  notify?: boolean;
  /** Text beside the switch instead of "Active" / "Inactive" (e.g. a "Suspended" badge with its reason). */
  stateText?: ReactNode;
  /** Accessible name of the switch instead of "Deactivate <entityLabel>" / "Activate <entityLabel>" (e.g. "Suspend Ravi"). */
  switchLabel?: string;
}

/**
 * Active/inactive switch for a table row. The new state is shown only after the server has
 * accepted it, so the UI never claims a change that was refused.
 */
export function StatusToggle({
  active,
  onToggle,
  entityLabel,
  readOnly,
  disabled,
  disabledReason,
  notify = true,
  stateText,
  switchLabel,
}: Props) {
  const [busy, setBusy] = useState(false);
  const text = stateText ?? (
    <span className={active ? 'text-xs text-emerald-700' : 'text-xs text-slate-500'}>{active ? 'Active' : 'Inactive'}</span>
  );
  if (readOnly) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <span className={active ? 'size-2 rounded-full bg-emerald-500' : 'size-2 rounded-full bg-slate-300'} aria-hidden />
        {text}
      </span>
    );
  }
  return (
    <div className="flex items-center gap-2">
      <Switch
        checked={active}
        label={switchLabel ?? `${active ? 'Deactivate' : 'Activate'} ${entityLabel}`}
        disabled={disabled}
        loading={busy}
        title={disabled ? disabledReason : undefined}
        onChange={async (next) => {
          setBusy(true);
          try {
            await onToggle(next);
            if (notify) toast.success(`${entityLabel} ${next ? 'activated' : 'deactivated'}`);
          } catch (err) {
            toast.error(errorMessage(err));
          } finally {
            setBusy(false);
          }
        }}
      />
      {text}
    </div>
  );
}
