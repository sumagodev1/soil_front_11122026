import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type SelectHTMLAttributes,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';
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
  /**
   * Show a search box in the list. Default: on when there are more than SEARCH_MIN options, so long lists
   * (states, districts, villages, distributors, officers, crops, products …) can be searched and short ones
   * (status, yes / no) stay a plain dropdown.
   */
  searchable?: boolean;
}

/** Lists longer than this get a search box. */
export const SEARCH_MIN = 10;

const LABEL = 'mb-1 block text-sm font-medium text-slate-700';
const FIELD = 'block w-full rounded-lg border bg-white py-2 pr-8 pl-3 text-sm outline-none focus:ring-2';
const fieldTone = (error?: string) =>
  error ? 'border-red-400 focus:ring-red-100' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100';

export const Select = forwardRef<HTMLSelectElement, Props>(function Select({ searchable, ...props }, ref) {
  return (searchable ?? props.options.length > SEARCH_MIN) ? <SearchSelect {...props} /> : <NativeSelect {...props} ref={ref} />;
});

const NativeSelect = forwardRef<HTMLSelectElement, Omit<Props, 'searchable'>>(function NativeSelect(
  { options, label, placeholder, error, className, id, required, ...rest },
  ref,
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  return (
    <div className={className}>
      {label && (
        <label htmlFor={selectId} className={cn(LABEL, required && REQUIRED_MARK)}>
          {label}
        </label>
      )}
      <select
        ref={ref}
        id={selectId}
        aria-label={label ? undefined : placeholder}
        aria-invalid={!!error || undefined}
        aria-required={required || undefined}
        className={cn(FIELD, fieldTone(error))}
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

const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/**
 * Searchable dropdown: a button that opens a list with a search box. Same props and onChange contract as the
 * native select (`onChange(e)` with `e.target.value`), so callers do not change.
 */
function SearchSelect({
  options,
  label,
  placeholder,
  error,
  className,
  id,
  required,
  value,
  defaultValue,
  onChange,
  disabled,
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
}: Omit<Props, 'searchable'>) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const listId = `${fieldId}-list`;
  const [inner, setInner] = useState(String(defaultValue ?? ''));
  const current = value !== undefined ? String(value ?? '') : inner;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const all = useMemo<Option[]>(
    () => (placeholder !== undefined ? [{ value: '', label: placeholder }, ...options] : options),
    [options, placeholder],
  );
  const shown = useMemo(() => {
    const q = norm(query.trim());
    return q ? options.filter((o) => norm(o.label).includes(q)) : all;
  }, [all, options, query]);
  const selected = all.find((o) => o.value === current);

  const place = useCallback(() => {
    const r = trigger.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const up = below < 260 && above > below;
    setPos({
      left: r.left,
      width: r.width,
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      maxHeight: Math.max(160, Math.min(360, up ? above : below)),
    });
  }, []);

  const openList = () => {
    if (disabled) return;
    setQuery('');
    setActive(
      Math.max(
        0,
        all.findIndex((o) => o.value === current),
      ),
    );
    place();
    setOpen(true);
  };
  const close = (focusTrigger = true) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  };
  const pick = (o: Option) => {
    if (value === undefined) setInner(o.value);
    if (o.value !== current)
      onChange?.({ target: { value: o.value }, currentTarget: { value: o.value } } as unknown as ChangeEvent<HTMLSelectElement>);
    close();
  };

  useLayoutEffect(() => {
    if (!open) return;
    search.current?.focus();
    const onMove = () => place();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!popover.current?.contains(t) && !trigger.current?.contains(t)) setOpen(false);
    };
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open, place]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    if (open) listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open]);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(shown.length - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const o = shown[active];
      if (o) pick(o);
    } else if (e.key === 'Escape') {
      // Close the list only, not the dialog around it.
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  const onTriggerKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openList();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      // Typing on the closed field starts a search.
      e.preventDefault();
      openList();
      setQuery(e.key);
    }
  };

  const optionId = (i: number) => `${fieldId}-opt-${i}`;

  return (
    <div className={className}>
      {label && (
        <label htmlFor={fieldId} className={cn(LABEL, required && REQUIRED_MARK)}>
          {label}
        </label>
      )}
      <button
        ref={trigger}
        id={fieldId}
        type="button"
        role="combobox"
        data-value={current}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={label || ariaLabelledBy ? undefined : (ariaLabel ?? placeholder)}
        aria-labelledby={label ? undefined : ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={!!error || undefined}
        aria-required={required || undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onTriggerKey}
        className={cn(
          FIELD,
          fieldTone(error),
          'relative text-left disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500',
          !selected?.value && 'text-slate-500',
        )}
      >
        <span className="block truncate">{selected?.label ?? placeholder ?? 'Select'}</span>
        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-slate-500" aria-hidden />
      </button>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      {open &&
        pos &&
        createPortal(
          <div
            ref={popover}
            className="fixed z-[60] flex flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg"
            style={{ left: pos.left, width: Math.max(pos.width, 220), top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
          >
            <div className="relative border-b border-slate-100 p-2">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                ref={search}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={onSearchKey}
                placeholder="Search…"
                aria-label={`Search ${label ?? placeholder ?? 'options'}`}
                aria-controls={listId}
                aria-activedescendant={shown.length ? optionId(active) : undefined}
                autoComplete="off"
                className="block w-full rounded-md border border-slate-300 py-1.5 pr-2 pl-8 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </div>
            <ul ref={listRef} id={listId} role="listbox" aria-label={label ?? placeholder} className="overflow-y-auto py-1">
              {shown.length === 0 && <li className="px-3 py-2 text-sm text-slate-500">No matches</li>}
              {shown.map((o, i) => {
                const isSel = o.value === current;
                return (
                  <li
                    key={o.value || '__empty'}
                    id={optionId(i)}
                    data-index={i}
                    data-value={o.value}
                    role="option"
                    aria-selected={isSel}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(o)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 px-3 py-2 text-sm',
                      i === active ? 'bg-brand-50 text-brand-900' : 'text-slate-700',
                      !o.value && 'text-slate-500',
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {isSel && <Check className="size-4 shrink-0 text-brand-600" aria-hidden />}
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body,
        )}
    </div>
  );
}
