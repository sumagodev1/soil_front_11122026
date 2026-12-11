import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { Search, X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { ACCOUNT_STATUS_LABEL, distributorsApi, type AccountStatus } from '@/api/profiles.api';
import { Spinner } from '@/components/common/Spinner';
import { cn } from '@/lib/cn';

/** Results per search; the rest is reached by typing more (the count says so). */
const PAGE = 20;

type Picked = { id: string; code: string; businessName: string; accountStatus?: AccountStatus };
const nameOf = (d: Picked) => `${d.businessName} (${d.code})`;
const optionLabel = (d: Picked) =>
  d.accountStatus && d.accountStatus !== 'ACTIVE' ? `${nameOf(d)} · ${ACCOUNT_STATUS_LABEL[d.accountStatus]}` : nameOf(d);

/**
 * Searchable distributor filter (combobox). Searches GET /distributors (distributors:list) by name, code or
 * mobile, every account status (pending activation, suspended and deactivated distributors can still have
 * queries), first {@link PAGE} by business name; when there are more it says how many and asks to type more.
 * Keyboard: typing searches, ArrowDown / ArrowUp move through the results, Enter picks, Escape closes.
 */
export function DistributorPicker({
  value,
  onChange,
  knownLabel,
  className,
}: {
  /** The chosen distributor id, or '' (all). */
  value: string;
  onChange(id: string): void;
  /** The chosen distributor's name and code when known elsewhere (e.g. from the filtered rows). */
  knownLabel?: Picked;
  className?: string;
}) {
  const listId = useId();
  const [chosen, setChosen] = useState<Picked | null>(null);
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<Picked[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(-1);

  const selected = !value ? null : chosen?.id === value ? chosen : knownLabel?.id === value ? knownLabel : null;
  const selectedLabel = !value ? '' : selected ? nameOf(selected) : 'Chosen distributor';
  const search = text.trim();

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    const timer = setTimeout(async () => {
      try {
        const r = await distributorsApi.list(
          { page: 1, limit: PAGE, sortBy: 'businessName', sortOrder: 'asc', ...(search ? { search } : {}) },
          ctrl.signal,
        );
        if (ctrl.signal.aborted) return;
        setResults(r.data.map((d) => ({ id: d.id, code: d.code, businessName: d.businessName, accountStatus: d.accountStatus })));
        setTotal(r.meta?.total ?? r.data.length);
        setActive(-1);
      } catch (err) {
        if (!ctrl.signal.aborted) setError(toApiError(err).message);
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [open, search]);

  function close() {
    setOpen(false);
    setText('');
    setActive(-1);
  }
  function choose(d: Picked) {
    setChosen(d);
    onChange(d.id);
    close();
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      else setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (open && active >= 0 && results[active]) {
        e.preventDefault();
        choose(results[active]);
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      close();
    }
  }

  const optionId = (i: number) => `${listId}-option-${i}`;

  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        type="text"
        role="combobox"
        aria-label="Distributor"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        autoComplete="off"
        maxLength={100}
        // While typing the box holds the search; otherwise it names the chosen distributor.
        value={open ? text : selectedLabel}
        placeholder={selectedLabel || 'All distributors'}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={close}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
        className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-9 text-sm outline-none placeholder:text-slate-500 focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
      />
      {value && !open && (
        <button
          type="button"
          onClick={() => {
            setChosen(null);
            onChange('');
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
          aria-label="Clear distributor"
        >
          <X className="size-4" />
        </button>
      )}
      {open && (
        <div
          className="absolute left-0 z-30 mt-1 w-full min-w-64 rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200"
          // Keeps focus in the box while an option is clicked.
          onMouseDown={(e) => e.preventDefault()}
        >
          <ul id={listId} role="listbox" aria-label="Distributors" className="max-h-72 overflow-y-auto">
            {results.map((d, i) => (
              <li
                key={d.id}
                id={optionId(i)}
                role="option"
                aria-selected={d.id === value}
                onClick={() => choose(d)}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'cursor-pointer px-3 py-1.5 text-sm text-slate-800',
                  i === active && 'bg-brand-50',
                  d.id === value && 'font-semibold',
                )}
              >
                {optionLabel(d)}
              </li>
            ))}
          </ul>
          {loading ? (
            <p className="flex items-center gap-2 px-3 py-1.5 text-xs text-slate-500" role="status">
              <Spinner /> Searching…
            </p>
          ) : error ? (
            <p className="px-3 py-1.5 text-xs text-red-600" role="alert">
              {error}
            </p>
          ) : !results.length ? (
            <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
              No distributors found.
            </p>
          ) : (
            total > results.length && (
              <p className="px-3 py-1.5 text-xs text-slate-500" role="status">
                Showing {results.length} of {total}. Type a name, code or mobile to narrow the list.
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}
