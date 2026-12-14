import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationImportApi, type ImportResult, type ImportRowStatus, type LocationLevel } from '@/api/locations.api';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { toast } from '@/components/feedback/toast';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';

const STATUS: Record<ImportRowStatus, { label: string; tone: BadgeTone }> = {
  new: { label: 'Adds places', tone: 'green' },
  update: { label: 'Updates village', tone: 'blue' },
  unchanged: { label: 'Already there', tone: 'gray' },
  error: { label: 'Error', tone: 'red' },
};
const LEVELS: LocationLevel[] = ['STATE', 'DIVISION', 'DISTRICT', 'TALUKA', 'VILLAGE'];
const MAX_MB = 5;

/** Location Master import: download the template, upload it, check the row-by-row preview, import the valid rows. */
export function LocationImportModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [busy, setBusy] = useState<'preview' | 'commit' | 'template' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview(null);
    setOnlyErrors(false);
    setError(null);
  }, [open]);

  async function run<T>(kind: 'preview' | 'commit' | 'template', fn: () => Promise<T>) {
    setBusy(kind);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      setError(toApiError(err).message);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  function choose(f: File | null) {
    setPreview(null);
    setError(null);
    if (f && f.size > MAX_MB * 1024 * 1024) {
      setFile(null);
      setError(`The file is larger than ${MAX_MB} MB. Split it into smaller files.`);
      return;
    }
    setFile(f);
  }

  async function doPreview() {
    const r = await run('preview', () => locationImportApi.preview(file!));
    if (r) {
      setPreview(r);
      setOnlyErrors(r.summary.errors > 0 && r.summary.valid === 0);
    }
  }

  async function doCommit() {
    const r = await run('commit', () => locationImportApi.commit(file!));
    if (r) {
      toast.success(`Imported ${r.summary.valid} row(s)${r.summary.errors ? `, skipped ${r.summary.errors} with errors` : ''}`);
      onImported();
      onClose();
    }
  }

  const s = preview?.summary;
  const rows = (preview?.rows ?? []).filter((r) => !onlyErrors || r.status === 'error');
  const nothingToDo = s && s.valid > 0 && LEVELS.every((l) => !s.create[l]) && !s.updateVillages;

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="xl"
      title="Import locations from Excel"
      description="Each row is a path from the State down. Places that already exist are reused, so a file can be uploaded again safely."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={!!busy}>
            Cancel
          </Button>
          {preview ? (
            <Button onClick={doCommit} loading={busy === 'commit'} disabled={!s?.valid || !!nothingToDo}>
              Import {s?.valid} valid row{s?.valid === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button onClick={doPreview} loading={busy === 'preview'} disabled={!file}>
              Check file
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <ol className="grid gap-3 sm:grid-cols-2">
          <li className="rounded-xl border border-slate-200 p-3">
            <p className="text-sm font-medium text-slate-800">1. Get the template</p>
            <p className="mt-0.5 text-xs text-slate-500">State, Division, District, Taluka, Village, LGD code, latitude, longitude.</p>
            <Button
              variant="ghost"
              className="mt-2"
              loading={busy === 'template'}
              onClick={() => run('template', locationImportApi.downloadTemplate)}
            >
              <Download className="size-4" /> Download template
            </Button>
          </li>
          <li className="rounded-xl border border-slate-200 p-3">
            <label htmlFor="location-import-file" className={cn('text-sm font-medium text-slate-800', REQUIRED_MARK)}>
              2. Upload the filled file
            </label>
            <p className="mt-0.5 text-xs text-slate-500">.xlsx or .csv, up to {MAX_MB} MB and 20,000 rows.</p>
            <input
              id="location-import-file"
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-700 hover:file:bg-brand-100"
            />
          </li>
        </ol>

        {s && (
          <>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <FileSpreadsheet className="size-4 text-brand-600" aria-hidden />
              <span>
                <strong>{s.total}</strong> rows: <strong className="text-emerald-700">{s.valid} valid</strong>
                {s.errors > 0 && (
                  <>
                    , <strong className="text-red-700">{s.errors} with errors</strong> (skipped)
                  </>
                )}
              </span>
            </div>
            <dl className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {LEVELS.map((l) => (
                <div key={l} className="rounded-lg bg-slate-50 px-3 py-2">
                  <dt className="text-xs text-slate-500">New {LEVEL_LABEL[l]}s</dt>
                  <dd className="text-lg font-semibold text-slate-900 tabular-nums">{s.create[l]}</dd>
                </div>
              ))}
              <div className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">Villages updated</dt>
                <dd className="text-lg font-semibold text-slate-900 tabular-nums">{s.updateVillages}</dd>
              </div>
            </dl>
            {nothingToDo && <Alert tone="info">Everything in this file is already in the Location Master.</Alert>}
            {s.errors > 0 && (
              <div className="flex gap-1 text-sm" role="group" aria-label="Rows to show">
                {[false, true].map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    aria-pressed={onlyErrors === v}
                    onClick={() => setOnlyErrors(v)}
                    className={cn(
                      'rounded-lg px-3 py-1',
                      onlyErrors === v ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-slate-100',
                    )}
                  >
                    {v ? `Errors (${s.errors})` : `All rows (${s.total})`}
                  </button>
                ))}
              </div>
            )}
            <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 uppercase">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Path</th>
                    <th className="px-3 py-2">Result</th>
                    <th className="px-3 py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.slice(0, 1000).map((r) => (
                    <tr key={r.row} className={r.status === 'error' ? 'bg-red-50/40' : undefined}>
                      <td className="px-3 py-1.5 text-slate-500 tabular-nums">{r.row}</td>
                      <td className="px-3 py-1.5 text-slate-800">{r.path || <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-1.5">
                        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                      </td>
                      <td className="px-3 py-1.5 text-xs text-slate-600">
                        {r.status === 'error' ? r.errors.join('; ') : r.creates.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length > 1000 && <p className="px-3 py-2 text-xs text-slate-500">Showing the first 1,000 of {rows.length} rows.</p>}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
