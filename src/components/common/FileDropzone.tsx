import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FileText, ImagePlus, Loader2, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';

interface Props {
  /** Field label above the box, e.g. "Photo". */
  label?: string;
  required?: boolean;
  /** Same value as an <input type="file" accept>: extensions and/or MIME types, comma separated. */
  accept?: string;
  multiple?: boolean;
  /** Receives the dropped / chosen files that match `accept`. The caller uploads them. */
  onFiles: (files: File[]) => void | Promise<unknown>;
  /** Uploading: the box shows a spinner and ignores new files. */
  busy?: boolean;
  disabled?: boolean;
  /** Short help under the box, e.g. "JPG or PNG, up to 2 MB." */
  hint?: ReactNode;
  error?: string;
  /** 'image' shows `previewUrl` as a picture; 'file' shows `fileName`. */
  variant?: 'image' | 'file';
  /** Image currently chosen / saved (variant image). */
  previewUrl?: string | null;
  /** Name of the file currently chosen (variant file). */
  fileName?: string | null;
  /** Shows a Remove button next to the current image / file. */
  onRemove?: () => void;
  /** Text inside the empty box (default: "Drag & drop a photo here" / "Drag & drop a file here"). */
  prompt?: string;
  /** Round preview (profile photos). */
  round?: boolean;
  id?: string;
  className?: string;
}

/** Does a file match an accept list such as "image/jpeg,image/png" or ".xlsx,.csv" or "image/*"? */
export function acceptsFile(accept: string | undefined, file: File): boolean {
  if (!accept?.trim()) return true;
  const name = file.name.toLowerCase();
  const type = (file.type || '').toLowerCase();
  return accept
    .split(',')
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .some((a) => (a.startsWith('.') ? name.endsWith(a) : a.endsWith('/*') ? type.startsWith(a.slice(0, -1)) : type === a));
}

/** "image/jpeg,image/png" → "JPG, PNG"; ".xlsx,.csv" → "XLSX, CSV". */
export function acceptLabel(accept: string | undefined): string {
  if (!accept) return 'any file';
  const names = accept
    .split(',')
    .map((a) => a.trim().toLowerCase())
    .filter(Boolean)
    .map((a) => {
      if (a.startsWith('.')) return a.slice(1).toUpperCase();
      if (a === 'image/jpeg') return 'JPG';
      if (a === 'application/pdf') return 'PDF';
      if (a.endsWith('/*')) return `${a.slice(0, -2)} files`;
      if (a.includes('spreadsheetml')) return 'XLSX';
      if (a.includes('wordprocessingml')) return 'DOCX';
      return (a.split('/')[1] ?? a).toUpperCase();
    })
    .map((n) => (n === 'JPEG' ? 'JPG' : n));
  return [...new Set(names)].join(', ');
}

/**
 * Upload box: drag & drop one or more files onto it, or click it (or press Enter / Space) to browse. Files that do not match
 * `accept` are refused with a message. The real <input type="file"> stays in the page (visually hidden) and is named by
 * `label`, so forms and tests keep working with it.
 */
