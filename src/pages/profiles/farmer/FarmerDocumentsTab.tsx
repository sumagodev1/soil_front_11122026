import { useEffect, useState, type FormEvent } from 'react';
import { Upload } from 'lucide-react';
import { farmerManagementApi, type DocumentType, type FarmerDetail, type FarmerDocument } from '@/api/farmerManagement.api';
import { uploadFile } from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { DocumentPreview, Field, Fields, MapLink, Section } from '../BusinessProfileParts';
import { DOCUMENT_LABEL, DOCUMENT_RULES, failure, formatDay, todayIso, type Failure } from './farmerParts';

const TYPES = Object.keys(DOCUMENT_LABEL) as DocumentType[];
const TYPE_OPTIONS = TYPES.map((t) => ({ value: t, label: DOCUMENT_LABEL[t] }));

/** Farm location & documents tab: map pin, soil reports, product bills and farm photos grouped by upload date. */
export function FarmerDocumentsTab({ farmer, canUpload }: { farmer: FarmerDetail; canUpload: boolean }) {
  const [type, setType] = useState<DocumentType | ''>('');
  const [uploading, setUploading] = useState(false);
  const docs = useAsync(() => farmerManagementApi.documents(farmer.id, type || undefined), [farmer.id, type]);

  // Newest upload date first; within a date, the server's order (newest first).
  const byDate = new Map<string, FarmerDocument[]>();
  for (const d of docs.data ?? []) byDate.set(d.uploadDate, [...(byDate.get(d.uploadDate) ?? []), d]);
  const groups = [...byDate].sort(([a], [b]) => b.localeCompare(a)).map(([date, items]) => ({ date, items }));

  return (
    <div className="space-y-4">
      <Section title="Farm location">
        <Fields>
          <Field label="Village">{farmer.villagePath}</Field>
          <Field label="Farm pin">
            <MapLink lat={farmer.farmLatitude} lng={farmer.farmLongitude} />
          </Field>
          <Field label="Farm address">{farmer.farmAddress}</Field>
        </Fields>
      </Section>

      <Section title="Documents">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Select
            aria-label="Document type"
            placeholder="All documents"
            className="w-56"
            value={type}
            onChange={(e) => setType(e.target.value as DocumentType | '')}
            options={TYPE_OPTIONS}
          />
          {canUpload && (
            <Button variant="secondary" className="ml-auto" onClick={() => setUploading(true)}>
              <Upload className="size-4" /> Upload
            </Button>
          )}
        </div>
        {docs.error ? (
          <Alert tone="error">{docs.error}</Alert>
        ) : docs.loading && !docs.data ? (
          <Spinner />
        ) : groups.length === 0 ? (
          <p className="text-sm text-slate-500">{type ? `No ${DOCUMENT_LABEL[type].toLowerCase()}s yet.` : 'No documents yet.'}</p>
        ) : (
          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g.date} aria-label={`Uploaded ${formatDay(g.date)}`}>
                <h4 className="mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Uploaded {formatDay(g.date)}</h4>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {g.items.map((d) => (
                    <DocumentCard key={d.id} doc={d} />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Section>

      <UploadDocumentsModal
        open={uploading}
        farmerId={farmer.id}
        onClose={() => setUploading(false)}
        onDone={() => {
          void docs.reload();
        }}
      />
    </div>
  );
}

function DocumentCard({ doc: d }: { doc: FarmerDocument }) {
  return (
    <li className="space-y-1.5 rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="blue">{DOCUMENT_LABEL[d.type]}</Badge>
        {d.hiddenByFarmerAt && (
          <Badge tone="amber" title={`Hidden on ${formatDateTime(d.hiddenByFarmerAt)}`}>
            Hidden by farmer
          </Badge>
        )}
      </div>
      <DocumentPreview fileKey={d.fileKey} label={`${DOCUMENT_LABEL[d.type]} ${d.fileName}`} />
      <p className="truncate text-slate-700" title={d.fileName}>
        {d.fileName}
      </p>
      {d.reportDate && <p className="text-xs text-slate-500">Report date {formatDay(d.reportDate)}</p>}
      {d.labName && <p className="text-xs text-slate-500">Lab: {d.labName}</p>}
      {d.purchaseDate && <p className="text-xs text-slate-500">Purchased {formatDay(d.purchaseDate)}</p>}
      {d.note && <p className="text-xs text-slate-600">{d.note}</p>}
      <p className="text-xs text-slate-400">
        {d.uploadedByFarmer ? 'Uploaded by the farmer' : d.uploadedBy ? `Uploaded by ${d.uploadedBy.name}` : 'Uploaded'} ·{' '}
        {formatDateTime(d.createdAt)}
      </p>
    </li>
  );
}

function UploadDocumentsModal({
  open,
  farmerId,
  onClose,
  onDone,
}: {
  open: boolean;
  farmerId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [type, setType] = useState<DocumentType>('SOIL_REPORT');
  const [files, setFiles] = useState<File[]>([]);
  const [reportDate, setReportDate] = useState('');
  const [labName, setLabName] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);
  const rule = DOCUMENT_RULES[type];

  useEffect(() => {
    if (!open) return;
    setType('SOIL_REPORT');
    setFiles([]);
    setReportDate('');
    setLabName('');
    setPurchaseDate('');
    setNote('');
    setErrors({});
    setError(null);
  }, [open]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const fe: Record<string, string> = {};
    if (files.length === 0) fe.files = 'Choose at least one file';
    else if (files.length > rule.max) fe.files = `At most ${rule.max} files per upload`;
    const today = todayIso();
    if (type === 'SOIL_REPORT' && reportDate > today) fe.reportDate = 'Cannot be in the future';
    if (type === 'PRODUCT_BILL' && purchaseDate > today) fe.purchaseDate = 'Cannot be in the future';
    setErrors(fe);
    if (Object.keys(fe).length) return;
    setSaving(true);
    setError(null);
    try {
      const fileKeys: string[] = [];
      for (const file of files) fileKeys.push(await uploadFile(type, file));
      const created = await farmerManagementApi.addDocuments(farmerId, {
        type,
        fileKeys,
        ...(type === 'SOIL_REPORT' ? { reportDate: reportDate || null, labName: labName.trim() || null } : {}),
        ...(type === 'PRODUCT_BILL' ? { purchaseDate: purchaseDate || null } : {}),
        note: note.trim() || null,
      });
      toast.success(`${created.length} ${created.length === 1 ? 'file' : 'files'} added`);
      onDone();
      onClose();
    } catch (err) {
      const f = failure(err);
      setError(f);
      setErrors({
        files: f.fields['body.fileKeys'] ?? '',
        reportDate: f.fields['body.reportDate'] ?? '',
        purchaseDate: f.fields['body.purchaseDate'] ?? '',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      title="Upload documents"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="farmer-documents-form" loading={saving}>
            Upload
          </Button>
        </>
      }
    >
      <form id="farmer-documents-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error.message}</Alert>}
        <Select
          label="Type"
          required
          value={type}
          onChange={(e) => {
            setType(e.target.value as DocumentType);
            setFiles([]);
          }}
          options={TYPE_OPTIONS}
        />
        <div>
          <label className={cn('text-sm font-medium text-slate-700', REQUIRED_MARK)} htmlFor="farmer-documents-files">
            Files
          </label>
          <input
            key={type}
            id="farmer-documents-files"
            type="file"
            multiple
            accept={rule.accept}
            className="mt-1 block text-sm"
            disabled={saving}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
          />
          <p className={`mt-1 text-xs ${errors.files ? 'text-red-600' : 'text-slate-500'}`}>
            {saving ? 'Uploading…' : errors.files || (files.length ? `${files.length} selected. ${rule.hint}` : rule.hint)}
          </p>
        </div>
        {type === 'SOIL_REPORT' && (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Report date"
              type="date"
              max={todayIso()}
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              error={errors.reportDate || undefined}
            />
            <TextField label="Lab name" maxLength={100} value={labName} onChange={(e) => setLabName(e.target.value)} />
          </div>
        )}
        {type === 'PRODUCT_BILL' && (
          <TextField
            label="Purchase date"
            type="date"
            max={todayIso()}
            value={purchaseDate}
            onChange={(e) => setPurchaseDate(e.target.value)}
            error={errors.purchaseDate || undefined}
          />
        )}
        <TextField label="Note" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
      </form>
    </Modal>
  );
}
