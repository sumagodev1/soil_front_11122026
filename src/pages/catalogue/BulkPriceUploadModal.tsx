import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { productsApi, type PriceUpload } from '@/api/products.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { todayIst } from './ProductModals';

const MAX_MB = 5;

/** Bulk Price Upload: template → upload → preview with row / column errors → import valid rows with one date and reason. */
export function BulkPriceUploadModal({ open, onClose, onImported }: { open: boolean; onClose: () => void; onImported: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PriceUpload | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState(todayIst());
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<'template' | 'preview' | 'commit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setPreview(null);
    setOnlyProblems(false);
    setEffectiveFrom(todayIst());
    setReason('');
    setError(null);
  }, [open]);

  async function run<T>(kind: 'template' | 'preview' | 'commit', fn: () => Promise<T>) {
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
      return setError(`The file is larger than ${MAX_MB} MB.`);
    }
    setFile(f);
  }

  async function commit() {
    if (effectiveFrom < todayIst()) return setError('Effective From must be today or later');
    if (reason.trim().length < 10 || reason.trim().length > 250) return setError('Reason: 10–250 characters');
    const r = await run('commit', () => productsApi.commitUpload(file!, effectiveFrom, reason.trim()));
    if (r) {
      toast.success(`Prices imported for ${r.imported} pack(s)${r.summary.errors ? `; ${r.summary.errors} row(s) skipped` : ''}`);
      onImported();
      onClose();
    }
  }

  const s = preview?.summary;
  const rows = (preview?.rows ?? []).filter((r) => !onlyProblems || r.status === 'error' || r.warnings.length);
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="xl"
      title="Bulk price upload"
      description="One row per pack size. Rows with errors are skipped; warnings do not block."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={!!busy}>
            Cancel
          </Button>
          {preview ? (
            <Button onClick={commit} loading={busy === 'commit'} disabled={!s?.valid}>
              Import {s?.valid} valid row{s?.valid === 1 ? '' : 's'}
            </Button>
          ) : (
            <Button
              onClick={() => run('preview', async () => setPreview(await productsApi.previewUpload(file!)))}
              loading={busy === 'preview'}
              disabled={!file}
            >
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
            <p className="mt-0.5 text-xs text-slate-500">Every active pack with its current prices; one column per active tier.</p>
            <Button
              variant="ghost"
              className="mt-2"
              loading={busy === 'template'}
              onClick={() => run('template', productsApi.downloadTemplate)}
            >
              <Download className="size-4" /> Download template
            </Button>
          </li>
          <li className="rounded-xl border border-slate-200 p-3">
            <label htmlFor="price-upload-file" className={cn('text-sm font-medium text-slate-800', REQUIRED_MARK)}>
              2. Upload the filled file
            </label>
            <p className="mt-0.5 text-xs text-slate-500">.xlsx or .csv, up to {MAX_MB} MB and 5,000 rows.</p>
            <input
              id="price-upload-file"
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              onChange={(e) => choose(e.target.files?.[0] ?? null)}
              className="mt-2 block w-full text-sm text-slate-600"
            />
          </li>
        </ol>
        {s && (
          <>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <FileSpreadsheet className="size-4 text-brand-600" aria-hidden />
              <span>
                <strong>{s.total}</strong> rows: <strong className="text-emerald-700">{s.valid} valid</strong>
                {s.errors > 0 && <strong className="text-red-700">, {s.errors} with errors (skipped)</strong>}
                {s.warnings > 0 && <strong className="text-amber-700">, {s.warnings} with warnings</strong>}
              </span>
              <Checkbox label="Only rows with problems" checked={onlyProblems} onChange={(e) => setOnlyProblems(e.target.checked)} />
            </div>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Row</th>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Pack</th>
                    <th className="px-3 py-2">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rows.map((r) => (
                    <tr key={r.row} className="align-top">
                      <td className="px-3 py-2 tabular-nums">{r.row}</td>
                      <td className="px-3 py-2">
                        {r.productName} <span className="font-mono text-xs text-slate-500">{r.productCode}</span>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{r.pack}</td>
                      <td className="px-3 py-2">
                        {r.status === 'error' ? (
                          <ul className="space-y-0.5 text-red-700">
                            {r.errors.map((e, i) => (
                              <li key={i}>
                                <strong>{e.column}:</strong> {e.message}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <>
                            <Badge tone="green">Valid</Badge>
                            {r.warnings.map((w) => (
                              <p key={w} className="text-xs text-amber-700">
                                {w}
                              </p>
                            ))}
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {s.valid > 0 && (
              <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
                <TextField
                  label="Effective from"
                  required
                  type="date"
                  min={todayIst()}
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                />
                <TextArea label="Reason" required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={250} />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