export function FileDropzone({
  label,
  required,
  accept,
  multiple,
  onFiles,
  busy,
  disabled,
  hint,
  error,
  variant = 'file',
  previewUrl,
  fileName,
  onRemove,
  prompt,
  round,
  id,
  className,
}: Props) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const off = disabled || busy;
  const hasValue = variant === 'image' ? !!previewUrl : !!fileName;

  const take = (list: FileList | null) => {
    const all = [...(list ?? [])];
    if (!all.length) return;
    const ok = all.filter((f) => acceptsFile(accept, f));
    const picked = multiple ? ok : ok.slice(0, 1);
    setRefused(ok.length < all.length ? `Only ${acceptLabel(accept)} files can be uploaded here.` : null);
    if (picked.length) void onFiles(picked);
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!off) take(e.dataTransfer.files);
  };
  const browse = () => !off && input.current?.click();

  const message = error || refused;
  const Icon = variant === 'image' ? ImagePlus : UploadCloud;

  return (
    <div className={className}>
      {label && (
        <label htmlFor={inputId} className={cn('mb-1 block text-sm font-medium text-slate-700', required && REQUIRED_MARK)}>
          {label}
        </label>
      )}
      <input
        ref={input}
        id={inputId}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={off}
        aria-required={required || undefined}
        aria-invalid={!!message || undefined}
        className="sr-only"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = ''; // the same file can be chosen again after Remove
        }}
      />
      <div
        role="button"
        tabIndex={off ? -1 : 0}
        aria-disabled={off || undefined}
        aria-label={`${label ? `${label}: ` : ''}drag and drop or browse`}
        onClick={browse}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            browse();
          }
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          if (!off) setOver(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = off ? 'none' : 'copy';
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={onDrop}
        className={cn(
          'group flex items-center gap-4 rounded-xl border-2 border-dashed px-4 py-4 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-brand-300',
          off ? 'cursor-not-allowed opacity-70' : 'cursor-pointer',
          over
            ? 'border-brand-500 bg-brand-50'
            : message
              ? 'border-red-300 bg-red-50/40'
              : 'border-slate-300 bg-slate-50/60 hover:border-brand-400 hover:bg-brand-50/40',
        )}
      >
        {variant === 'image' && hasValue ? (
          <img
            src={previewUrl!}
            alt={label ? `${label} preview` : 'Preview'}
            className={cn('size-20 shrink-0 border border-white object-cover shadow-sm', round ? 'rounded-full' : 'rounded-lg')}
          />
        ) : variant === 'file' && hasValue ? (
          <span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-brand-700">
            <FileText className="size-6" aria-hidden />
          </span>
        ) : (
          <span
            className={cn(
              'flex shrink-0 items-center justify-center bg-white text-brand-600 shadow-sm ring-1 ring-slate-200',
              variant === 'image' ? 'size-20' : 'size-12',
              round ? 'rounded-full' : 'rounded-lg',
            )}
          >
            {busy ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <Icon className="size-6" aria-hidden />}
          </span>
        )}
        <div className="min-w-0 flex-1 text-sm">
          {busy ? (
            <p className="font-medium text-slate-700">Uploading…</p>
          ) : hasValue ? (
            <>
              <p className="truncate font-medium text-slate-800">{variant === 'file' ? fileName : (fileName ?? 'Photo ready')}</p>
              <p className="text-slate-500">
                Drop another {variant === 'image' ? 'photo' : 'file'} or{' '}
                <span className="font-medium text-brand-700 underline">browse</span> to replace it.
              </p>
            </>
          ) : (
            <>
              <p className="font-medium text-slate-800">
                {prompt ??
                  (variant === 'image' ? 'Drag & drop a photo here' : multiple ? 'Drag & drop files here' : 'Drag & drop a file here')}
              </p>
              <p className="text-slate-500">
                or <span className="font-medium text-brand-700 underline">browse</span> from your computer
              </p>
            </>
          )}
        </div>
        {hasValue && !busy && (
          <div className="flex shrink-0 items-center gap-1">
            <span className="hidden rounded-md p-1.5 text-brand-700 sm:inline-flex" aria-hidden>
              <RefreshCw className="size-4" />
            </span>
            {onRemove && (
              <button
                type="button"
                aria-label={`Remove ${label ?? (variant === 'image' ? 'photo' : 'file')}`}
                disabled={disabled}
                onClick={(e) => {
                  e.stopPropagation();
                  setRefused(null);
                  onRemove();
                }}
                className="inline-flex rounded-md p-1.5 text-red-600 hover:bg-red-50"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            )}
          </div>
        )}
      </div>
      {message ? (
        <p className="mt-1 text-xs text-red-600" role="alert">
          {message}
        </p>
      ) : hint ? (
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}
