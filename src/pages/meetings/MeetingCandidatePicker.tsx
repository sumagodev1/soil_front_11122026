import { useEffect, useId, useState } from 'react';
import { Search, X } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { meetingsApi, type MeetingApp, type MeetingCandidate } from '@/api/meetings.api';
import { Button } from '@/components/common/Button';
import { Spinner } from '@/components/common/Spinner';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { MEETING_APP_NOUN } from './meetingParts';

/** Results per search; the rest is reached by typing more. */
const PAGE = 20;
const DEBOUNCE_MS = 300;

type Single = { multiple?: false; value: MeetingCandidate | null; onChange(next: MeetingCandidate | null): void };
type Multi = { multiple: true; value: MeetingCandidate[]; onChange(next: MeetingCandidate[]): void };

/** Code · mobile · place · role of a candidate. */
export function CandidateLine({ c }: { c: MeetingCandidate }) {
  return (
    <span className="block text-xs text-slate-500">
      <span className="font-mono">{c.code}</span>
      {c.mobile ? ` · ${c.mobile}` : ''}
      {c.place ? ` · ${c.place}` : ''}
      {c.tier ? ` · ${c.tier}` : ''}
    </span>
  );
}

/**
 * Searches the farmers / distributors who can be invited (GET /meetings/candidates: live, active, with an app
 * login) by name, mobile or code, 300 ms after typing stops. Single mode (One-to-One) shows the chosen person
 * with a Change button; multiple mode (Selected audience) keeps chips of the chosen people.
 */
export function MeetingCandidatePicker(props: { app: MeetingApp; label: string; error?: string; required?: boolean } & (Single | Multi)) {
  const { app, label, error, required } = props;
  const noun = MEETING_APP_NOUN[app];
  const listId = useId();
  const errorId = useId();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<MeetingCandidate[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const chosen: MeetingCandidate[] = props.multiple ? props.value : props.value ? [props.value] : [];
  const searching = props.multiple || !props.value;

  useEffect(() => {
    const t = setTimeout(() => setSearch(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (!searching) return;
    const ctrl = new AbortController();
    setLoading(true);
    setLoadError(null);
    meetingsApi
      .candidates({ app, page: 1, limit: PAGE, ...(search ? { search } : {}) }, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setResults(r.data);
        setTotal(r.meta?.total ?? r.data.length);
        setLoading(false);
      })
      .catch((err) => {
        if (ctrl.signal.aborted) return;
        const e = toApiError(err);
        if (e.code === 'CANCELED') return;
        setLoadError(e.message);
        setLoading(false);
      });
    return () => ctrl.abort();
  }, [app, search, searching]);

  function pick(c: MeetingCandidate) {
    if (props.multiple) {
      if (!props.value.some((v) => v.id === c.id)) props.onChange([...props.value, c]);
    } else {
      props.onChange(c);
      setText('');
    }
  }

  const visible = results.filter((r) => !chosen.some((c) => c.id === r.id));

  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className={cn('mb-1.5 block text-sm font-medium text-slate-700', required && REQUIRED_MARK)}>{label}</legend>

      {!props.multiple && props.value && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-brand-200 bg-brand-50/50 p-3">
          <div>
            <p className="text-sm font-medium text-slate-900">{props.value.name}</p>
            <CandidateLine c={props.value} />
          </div>
          <Button type="button" variant="secondary" className="px-2.5 py-1" onClick={() => props.onChange(null)}>
            Change
          </Button>
        </div>
      )}

      {props.multiple && (
        <div className="mb-2 flex min-h-9 flex-wrap gap-1.5 rounded-lg border border-dashed border-slate-300 p-1.5">
          {props.value.length === 0 && <span className="px-1.5 py-1 text-sm text-slate-400">Nobody chosen yet</span>}
          {props.value.map((c) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-sm text-brand-800 ring-1 ring-brand-100"
            >
              {c.name} <span className="font-mono text-xs">({c.code})</span>
              <button
                type="button"
                aria-label={`Remove ${c.name}`}
                onClick={() => props.onChange(props.value.filter((x) => x.id !== c.id))}
                className="rounded-full p-0.5 hover:bg-brand-100"
              >
                <X className="size-3.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {searching && (
        <div className="space-y-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              type="search"
              value={text}
              maxLength={100}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter searches now instead of submitting the form.
                if (e.key === 'Enter') {
                  e.preventDefault();
                  setSearch(text.trim());
                }
              }}
              placeholder={`Search ${noun.many} by name, mobile or code`}
              aria-label={`Search ${noun.many}`}
              aria-controls={listId}
              aria-invalid={!!error || undefined}
              className={cn(
                'block w-full rounded-lg border bg-white py-2 pr-3 pl-9 text-sm outline-none placeholder:text-slate-400 focus:ring-2',
                error ? 'border-red-400 focus:ring-red-100' : 'border-slate-300 focus:border-brand-500 focus:ring-brand-100',
              )}
            />
          </div>
          <ul
            id={listId}
            aria-label={`Matching ${noun.many}`}
            className="max-h-56 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-200"
          >
            {visible.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => pick(c)}
                  aria-label={`Choose ${c.name} (${c.code})`}
                  className="w-full px-3 py-1.5 text-left hover:bg-slate-50 focus:bg-brand-50 focus:outline-none"
                >
                  <span className="block text-sm text-slate-900">{c.name}</span>
                  <CandidateLine c={c} />
                </button>
              </li>
            ))}
          </ul>
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500" role="status">
              <Spinner /> Searching…
            </p>
          ) : loadError ? (
            <p className="text-xs text-red-600" role="alert">
              {loadError}
            </p>
          ) : !visible.length ? (
            <p className="text-xs text-slate-500" role="status">
              No active {noun.many} with an app login found.
            </p>
          ) : (
            total > results.length && (
              <p className="text-xs text-slate-500" role="status">
                Showing {results.length} of {total}. Type a name, code or mobile to narrow the list.
              </p>
            )
          )}
        </div>
      )}
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
    </fieldset>
  );
}
