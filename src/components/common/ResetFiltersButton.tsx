import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Round reset icon at the end of a filter bar: clears the search and every filter. */
export function ResetFiltersButton({ active, onClick, className }: { active: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!active}
      title={active ? 'Clear filters' : 'No filters to clear'}
      aria-label="Clear filters"
      className={cn(
        'group inline-flex size-[38px] shrink-0 items-center justify-center self-end rounded-lg border transition',
        active
          ? 'border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-300 hover:bg-brand-100'
          : 'cursor-not-allowed border-slate-200 bg-white text-slate-300',
        className,
      )}
    >
      <RotateCcw className={cn('size-4 transition-transform duration-300', active && 'group-hover:-rotate-180')} aria-hidden />
    </button>
  );
}
