import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Lock, Search, X } from 'lucide-react';
import type { Role } from '@/api/roles.api';
import { Spinner } from '@/components/common/Spinner';
import { Badge } from '@/components/common/Badge';
import { SUPER_ADMIN_ROLE } from '@/features/access/useActor';
import { cn } from '@/lib/cn';

interface Props {
  roles: Role[];
  loading?: boolean;
  value: string[];
  onChange: (ids: string[]) => void;
  /** Only a Super Admin may assign (or remove) the Super Admin role. */
  actorIsSuperAdmin: boolean;
  disabled?: boolean;
  /** id of the search input, for an external <label htmlFor>. */
  inputId?: string;
  /** Accessible name when there is no external label. */
  label?: string;
}

const LIST_MAX = 288; // px

/**
 * Multi-select dropdown of roles. The chosen roles show as chips (× removes one); the dropdown has
 * a search box and works by keyboard: ↓/↑ move, Enter picks or unpicks, Esc closes, Backspace in an
 * empty search removes the last chip. Chosen-but-inactive roles stay visible so they can be removed.
 *
 * The list is rendered in a layer on <body> (fixed position), so a scrolling modal cannot clip it.
 */
export function RolePicker({ roles, loading, value, onChange, actorIsSuperAdmin, disabled, inputId, label = 'Roles' }: Props) {
  const autoId = useId();
  const id = inputId ?? `${autoId}-input`;
  const listId = `${autoId}-list`;
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number; maxHeight: number } | null>(null);

  const locked = useCallback((r: Role) => r.code === SUPER_ADMIN_ROLE && !actorIsSuperAdmin, [actorIsSuperAdmin]);
  const selected = useMemo(() => roles.filter((r) => value.includes(r.id)), [roles, value]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return roles;
    return roles.filter((r) => [r.name, r.code, r.description ?? ''].some((t) => t.toLowerCase().includes(q)));
  }, [roles, query]);

  const toggle = (r: Role) => {
    if (locked(r) || disabled) return;
    onChange(value.includes(r.id) ? value.filter((x) => x !== r.id) : [...value, r.id]);
  };
  const close = () => {
    setOpen(false);
    setQuery('');
  };
  const openList = () => {
    if (disabled) return;
    setOpen(true);
    setActive(0);
  };

  // Place the list under the field (or above it when there is no room below) and follow it.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = boxRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom - 8;
      const above = r.top - 8;
      const up = below < 200 && above > below;
      setPos({
        left: r.left,
        width: r.width,
        ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
        maxHeight: Math.min(LIST_MAX, Math.max(140, up ? above : below)),
      });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, value.length]);

  // Close on a click outside the field and the list.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!boxRef.current?.contains(t) && !listRef.current?.contains(t)) close();
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Keep the highlighted option in view.
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active, open]);

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        if (!open) openList();
        else setActive((i) => Math.min(shown.length - 1, i + 1));
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
        break;
      case 'Enter':
        if (open && shown[active]) {
          e.preventDefault(); // do not submit the surrounding form
          toggle(shown[active]);
        }
        break;
      case 'Escape':
        if (open) {
          e.stopPropagation(); // close the list, not the modal around it
          close();
        }
        break;
      case 'Tab':
        close();
        break;
      case 'Backspace':
        if (!query) {
          const last = [...selected].reverse().find((r) => !locked(r));
          if (last) onChange(value.filter((x) => x !== last.id));
        }
        break;
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-sm text-slate-500">
        <Spinner className="size-4" /> Loading roles…
      </div>
    );
  }
  if (roles.length === 0) return <p className="text-sm text-slate-500">No roles exist yet.</p>;

  return (
    <>
      <div
        ref={boxRef}
        onMouseDown={(e) => {
          // Clicking anywhere in the field (not on a chip's ×) focuses the search and opens the list.
          if ((e.target as HTMLElement).closest('button')) return;
          e.preventDefault();
          inputRef.current?.focus();
          if (open) close();
          else openList();
        }}
        className={cn(
          'flex min-h-10 w-full cursor-text flex-wrap items-center gap-1.5 rounded-lg border bg-white py-1.5 pr-9 pl-2 text-sm transition',
          open ? 'border-brand-500 ring-2 ring-brand-500/20' : 'border-slate-300 hover:border-slate-400',
          disabled && 'cursor-not-allowed bg-slate-50 opacity-70',
          'relative',
        )}
      >
        {selected.map((r) => (
          <span
            key={r.id}
            className={cn(
              'inline-flex max-w-full items-center gap-1 rounded-md py-0.5 pr-1 pl-2 text-xs font-medium ring-1',
              r.isActive ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-amber-50 text-amber-800 ring-amber-200',
            )}
            title={r.isActive ? undefined : 'Inactive role: grants nothing until it is activated'}
          >
            <span className="truncate">{r.name}</span>
            {!r.isActive && <span className="text-[10px] uppercase">inactive</span>}
            {locked(r) ? (
              <Lock className="mx-0.5 size-3 opacity-60" aria-label="Only a Super Admin can remove this role" />
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(value.filter((x) => x !== r.id))}
                className="rounded p-0.5 hover:bg-black/5 disabled:opacity-40"
                aria-label={`Remove ${r.name}`}
              >
                <X className="size-3" />
              </button>
            )}
          </span>
        ))}
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-label={inputId ? undefined : label}
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${listId}-${shown[active].id}` : undefined}
          disabled={disabled}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            if (!open) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={selected.length ? 'Add a role…' : 'Select roles…'}
          className="min-w-24 flex-1 border-0 bg-transparent px-1 py-0.5 text-sm outline-none placeholder:text-slate-400 disabled:cursor-not-allowed"
          autoComplete="off"
        />
        <ChevronDown
          className={cn('pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate-400 transition', open && 'rotate-180')}
          aria-hidden
        />
      </div>

      {open &&
        pos &&
        createPortal(
          <div
            className="fixed z-[60] overflow-hidden rounded-xl bg-white shadow-xl ring-1 ring-slate-200"
            style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}
          >
            {query && (
              <div className="flex items-center gap-1.5 border-b border-slate-100 px-3 py-1.5 text-xs text-slate-500">
                <Search className="size-3.5" aria-hidden /> {shown.length} match(es) for “{query}”
              </div>
            )}
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-multiselectable="true"
              aria-label={label}
              className="overflow-y-auto py-1"
              style={{ maxHeight: pos.maxHeight - (query ? 30 : 0) - 34 }}
            >
              {shown.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">No role matches.</li>}
              {shown.map((r, i) => {
                const on = value.includes(r.id);
                const lock = locked(r);
                return (
                  <li
                    key={r.id}
                    id={`${listId}-${r.id}`}
                    data-index={i}
                    role="option"
                    aria-selected={on}
                    aria-disabled={lock || undefined}
                    onMouseEnter={() => setActive(i)}
                    onMouseDown={(e) => e.preventDefault()} // keep focus in the search box
                    onClick={() => toggle(r)}
                    className={cn(
                      'flex items-start gap-2.5 px-3 py-2',
                      lock ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
                      i === active && !lock && 'bg-brand-50/70',
                    )}
                  >
                    <span
                      className={cn(
                        'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border',
                        on ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white',
                      )}
                      aria-hidden
                    >
                      {on && <Check className="size-3" strokeWidth={3} />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-slate-800">
                        {r.name}
                        {!r.isActive && <Badge tone="amber">inactive</Badge>}
                        {r.isSystem && <Badge>system</Badge>}
                      </span>
                      <span className="block truncate text-xs text-slate-500">
                        {lock ? 'Only a Super Admin can assign this role.' : (r.description ?? r.code)}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-500">
              <span>{value.length} selected</span>
              <span className="hidden sm:inline">↑↓ move · Enter select · Esc close</span>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
