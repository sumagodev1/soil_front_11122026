import { forwardRef, useId, type SelectHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';

export interface Option {
  value: string;
  label: string;
}

interface Props extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  options: Option[];
  label?: string;
  /** Text of the empty first option (e.g. "All statuses"). Omit for no empty option. */
  placeholder?: string;
  error?: string;
}

export const Select = forwardRef<HTMLSelectElement, Props>(function Select(
  { options, label, placeholder, error, className, id, required, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={selectId} className={cn('mb-1 block text-sm font-medium text-slate-700', required && REQUIRED_MARK)}>
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        aria-label={label ? undefined : placeholder}
        aria-invalid={!!error || undefined}
        aria-required={required || undefined}
        className={cn(
          'block w-full rounded-lg border bg-white py-2 pr-8 pl-3 text-sm outline-none focus:ring-2',
          error ? 'border-red-400 focus:ring-red-100' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100',
        )}
        {...rest}
      >
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
});
