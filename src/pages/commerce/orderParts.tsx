import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import axios from 'axios';
import { ChevronDown, Download } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import type { DistributorRef, ExportFormat } from '@/api/commerce.api';
import { locationsApi } from '@/api/locations.api';
import { Button } from '@/components/common/Button';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { BAD_RANGE_MESSAGE } from '@/pages/schedules/scheduleParts';
import { REASON_MAX, REASON_MIN } from './commerceParts';

/** Shared bits of the Orders and Payments screens (Admin Panel DA18–DA20, build step 17, FE-1). */

export const NO_ORDER_ACCESS = 'You do not have access to this order';
export const NO_PAYMENT_ACCESS = 'You do not have access to this payment';

/** Reason check (reject / reversal): 10–250 characters after trimming. */
export function reasonError(text: string): string | null {
  const t = text.trim();
  if (t.length < REASON_MIN) return `Reason: at least ${REASON_MIN} characters`;
  if (t.length > REASON_MAX) return `Reason: at most ${REASON_MAX} characters`;
  return null;
}

/** The distributor's business name with its code and tier. */
export function DistributorCell({ d, tierName }: { d: DistributorRef; tierName?: string | null }) {
  const tier = tierName ?? d.tier?.name ?? null;
  return (
    <div className="min-w-40">
      <p className="font-medium text-slate-900">{d.businessName}</p>
      <p className="text-xs text-slate-500">
        <span className="font-mono">{d.code}</span>
        {tier ? ` · ${tier}` : ''}
      </p>
    </div>
  );
}

/**
 * The message of a failed export. Exports are requested as a Blob, so a JSON error body (e.g. 422 "Too many
 * rows to export…") arrives as a Blob too: it is read here so the server's message is shown.
 */
export async function exportErrorMessage(err: unknown): Promise<string> {
  if (axios.isAxiosError(err) && err.response?.data instanceof Blob) {
    try {
      const body = JSON.parse(await err.response.data.text()) as { error?: { message?: string } };
      if (body.error?.message) return body.error.message;
    } catch {
      // Not JSON: fall back to the generic message.
    }
  }
  return errorMessage(err);
}

const FORMAT_LABEL: Record<ExportFormat, string> = { csv: 'CSV', xlsx: 'Excel (.xlsx)' };

/**
 * "Export" menu with CSV and Excel. Disabled while the date range is inverted (the server would refuse it).
 * Keyboard: Enter / Space opens, ArrowDown / ArrowUp move, Escape closes.
 */
export function ExportMenu({
  rangeBad,
  rangeLabel,
  onExport,
}: {
  rangeBad: boolean;
  /** The date filter's label, for the disabled tooltip ("Date: from must be on or before to"). */
  rangeLabel: string;
  onExport: (format: ExportFormat) => Promise<void>;
}) {
  const menuId = useId();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (open) items.current[0]?.focus();
  }, [open]);

  async function choose(format: ExportFormat) {
    setOpen(false);
    setBusy(true);
    try {
      await onExport(format);
    } finally {
      setBusy(false);
    }
  }

  function onMenuKey(e: KeyboardEvent<HTMLDivElement>) {
    const list = items.current.filter(Boolean) as HTMLButtonElement[];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      wrap.current?.querySelector<HTMLButtonElement>('button')?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    }
  }

  return (
    <div
      ref={wrap}
      className="relative"
      onBlur={(e) => {
        if (!wrap.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <Button
        variant="secondary"
        loading={busy}
        disabled={rangeBad}
        title={rangeBad ? `${rangeLabel}: ${BAD_RANGE_MESSAGE.toLowerCase()}` : undefined}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        <Download className="size-4" /> Export <ChevronDown className="size-4" aria-hidden />
      </Button>
      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Export format"
          onKeyDown={onMenuKey}
          className="absolute right-0 z-20 mt-1 w-44 rounded-lg bg-white py-1 shadow-lg ring-1 ring-slate-200"
        >
          {(['csv', 'xlsx'] as const).map((f, i) => (
            <button
              key={f}
              ref={(el) => {
                items.current[i] = el;
              }}
              type="button"
              role="menuitem"
              className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 focus:bg-slate-50 focus:outline-none"
              onClick={() => void choose(f)}
            >
              {FORMAT_LABEL[f]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Runs an export download with the usual toasts. */
export async function runExport(download: () => Promise<void>) {
  try {
    await download();
    toast.success('Export downloaded');
  } catch (err) {
    toast.error(`Export failed: ${await exportErrorMessage(err)}`);
  }
}

/** Every active Division (States → their Divisions), for the delivery Division filter. Needs locations:list. */
export function useDivisions(enabled: boolean) {
  return useAsync(
    async () => {
      const states = await locationsApi.options('root');
      const lists = await Promise.all(states.map((s) => locationsApi.options(s.id, 'DIVISION')));
      return lists.flat().sort((a, b) => a.name.localeCompare(b.name));
    },
    [],
    enabled,
  );
}

/**
 * A reason form (reject / reverse): 10–250 characters with a counter; the server's 422 field message or other
 * failure is shown, a 409 offers Reload.
 */
export function ReasonForm({
  label,
  note,
  submitLabel,
  busy,
  error,
  fieldError,
  onSubmit,
  onCancel,
  onReload,
}: {
  label: string;
  note?: string;
  submitLabel: string;
  busy: boolean;
  error: Failure | null;
  /** The server's message for the reason field. */
  fieldError?: string;
  onSubmit: (reason: string) => void;
  onCancel: () => void;
  onReload: () => void;
}) {
  const [text, setText] = useState('');
  const [local, setLocal] = useState<string | null>(null);

  function submit(e: FormEvent) {
    e.preventDefault();
    const err = reasonError(text);
    setLocal(err);
    if (!err) onSubmit(text.trim());
  }

  return (
    <form className="space-y-2" onSubmit={submit} noValidate>
      {note && <p className="text-sm text-slate-600">{note}</p>}
      <TextArea
        label={label}
        required
        rows={3}
        maxLength={REASON_MAX}
        value={text}
        data-autofocus
        error={local ?? fieldError}
        hint={`${text.length}/${REASON_MAX} characters (at least ${REASON_MIN}).`}
        onChange={(e) => setText(e.target.value)}
      />
      <FailureAlert error={error && !fieldError ? error : null} onReload={onReload} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="danger" loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
