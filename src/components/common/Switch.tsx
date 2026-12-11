import { cn } from '@/lib/cn';
import { Spinner } from './Spinner';

interface Props {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Read by screen readers; the visible label is up to the caller. */
  label: string;
  disabled?: boolean;
  loading?: boolean;
  /** Tooltip, e.g. why it is disabled. */
  title?: string;
}

export function Switch({ checked, onChange, label, disabled, loading, title }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled || loading}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
        checked ? 'bg-emerald-500' : 'bg-slate-300',
        (disabled || loading) && 'cursor-not-allowed opacity-50',
      )}
    >
      <span
        className={cn(
          'inline-flex size-4 items-center justify-center rounded-full bg-white shadow transition',
          checked ? 'translate-x-4.5' : 'translate-x-0.5',
        )}
      >
        {loading && <Spinner className="size-3" />}
      </span>
    </button>
  );
}
