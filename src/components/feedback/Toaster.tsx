import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/cn';
import { dismissToast, useToasts } from './toast';

const STYLE = {
  success: { Icon: CheckCircle2, cls: 'text-emerald-600' },
  error: { Icon: AlertCircle, cls: 'text-red-600' },
  info: { Icon: Info, cls: 'text-sky-600' },
};

export function Toaster() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const { Icon, cls } = STYLE[t.tone];
        return (
          <div
            key={t.id}
            role={t.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex items-start gap-3 rounded-xl bg-white p-3.5 shadow-lg ring-1 ring-slate-200"
          >
            <Icon className={cn('mt-0.5 size-5 shrink-0', cls)} aria-hidden />
            <p className="flex-1 text-sm text-slate-700">{t.message}</p>
            <button onClick={() => dismissToast(t.id)} className="rounded p-0.5 text-slate-400 hover:text-slate-600" aria-label="Dismiss">
              <X className="size-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
