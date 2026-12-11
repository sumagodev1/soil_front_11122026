import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface RowAction {
  label: string;
  icon?: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Explains a disabled item (tooltip). */
  hint?: string;
  /** Drop the item entirely, e.g. no permission. */
  hidden?: boolean;
}

const MENU_WIDTH = 224;

/**
 * "⋯" menu for a table row. Rendered in a portal and positioned against its button so the
 * table's scroll container never clips it. With no visible items the button is not rendered.
 */
export function RowActions({ actions, label = 'Actions' }: { actions: RowAction[]; label?: string }) {
  const visible = actions.filter((a) => !a.hidden);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const height = menu.current?.offsetHeight ?? 0;
    const fitsBelow = r.bottom + 4 + height <= window.innerHeight;
    setPos({
      left: Math.max(8, r.right - MENU_WIDTH),
      top: fitsBelow ? r.bottom + 4 : Math.max(8, r.top - 4 - height),
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (menu.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  if (visible.length === 0) return null;
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={() => {
          setPos(null);
          setOpen((v) => !v);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            role="menu"
            style={{ top: pos?.top ?? 0, left: pos?.left ?? 0, width: MENU_WIDTH, visibility: pos ? 'visible' : 'hidden' }}
            className="fixed z-50 rounded-xl bg-white p-1 shadow-lg ring-1 ring-slate-200"
          >
            {visible.map((a) => (
              <button
                key={a.label}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                title={a.disabled ? a.hint : undefined}
                onClick={() => {
                  setOpen(false);
                  a.onClick();
                }}
                className={cn(
                  'flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm disabled:cursor-not-allowed disabled:opacity-40',
                  a.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-slate-100',
                )}
              >
                {a.icon && <a.icon className="size-4 shrink-0" aria-hidden />}
                {a.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
