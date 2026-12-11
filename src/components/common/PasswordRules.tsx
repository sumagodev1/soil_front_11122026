import { Check, X } from 'lucide-react';
import { PASSWORD_RULES } from '@/lib/passwordRules';
import { cn } from '@/lib/cn';

/** Live checklist of the backend's password rules. */
export function PasswordRules({ value }: { value: string }) {
  return (
    <ul className="grid grid-cols-2 gap-1 text-xs" aria-label="Password rules">
      {PASSWORD_RULES.map((r) => {
        const ok = r.test(value);
        return (
          <li key={r.label} className={cn('flex items-center gap-1', ok ? 'text-emerald-600' : 'text-slate-500')}>
            {ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
            <span>
              {r.label}
              <span className="sr-only">{ok ? ' (met)' : ' (not met)'}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
