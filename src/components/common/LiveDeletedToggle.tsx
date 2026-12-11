import { useCallback } from 'react';
import { useSearchParams } from 'react-router';
import { Trash2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type LiveOrDeleted = 'live' | 'deleted';

/**
 * Which list a catalog tab shows: the live rows or the soft-deleted ones (?show=deleted).
 * Without the delete permission the deleted list is never shown.
 */
export function useLiveOrDeleted(canSeeDeleted: boolean): [LiveOrDeleted, (v: LiveOrDeleted) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const view: LiveOrDeleted = canSeeDeleted && searchParams.get('show') === 'deleted' ? 'deleted' : 'live';
  const setView = useCallback(
    (v: LiveOrDeleted) =>
      setSearchParams(
        (p) => {
          const next = new URLSearchParams(p);
          if (v === 'deleted') next.set('show', 'deleted');
          else next.delete('show');
          // Paging and filters belong to the list being left.
          for (const k of ['page', 'search', 'moduleId', 'actionId', 'status']) next.delete(k);
          return next;
        },
        { replace: true },
      ),
    [setSearchParams],
  );
  return [view, setView];
}

/** Segmented "Live | Deleted" switch. */
export function LiveDeletedToggle({
  value,
  onChange,
  liveLabel,
}: {
  value: LiveOrDeleted;
  onChange: (v: LiveOrDeleted) => void;
  liveLabel: string;
}) {
  return (
    <div role="tablist" aria-label="Live or deleted" className="inline-flex rounded-lg bg-slate-100 p-1 text-sm font-medium">
      {(
        [
          ['live', liveLabel],
          ['deleted', 'Deleted'],
        ] as const
      ).map(([v, label]) => (
        <button
          key={v}
          type="button"
          role="tab"
          aria-selected={value === v}
          onClick={() => onChange(v)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 transition',
            value === v ? 'bg-white text-brand-800 shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {v === 'deleted' && <Trash2 className="size-3.5" aria-hidden />}
          {label}
        </button>
      ))}
    </div>
  );
}
