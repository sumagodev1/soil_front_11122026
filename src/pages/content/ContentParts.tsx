import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Lang3 } from '@/api/content.api';
import { toApiError } from '@/api/errors';
import type { LocationLevel } from '@/api/locations.api';
import { filesApi, uploadFile, type Audience } from '@/api/notifications.api';
import { distributorsApi, type AreaRef } from '@/api/profiles.api';
import { tiersApi } from '@/api/tiers.api';
import { Checkbox } from '@/components/common/Checkbox';
import { FileDropzone } from '@/components/common/FileDropzone';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { useFileUrl } from '@/pages/profiles/BusinessProfileParts';
import { AreaListPicker } from '@/pages/profiles/ProfileParts';

export const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'mr', label: 'Marathi' },
  { code: 'hi', label: 'Hindi' },
] as const;

/** Error text for a form: the first field problem when the API sent details. */
export function errorText(err: unknown) {
  const e = toApiError(err);
  const first = Object.entries(e.fieldErrors)[0];
  return first ? `${first[0]}: ${first[1]}` : e.message;
}

/** A switch with a visible label (Switch itself only labels for screen readers). */
export function LabeledSwitch({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  hint?: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <Switch label={label} checked={checked} onChange={onChange} />
      <div>
        <p className="text-sm font-medium text-slate-700" aria-hidden>
          {label}
        </p>
        {hint && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

/** One text per language; English first. Multiline bodies can insert uploaded images as {{image:key}}. */
export function LangFields({
  label,
  value,
  onChange,
  max,
  optionalEn,
  multiline,
  images,
  onUploading,
}: {
  label: string;
  value: Lang3;
  onChange: (v: Lang3) => void;
  max: number;
  optionalEn?: boolean;
  multiline?: boolean;
  images?: boolean;
  onUploading?: (busy: boolean) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  // The text as of the latest render: an upload finishing later must not drop what was typed meanwhile.
  const latest = useRef(value);
  latest.current = value;
  const [busyCode, setBusyCode] = useState<string | null>(null);
  async function insertImage(code: keyof Lang3, file: File) {
    setBusyCode(code);
    onUploading?.(true);
    setError(null);
    try {
      const key = await uploadFile('CONTENT_IMAGE', file);
      const el = refs.current[code];
      const now = latest.current;
      const text = now[code] ?? '';
      const at = Math.min(el?.selectionStart ?? text.length, text.length);
      onChange({ ...now, [code]: `${text.slice(0, at)}\n{{image:${key}}}\n${text.slice(at)}` });
    } catch (err) {
      setError(err instanceof Error && !('isAxiosError' in err) ? err.message : toApiError(err).message);
    } finally {
      setBusyCode(null);
      onUploading?.(false);
    }
  }
  return (
    <div className={cn('grid gap-3', multiline ? 'lg:grid-cols-3' : 'sm:grid-cols-3')}>
      {LANGS.map((l) => {
        const required = l.code === 'en' && !optionalEn;
        const lbl = `${label} (${l.label}${required ? '' : ', optional'})`;
        const v = value[l.code] ?? '';
        return multiline ? (
          <div key={l.code}>
            <TextArea
              ref={(el) => {
                refs.current[l.code] = el;
              }}
              label={lbl}
              required={required}
              rows={8}
              value={v}
              onChange={(e) => onChange({ ...value, [l.code]: e.target.value })}
              maxLength={max}
              hint={`${v.length.toLocaleString('en-IN')} / ${max.toLocaleString('en-IN')}`}
            />
            {images && (
              <FileDropzone
                className="mt-2"
                label={`Insert image (${l.label})`}
                variant="image"
                accept="image/jpeg,image/png"
                busy={busyCode === l.code}
                disabled={!!busyCode && busyCode !== l.code}
                prompt="Drag & drop an image to insert it"
                hint="JPG or PNG; placed at the cursor."
                onFiles={([f]) => f && insertImage(l.code, f)}
              />
            )}
          </div>
        ) : (
          <TextField
            key={l.code}
            label={lbl}
            required={required}
            value={v}
            onChange={(e) => onChange({ ...value, [l.code]: e.target.value })}
            maxLength={max}
          />
        );
      })}
      {error && <p className="text-xs text-red-600 sm:col-span-3">{error}</p>}
    </div>
  );
}

/** Upload one file for a purpose; shows whether one is attached and lets the user open or remove it. */
export function FileField({
  label,
  purpose,
  accept,
  value,
  onChange,
  required,
  onUploading,
  onPicked,
  round,
  className,
}: {
  label: string;
  purpose: string;
  accept: string;
  value: string | null | undefined;
  onChange: (key: string | null) => void;
  required?: boolean;
  onUploading?: (busy: boolean) => void;
  /** The chosen file, before upload (e.g. to read a video's duration). */
  onPicked?: (file: File) => void;
  /** Round image preview (profile photos). */
  round?: boolean;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The file chosen in this session: its name, and a local preview for images (a saved key has no preview).
  const [picked, setPicked] = useState<{ key: string; name: string; url: string | null } | null>(null);
  useEffect(() => () => void (picked?.url && URL.revokeObjectURL(picked.url)), [picked]);
  const id = `file-${purpose}-${label.replace(/\W+/g, '-')}`;
  const isImage = accept.split(',').every((a) => a.trim().startsWith('image/'));
  const mine = picked && picked.key === value ? picked : null;
  // A saved image (opened for editing) is previewed from its stored URL; a file chosen now, from the local copy.
  const saved = useFileUrl(isImage && value && !mine ? value : null);
  const previewUrl = isImage && value ? (mine?.url ?? saved.url) : null;
  return (
    <FileDropzone
      id={id}
      label={required ? label : `${label} (optional)`}
      required={required}
      accept={accept}
      variant={isImage && (previewUrl || !value) ? 'image' : 'file'}
      previewUrl={previewUrl}
      round={round}
      className={className}
      fileName={value ? (mine?.name ?? (isImage ? 'Image attached' : 'File attached')) : null}
      busy={busy}
      error={error ?? undefined}
      onRemove={required ? undefined : () => onChange(null)}
      hint={
        value && !busy ? (
          <>
            Attached.{' '}
            <button type="button" className="underline" onClick={() => filesApi.open(value)}>
              Open
            </button>
          </>
        ) : undefined
      }
      onFiles={async ([f]) => {
        if (!f) return;
        onPicked?.(f);
        setBusy(true);
        onUploading?.(true);
        setError(null);
        try {
          const key = await uploadFile(purpose, f);
          setPicked({ key, name: f.name, url: isImage && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(f) : null });
          onChange(key);
        } catch (err) {
          setError(err instanceof Error && !('isAxiosError' in err) ? err.message : toApiError(err).message);
        } finally {
          setBusy(false);
          onUploading?.(false);
        }
      }}
    />
  );
}

/** Reads a video file's duration in whole seconds (rounded up). */
export function videoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(v.duration) ? Math.ceil(v.duration) : null);
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    v.src = url;
  });
}

const LEVELS: { value: LocationLevel; label: string }[] = [
  { value: 'DIVISION', label: 'Division' },
  { value: 'DISTRICT', label: 'District' },
  { value: 'TALUKA', label: 'Taluka (Block)' },
  { value: 'VILLAGE', label: 'Village' },
];
export type AudienceDraft = {
  mode: Audience['mode'];
  areas: AreaRef[];
  tierIds: string[];
  picked: { id: string; label: string; removed?: boolean }[];
};
export function audienceOf(d: AudienceDraft): Audience {
  return d.mode === 'ALL'
    ? { mode: 'ALL' }
    : d.mode === 'FILTERED'
      ? { mode: 'FILTERED', locationIds: d.areas.map((a) => a.id), tierIds: d.tierIds }
      : { mode: 'SELECTED', profileIds: d.picked.map((p) => p.id) };
}

/** Which distributors must complete the content: all, by role and/or area, or selected ones. Later joiners are included. */
export function AudienceFields({ value, onChange }: { value: AudienceDraft; onChange: (v: AudienceDraft) => void }) {
  const tiers = useAsync(() => tiersApi.list(), []);
  const [level, setLevel] = useState<LocationLevel>('DISTRICT');
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => {
    if (value.mode !== 'SELECTED') return;
    let stale = false;
    distributorsApi
      .options(search)
      .then((r) => !stale && setResults(r.map((d) => ({ id: d.id, label: `${d.businessName} · ${d.code}` }))))
      .catch(() => !stale && setResults([]));
    return () => {
      stale = true;
    };
  }, [value.mode, search]);
  const modes: { value: Audience['mode']; label: string }[] = [
    { value: 'ALL', label: 'All distributors' },
    { value: 'FILTERED', label: 'By role / area' },
    { value: 'SELECTED', label: 'Selected distributors' },
  ];
  return (
    <fieldset className="space-y-3">
      <legend className={cn('mb-1.5 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Audience</legend>
      <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Audience">
        {modes.map((m) => (
          <button
            key={m.value}
            type="button"
            aria-pressed={value.mode === m.value}
            onClick={() => onChange({ ...value, mode: m.value })}
            className={cn(
              'rounded-lg px-3 py-1.5 text-sm',
              value.mode === m.value ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      {value.mode === 'FILTERED' && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">Roles (tiers)</p>
            <div className="flex flex-wrap gap-4">
              {(tiers.data ?? [])
                .filter((t) => t.isActive)
                .map((t) => (
                  <Checkbox
                    key={t.id}
                    label={t.name}
                    checked={value.tierIds.includes(t.id)}
                    onChange={(e) =>
                      onChange({ ...value, tierIds: e.target.checked ? [...value.tierIds, t.id] : value.tierIds.filter((x) => x !== t.id) })
                    }
                  />
                ))}
            </div>
          </div>
          <Select label="Area level" options={LEVELS} value={level} onChange={(e) => setLevel(e.target.value as LocationLevel)} />
          <AreaListPicker
            label="Areas"
            level={level}
            value={value.areas}
            onChange={(areas) => onChange({ ...value, areas })}
            hint="Distributors whose areas overlap any of these. With roles too, both must match."
          />
        </div>
      )}
      {value.mode === 'SELECTED' && (
        <div className="space-y-2 rounded-xl border border-slate-200 p-3">
          <div className="flex min-h-9 flex-wrap gap-1.5">
            {value.picked.length === 0 && <span className="px-1.5 py-1 text-sm text-slate-400">Nobody chosen yet</span>}
            {value.picked.map((p) => (
              <span
                key={p.id}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full py-0.5 pr-1 pl-2.5 text-sm',
                  p.removed ? 'bg-red-50 text-red-700 line-through' : 'bg-brand-50 text-brand-800',
                )}
                title={p.removed ? 'This distributor was removed. Take it out before saving.' : undefined}
              >
                {p.label}
                {p.removed && <span className="no-underline"> (removed)</span>}
                <button
                  type="button"
                  aria-label={`Remove ${p.label}`}
                  onClick={() => onChange({ ...value, picked: value.picked.filter((x) => x.id !== p.id) })}
                  className="rounded-full p-0.5 hover:bg-brand-100"
                >
                  <X className="size-3.5" />
                </button>
              </span>
            ))}
          </div>
          <SearchInput value={search} onChange={setSearch} placeholder="Search distributors by name, mobile or code" />
          <ul className="max-h-40 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100">
            {results
              .filter((r) => !value.picked.some((p) => p.id === r.id))
              .slice(0, 30)
              .map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => onChange({ ...value, picked: [...value.picked, r] })}
                    className="w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50"
                  >
                    {r.label}
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </fieldset>
  );
}
