import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link2, MapPinPlus, XCircle } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { locationsApi, otherVillagesApi, type OtherVillage, type OtherVillageStatus } from '@/api/locations.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { DataTable, type Column } from '@/components/common/DataTable';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { RowActions } from '@/components/common/RowActions';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';
import { LocationCascade } from '@/pages/profiles/ProfileParts';

const TABS: { value: OtherVillageStatus; label: string }[] = [
  { value: 'PENDING', label: 'To review' },
  { value: 'ADDED', label: 'Added' },
  { value: 'MAPPED', label: 'Mapped' },
  { value: 'REJECTED', label: 'Rejected' },
];

type Action = { kind: 'add' | 'map' | 'reject'; r: OtherVillage };

/**
 * Villages typed as "Other" because they were missing from the list (Admin Panel §4.3). Map each to
 * an existing village or add it; one decision covers every request with the same name in the Taluka.
 */
export function OtherVillagesPage() {
  const { can } = useCan();
  const [status, setStatus] = useState<OtherVillageStatus>('PENDING');
  const [search, setSearch] = useState('');
  const list = useAsync(() => otherVillagesApi.list({ status, ...(search ? { search } : {}) }), [status, search]);
  const [acting, setActing] = useState<Action | null>(null);
  const pending = status === 'PENDING';

  const columns = useMemo<Column<OtherVillage>[]>(() => {
    const cols: Column<OtherVillage>[] = [
      { key: 'name', header: 'Typed village', cell: (r) => <span className="font-medium text-slate-900">{r.name}</span> },
      { key: 'taluka', header: 'Taluka', cell: (r) => <span className="text-sm text-slate-700">{r.talukaPath}</span> },
      {
        key: 'farmer',
        header: 'Farmer waiting',
        cell: (r) =>
          r.farmer ? (
            <span className="text-sm">
              {r.farmer.name} <span className="font-mono text-xs text-slate-500">{r.farmer.code}</span>
            </span>
          ) : (
            <span className="text-slate-400">—</span>
          ),
      },
      {
        key: 'createdAt',
        header: 'Sent',
        cell: (r) => <span className="whitespace-nowrap text-slate-600">{formatDateTime(r.createdAt)}</span>,
      },
    ];
    if (!pending) {
      cols.push({
        key: 'result',
        header: 'Result',
        cell: (r) => (
          <span className="text-sm text-slate-700">
            {r.village?.name ?? r.note ?? '—'}
            {r.resolvedAt && <span className="block text-xs text-slate-500">{formatDateTime(r.resolvedAt)}</span>}
          </span>
        ),
      });
    } else {
      cols.push({
        key: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (r) => (
          <RowActions
            label={`Actions for ${r.name}`}
            actions={[
              {
                label: 'Add as a new village',
                icon: MapPinPlus,
                hidden: !can('locations:create'),
                onClick: () => setActing({ kind: 'add', r }),
              },
              { label: 'Map to an existing village', icon: Link2, onClick: () => setActing({ kind: 'map', r }) },
              { label: 'Reject', icon: XCircle, danger: true, onClick: () => setActing({ kind: 'reject', r }) },
            ]}
          />
        ),
      });
    }
    return cols;
  }, [can, pending]);

  return (
    <>
      <PageHeader
        title="Other Villages"
        description='Villages typed as "Other" because they were missing from the list. Add each one or map it to the right village; farmers waiting for it get the village.'
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Status">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              aria-pressed={status === t.value}
              onClick={() => setStatus(t.value)}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                status === t.value ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <SearchInput className="w-full sm:w-64" value={search} onChange={setSearch} placeholder="Search village name" />
      </div>
      <DataTable
        columns={columns}
        rows={list.data ?? []}
        rowKey={(r) => r.id}
        loading={list.loading && !list.data}
        error={list.error}
        onRetry={list.reload}
        emptyTitle={pending ? 'Nothing to review' : 'No requests here'}
      />
      <ResolveModal action={acting} onClose={() => setActing(null)} onDone={list.reload} />
    </>
  );
}

