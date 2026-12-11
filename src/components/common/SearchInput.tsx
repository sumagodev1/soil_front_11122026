import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';

interface Props {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Debounce in ms before onChange fires while typing. */
  delay?: number;
  className?: string;
}

/** Debounced search box: the list reloads once the user pauses typing, not on every key. */
export function SearchInput({ value, onChange, placeholder = 'Search…', delay = 350, className }: Props) {
  const [text, setText] = useState(value);
  const latest = useRef(onChange);
  latest.current = onChange;

  // Follow outside changes (e.g. browser Back restores ?search=).
  useEffect(() => setText(value), [value]);

  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => latest.current(text.trim()), delay);
    return () => clearTimeout(t);
  }, [text, value, delay]);

  return (
    <div className={`relative ${className ?? ''}`}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && latest.current(text.trim())}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={100}
        className="block w-full rounded-lg border border-slate-300 bg-white py-2 pr-8 pl-9 text-sm outline-none placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 [&::-webkit-search-cancel-button]:hidden"
      />
      {text && (
        <button
          type="button"
          onClick={() => {
            setText('');
            latest.current('');
          }}
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-600"
          aria-label="Clear search"
        >
          <X className="size-4" />
        </button>
      )}
    </div>
  );
}
