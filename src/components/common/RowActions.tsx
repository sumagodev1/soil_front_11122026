import { useId } from 'react';
import {
  ArchiveRestore,
  Ban,
  CheckCircle2,
  CircleEllipsis,
  Copy,
  Download,
  Eye,
  KeyRound,
  Link2,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Power,
  PowerOff,
  Send,
  ShieldCheck,
  Trash2,
  UserRoundCog,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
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

/** An icon for an action that does not name one, from its label. */
const FALLBACK: [RegExp, LucideIcon][] = [
  [/restore/i, ArchiveRestore],
  [/delete|remove/i, Trash2],
  [/deactivate|disable|suspend/i, PowerOff],
  [/activate|enable/i, Power],
  [/login off|log out|sign out/i, LogOut],
  [/login on|log in|sign in/i, LogIn],
  [/password/i, KeyRound],
  [/permission|access/i, ShieldCheck],
  [/reject|cancel/i, XCircle],
  [/block/i, Ban],
  [/approve|verify|accept/i, CheckCircle2],
  [/reassign|assign|transfer/i, UserRoundCog],
  [/map|link/i, Link2],
  [/copy|duplicate|clone/i, Copy],
  [/download|export/i, Download],
  [/send|notify|resend/i, Send],
  [/view|open|details|review/i, Eye],
  [/edit|rename|correct|change|update/i, Pencil],
  [/add|new|create/i, Plus],
];
const iconFor = (label: string) => FALLBACK.find(([re]) => re.test(label))?.[1] ?? CircleEllipsis;

/** Pausing actions (deactivate, suspend, block …) are amber; danger ones red; the rest brand green; a disabled one grey. */
const tone = (a: RowAction) =>
  a.disabled
    ? 'cursor-not-allowed text-slate-300'
    : a.danger
      ? 'text-red-600 hover:bg-red-50 hover:text-red-700'
      : /deactivate|disable|suspend|block|login off/i.test(a.label)
        ? 'text-amber-600 hover:bg-amber-50 hover:text-amber-700'
        : 'text-brand-700 hover:bg-brand-50 hover:text-brand-800';

/**
 * The actions of a table row, each an icon button with its name as tooltip and accessible name. With no visible
 * actions nothing is rendered. `label` names the group (e.g. "Actions for Wagholi").
 */
export function RowActions({ actions, label = 'Actions' }: { actions: RowAction[]; label?: string }) {
  const visible = actions.filter((a) => !a.hidden);
  const baseId = useId();
  if (visible.length === 0) return null;
  return (
    <div role="group" aria-label={label} className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
      {visible.map((a, i) => {
        const tipId = `${baseId}-tip-${i}`;
        const Icon = a.icon ?? iconFor(a.label);
        const tip = a.disabled && a.hint ? `${a.label} — ${a.hint}` : a.label;
        return (
          <span key={a.label} className="group/act relative inline-flex">
            <button
              type="button"
              onClick={a.onClick}
              disabled={a.disabled}
              aria-label={a.label}
              // A disabled action's reason is read out as its description.
              aria-describedby={a.disabled && a.hint ? tipId : undefined}
              className={cn(
                'inline-flex size-8 items-center justify-center rounded-lg border border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-brand-300 focus-visible:outline-none',
                tone(a),
              )}
            >
              <Icon className="size-[18px]" aria-hidden />
            </button>
            {/* Name of the icon, shown at once on hover / keyboard focus (the native title tooltip is slow and easy to miss). */}
            <span
              id={tipId}
              aria-hidden
              className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-1.5 -translate-x-1/2 rounded-md bg-slate-900 px-2 py-1 text-xs font-medium whitespace-nowrap text-white opacity-0 shadow transition-opacity group-hover/act:opacity-100 group-has-[:focus-visible]/act:opacity-100"
            >
              {tip}
            </span>
          </span>
        );
      })}
    </div>
  );
}