function ResolveModal({ action, onClose, onDone }: { action: Action | null; onClose: () => void; onDone: () => void }) {
  const r = action?.r;
  const kind = action?.kind;
  const siblings = useAsync(() => locationsApi.options(r!.talukaId, 'VILLAGE'), [r?.id], kind === 'map');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [villageId, setVillageId] = useState('');
  const [elsewhere, setElsewhere] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!action) return;
    setName(action.r.name);
    setCode('');
    setLat('');
    setLng('');
    setVillageId('');
    setElsewhere(false);
    setReason('');
    setError(null);
  }, [action]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    let call: () => Promise<{ resolved: number; farmersUpdated: number }>;
    if (kind === 'add') {
      const la = lat.trim() === '' ? null : Number(lat);
      const ln = lng.trim() === '' ? null : Number(lng);
      if (name.trim().length < 2) return setError('Name must be 2–100 characters');
      if ((la === null) !== (ln === null) || (la !== null && (Number.isNaN(la) || Number.isNaN(ln!))))
        return setError('Give both latitude and longitude, or neither');
      if (code && !/^\d{1,20}$/.test(code)) return setError('LGD code: digits only, up to 20');
      call = () => otherVillagesApi.add(r!.id, { name: name.trim(), code: code || null, latitude: la, longitude: ln });
    } else if (kind === 'map') {
      if (!villageId) return setError('Choose the village');
      call = () => otherVillagesApi.map(r!.id, villageId);
    } else {
      if (reason.trim().length < 3) return setError('Give a reason');
      call = () => otherVillagesApi.reject(r!.id, reason.trim());
    }
    setBusy(true);
    try {
      const res = await call();
      toast.success(
        `${res.resolved} request(s) resolved${res.farmersUpdated ? `, ${res.farmersUpdated} farmer(s) moved to the village` : ''}`,
      );
      onDone();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const title = kind === 'add' ? `Add "${r?.name}" as a village` : kind === 'map' ? `Map "${r?.name}" to a village` : `Reject "${r?.name}"`;
  return (
    <Modal
      open={!!action}
      onClose={onClose}
      busy={busy}
      size="md"
      title={title}
      description={r ? `Taluka: ${r.talukaPath}. Every pending request with this name in the Taluka is resolved together.` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="other-village-form" loading={busy} variant={kind === 'reject' ? 'danger' : 'primary'}>
            {kind === 'add' ? 'Add village' : kind === 'map' ? 'Map' : 'Reject'}
          </Button>
        </>
      }
    >
      <form id="other-village-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        {kind === 'add' && (
          <>
            <TextField
              label="Village name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={100}
              hint="Correct the spelling if needed."
            />
            <TextField
              label="LGD code (optional)"
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              maxLength={20}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField label="Latitude (optional)" inputMode="decimal" value={lat} onChange={(e) => setLat(e.target.value)} />
              <TextField label="Longitude (optional)" inputMode="decimal" value={lng} onChange={(e) => setLng(e.target.value)} />
            </div>
          </>
        )}
        {kind === 'map' &&
          (elsewhere ? (
            <>
              <LocationCascade target="VILLAGE" onPick={(o) => setVillageId(o.id)} />
              <Button variant="ghost" onClick={() => (setElsewhere(false), setVillageId(''))}>
                Back to villages in this Taluka
              </Button>
            </>
          ) : (
            <>
              <Select
                searchable
                label={`Villages in ${r?.taluka.name ?? 'the Taluka'}`}
                required
                placeholder={siblings.data?.length ? 'Choose the village' : 'No active villages here'}
                options={(siblings.data ?? []).map((v) => ({ value: v.id, label: v.name }))}
                value={villageId}
                onChange={(e) => setVillageId(e.target.value)}
              />
              <Button variant="ghost" onClick={() => (setElsewhere(true), setVillageId(''))}>
                The village is in another Taluka
              </Button>
            </>
          ))}
        {kind === 'reject' && (
          <TextArea label="Reason" required rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} />
        )}
      </form>
    </Modal>
  );
}
