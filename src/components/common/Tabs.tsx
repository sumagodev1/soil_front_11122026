import { cn } from '@/lib/cn';

export interface TabItem<V extends string> {
  value: V;
  label: string;
  hidden?: boolean;
}

/** Underlined tab strip. Purely presentational: the caller owns the selected value. */
export function Tabs<V extends string>({ items, value, onChange }: { items: TabItem<V>[]; value: V; onChange: (v: V) => void }) {
  const visible = items.filter((t) => !t.hidden);
  if (visible.length < 2) return null;
  return (
    <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 [scrollbar-width:thin]">
      {visible.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cn(
            '-mb-px shrink-0 border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap transition',
            t.value === value ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
