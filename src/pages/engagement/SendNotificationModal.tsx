import { useEffect, useState, type FormEvent } from 'react';
import { ImagePlus, Paperclip, Users, X } from 'lucide-react';
import { cropsApi } from '@/api/crops.api';
import { toApiError } from '@/api/errors';
import type { LocationLevel } from '@/api/locations.api';
import {
  APP_LABEL,
  CAMPAIGN_APPS,
  LIMITS,
  LINK_SCREENS,
  notificationsApi,
  uploadFile,
  type Audience,
  type AudienceCount,
  type CampaignApp,
} from '@/api/notifications.api';
import type { AreaRef } from '@/api/profiles.api';
import { distributorsApi, farmersApi, officersApi } from '@/api/profiles.api';
import { tiersApi } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { TextArea } from '@/components/common/TextArea';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { AreaListPicker } from '@/pages/profiles/ProfileParts';

type Mode = Audience['mode'];
type Picked = { id: string; label: string };
const MAX_ATTACHMENTS = 5;

const FILTER_LEVELS: Record<CampaignApp, LocationLevel[]> = {
  FARMER: ['DISTRICT', 'TALUKA', 'VILLAGE'],
  DISTRIBUTOR: ['DIVISION', 'DISTRICT', 'TALUKA', 'VILLAGE'],
  OFFICER: [],
};
const LEVEL_NAME: Partial<Record<LocationLevel, string>> = {
  DIVISION: 'Division',
  DISTRICT: 'District',
  TALUKA: 'Taluka (Block)',
  VILLAGE: 'Village',
};

async function searchProfiles(app: CampaignApp, q: string): Promise<Picked[]> {
  if (app === 'FARMER') return (await farmersApi.options(q)).map((f) => ({ id: f.id, label: `${f.name} · ${f.code}` }));
  if (app === 'DISTRIBUTOR') return (await distributorsApi.options(q)).map((d) => ({ id: d.id, label: `${d.businessName} · ${d.code}` }));
  return (await officersApi.options(q)).map((o) => ({ id: o.id, label: `${o.name} · ${o.code}` }));
}

/** Send or schedule a message. Shows how many will receive it and asks to confirm before sending. */
export function SendNotificationModal({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: () => void }) {
  const [app, setApp] = useState<CampaignApp>('FARMER');
  const [mode, setMode] = useState<Mode>('ALL');
  const [level, setLevel] = useState<LocationLevel>('DISTRICT');
  const [areas, setAreas] = useState<AreaRef[]>([]);
  const [tierIds, setTierIds] = useState<string[]>([]);
  /** Farmers only: an ACTIVE plantation of one of these crops (step 16). */
  const [cropIds, setCropIds] = useState<string[]>([]);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<Picked[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [files, setFiles] = useState<{ name: string; key: string }[]>([]);
  const [image, setImage] = useState<{ name: string; key: string } | null>(null);
  const [link, setLink] = useState('');
  const [later, setLater] = useState(false);
  const [when, setWhen] = useState('');
  const [count, setCount] = useState<AudienceCount | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'upload' | 'send' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const tiers = useAsync(() => tiersApi.list(), [], open && app === 'DISTRIBUTOR');
  const { can } = useCan();
  const canListCrops = can('crops:list');
  const crops = useAsync(() => cropsApi.list({ status: 'active' }), [], open && app === 'FARMER' && mode === 'FILTERED' && canListCrops);

  useEffect(() => {
    if (!open) return;
    setApp('FARMER');
    setTitle('');
    setMessage('');
    setLater(false);
    setWhen('');
    setConfirming(false);
    setError(null);
  }, [open]);

  // A new app starts with a fresh audience and extras.
  useEffect(() => {
    setMode('ALL');
    setLevel(FILTER_LEVELS[app][0] ?? 'DISTRICT');
    setAreas([]);
    setTierIds([]);
    setCropIds([]);
    setPicked([]);
    setSearch('');
    setFiles([]);
    setImage(null);
    setLink('');
  }, [app]);

  const audience: Audience =
    mode === 'ALL'
      ? { mode }
      : mode === 'FILTERED'
        ? // cropIds is FARMER-only: never sent for distributors / officers.
          { mode, locationIds: areas.map((a) => a.id), tierIds, ...(app === 'FARMER' ? { cropIds } : {}) }
        : { mode, profileIds: picked.map((p) => p.id) };
  const audienceKey = JSON.stringify([app, audience]);

  // Live recipient count.
  useEffect(() => {
    if (!open || (mode === 'SELECTED' && !picked.length)) return setCount(null);
    let stale = false;
    const t = setTimeout(() => {
      notificationsApi
        .preview(app, audience)
        .then((c) => !stale && setCount(c))
        .catch(() => !stale && setCount(null));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, audienceKey]);

  useEffect(() => {
    if (mode !== 'SELECTED' || !open) return;
    let stale = false;
    searchProfiles(app, search)
      .then((r) => !stale && setResults(r))
      .catch(() => !stale && setResults([]));
    return () => {
      stale = true;
    };
  }, [app, mode, search, open]);

  async function addFiles(list: FileList | null, purpose: 'NOTIFICATION_ATTACHMENT' | 'NOTIFICATION_IMAGE') {
    if (!list?.length) return;
    setBusy('upload');
    setError(null);
    try {
      for (const f of Array.from(list)) {
        if (purpose === 'NOTIFICATION_ATTACHMENT' && files.length >= MAX_ATTACHMENTS) break;
        const key = await uploadFile(purpose, f);
        if (purpose === 'NOTIFICATION_IMAGE') setImage({ name: f.name, key });
        else setFiles((v) => [...v, { name: f.name, key }]);
      }
    } catch (err) {
      setError(`Upload failed: ${err instanceof Error && !('isAxiosError' in err) ? err.message : toApiError(err).message}`);
    } finally {
      setBusy(null);
    }
  }

  const lim = LIMITS[app];
  function check(): string | null {
    if (title.trim().length < lim.title[0] || title.trim().length > lim.title[1])
      return `Title: ${lim.title[0]}–${lim.title[1]} characters`;
    if (message.trim().length < lim.message[0] || message.trim().length > lim.message[1])
      return `Message: ${lim.message[0]}–${lim.message[1]} characters`;
    if (mode === 'SELECTED' && !picked.length) return 'Choose at least one recipient';
    if (mode === 'FILTERED' && !areas.length && !tierIds.length && !(app === 'FARMER' && cropIds.length))
      return app === 'FARMER'
        ? 'Choose at least one area or crop, or send to everyone'
        : 'Choose at least one area or role, or send to everyone';
    if (later && (!when || new Date(when).getTime() <= Date.now() + 60_000)) return 'Choose a time in the future';
    if (count && !count.reachable) return 'Nobody with an app login matches this audience';
    return null;
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const problem = check();
    setError(problem);
    if (!problem) setConfirming(true);
  }

  async function send() {
    setBusy('send');
    setError(null);
    try {
      const c = await notificationsApi.send({
        app,
        audience,
        title: title.trim(),
        message: message.trim(),
        attachments: files.map((f) => f.key),
        ...(app === 'DISTRIBUTOR' ? { imageKey: image?.key ?? null, link: link ? { screen: link } : null } : {}),
        scheduleAt: later ? new Date(when).toISOString() : null,
      });
      toast.success(c.status === 'SCHEDULED' ? 'Message scheduled' : `Sent to ${c.recipientCount} recipient(s)`);
      onSent();
      onClose();
    } catch (err) {
      setConfirming(false);
      setError(toApiError(err).message);
    } finally {
      setBusy(null);
    }
  }

  const modes: { value: Mode; label: string }[] = [
    { value: 'ALL', label: `All ${APP_LABEL[app].toLowerCase()}` },
    ...(app === 'OFFICER' ? [] : [{ value: 'FILTERED' as Mode, label: 'By area' + (app === 'DISTRIBUTOR' ? ' / role' : ' / crop') }]),
    { value: 'SELECTED', label: `Selected ${APP_LABEL[app].toLowerCase()}` },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={!!busy}
      size="xl"
      title={confirming ? 'Confirm and send' : 'Send notification'}
      footer={
        confirming ? (
          <>
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={!!busy}>
              Back
            </Button>
            <Button onClick={send} loading={busy === 'send'}>
              {later ? 'Schedule' : `Send to ${count?.reachable ?? ''}`}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={!!busy}>
              Cancel
            </Button>
            <Button type="submit" form="send-notification-form" disabled={busy === 'upload'}>
              Continue
            </Button>
          </>
        )
      }
    >
      {confirming ? (
        <div className="space-y-3 text-sm">
          {error && <Alert tone="error">{error}</Alert>}
          <Alert tone="info">
            {later ? `Scheduled for ${new Date(when).toLocaleString()}. ` : ''}
            <strong>{count?.reachable ?? 0}</strong> {APP_LABEL[app].toLowerCase()} will receive this message
            {count?.withoutLogin ? `; ${count.withoutLogin} without an app login are skipped` : ''}.
          </Alert>
          <div className="rounded-xl border border-slate-200 p-4">
            <p className="font-semibold text-slate-900">{title}</p>
            <p className="mt-1 whitespace-pre-line text-slate-700">{message}</p>
            {files.length > 0 && <p className="mt-2 text-xs text-slate-500">{files.length} attachment(s)</p>}
            {image && <p className="mt-2 text-xs text-slate-500">Image: {image.name}</p>}
            {link && <p className="mt-1 text-xs text-slate-500">Opens: {LINK_SCREENS.find((l) => l.value === link)?.label}</p>}
          </div>
        </div>
      ) : (
        <form id="send-notification-form" onSubmit={onSubmit} noValidate className="space-y-4">
          {error && <Alert tone="error">{error}</Alert>}
          <div className="grid gap-4 sm:grid-cols-2">
            {/* The Admin Panel inbox (ADMIN) only receives automatic notifications: never offered here. */}
            <Select
              label="Send to"
              required
              options={CAMPAIGN_APPS.map((a) => ({ value: a, label: `${APP_LABEL[a]} app` }))}
              value={app}
              onChange={(e) => setApp(e.target.value as CampaignApp)}
            />
            <div>
              <p className={cn('mb-1.5 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Audience</p>
              <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Audience">
                {modes.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    aria-pressed={mode === m.value}
                    onClick={() => setMode(m.value)}
                    className={cn(
                      'rounded-lg px-3 py-1.5 text-sm',
                      mode === m.value ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {mode === 'FILTERED' && (
            <div className="space-y-3 rounded-xl border border-slate-200 p-3">
              <Select
                label="Area level"
                options={FILTER_LEVELS[app].map((l) => ({ value: l, label: LEVEL_NAME[l]! }))}
                value={level}
                onChange={(e) => setLevel(e.target.value as LocationLevel)}
              />
              <AreaListPicker
                label="Areas"
                level={level}
                value={areas}
                onChange={setAreas}
                hint={
                  app === 'FARMER' ? 'Farmers whose village is in any of these areas.' : 'Distributors whose areas overlap any of these.'
                }
              />
              {app === 'FARMER' && (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium text-slate-700">Crops</legend>
                  {!canListCrops ? (
                    <p className="text-xs text-slate-500">Filtering by crop needs access to the crop list.</p>
                  ) : crops.error ? (
                    <p className="text-xs text-red-600">Could not load the crops: {crops.error}</p>
                  ) : (
                    <>
                      <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-2 overflow-auto">
                        {(crops.data ?? [])
                          .filter((c) => c.isActive)
                          .map((c) => (
                            <Checkbox
                              key={c.id}
                              label={c.name}
                              checked={cropIds.includes(c.id)}
                              onChange={(e) => setCropIds((v) => (e.target.checked ? [...v, c.id] : v.filter((x) => x !== c.id)))}
                            />
                          ))}
                        {crops.loading && <span className="text-sm text-slate-500">Loading crops…</span>}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Farmers with an active plantation of any of these crops (and in the areas above, if any).
                      </p>
                    </>
                  )}
                </fieldset>
              )}
              {app === 'DISTRIBUTOR' && (
                <fieldset>
                  <legend className="mb-1.5 text-sm font-medium text-slate-700">Roles (tiers)</legend>
                  <div className="flex flex-wrap gap-4">
                    {(tiers.data ?? [])
                      .filter((t) => t.isActive)
                      .map((t) => (
                        <Checkbox
                          key={t.id}
                          label={t.name}
                          checked={tierIds.includes(t.id)}
                          onChange={(e) => setTierIds((v) => (e.target.checked ? [...v, t.id] : v.filter((x) => x !== t.id)))}
                        />
                      ))}
                  </div>
                </fieldset>
              )}
            </div>
          )}

          {mode === 'SELECTED' && (
            <div className="space-y-2 rounded-xl border border-slate-200 p-3">
              <div className="flex min-h-9 flex-wrap gap-1.5">
                {picked.length === 0 && <span className="px-1.5 py-1 text-sm text-slate-400">Nobody chosen yet</span>}
                {picked.map((p) => (
                  <span
                    key={p.id}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-0.5 pr-1 pl-2.5 text-sm text-brand-800"
                  >
                    {p.label}
                    <button
                      type="button"
                      aria-label={`Remove ${p.label}`}
                      onClick={() => setPicked((v) => v.filter((x) => x.id !== p.id))}
                      className="rounded-full p-0.5 hover:bg-brand-100"
                    >
                      <X className="size-3.5" />
                    </button>
                  </span>
                ))}
              </div>
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder={`Search ${APP_LABEL[app].toLowerCase()} by name, mobile or code`}
              />
              <ul className="max-h-40 divide-y divide-slate-100 overflow-auto rounded-lg border border-slate-100">
                {results
                  .filter((r) => !picked.some((p) => p.id === r.id))
                  .slice(0, 30)
                  .map((r) => (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => setPicked((v) => [...v, r])}
                        className="w-full px-3 py-1.5 text-left text-sm hover:bg-slate-50"
                      >
                        {r.label}
                      </button>
                    </li>
                  ))}
              </ul>
            </div>
          )}

          <p className="flex items-center gap-2 text-sm text-slate-700" aria-live="polite">
            <Users className="size-4 text-brand-600" aria-hidden />
            {count ? (
              <span>
                <strong>{count.reachable}</strong> will receive it
                {count.withoutLogin > 0 && <span className="text-slate-500"> · {count.withoutLogin} without app login (skipped)</span>}
              </span>
            ) : (
              <span className="text-slate-500">Recipient count appears here</span>
            )}
          </p>

          <TextField
            label="Title"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={lim.title[1]}
            hint={`${title.trim().length} / ${lim.title[1]} (at least ${lim.title[0]})`}
          />
          <TextArea
            label="Message"
            required
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            maxLength={lim.message[1]}
            hint={`${message.trim().length} / ${lim.message[1]} (at least ${lim.message[0]})`}
          />

          {app === 'FARMER' && (
            <div>
              <label htmlFor="notification-files" className="mb-1.5 flex items-center gap-1 text-sm font-medium text-slate-700">
                <Paperclip className="size-4" /> Attachments (optional)
              </label>
              <input
                id="notification-files"
                type="file"
                multiple
                disabled={files.length >= MAX_ATTACHMENTS || busy === 'upload'}
                accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,.xls,.xlsx"
                onChange={(e) => {
                  void addFiles(e.target.files, 'NOTIFICATION_ATTACHMENT');
                  e.target.value = '';
                }}
                className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-700"
              />
              <p className="mt-1 text-xs text-slate-500">
                Up to {MAX_ATTACHMENTS} files: PDF, JPG, PNG, DOC/DOCX, XLS/XLSX; size limit in Settings → Notifications.
                {busy === 'upload' && ' Uploading…'}
              </p>
              {files.length > 0 && (
                <ul className="mt-2 flex flex-wrap gap-1.5">
                  {files.map((f) => (
                    <li key={f.key} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pr-1 pl-2.5 text-sm">
                      {f.name}
                      <button
                        type="button"
                        aria-label={`Remove ${f.name}`}
                        onClick={() => setFiles((v) => v.filter((x) => x.key !== f.key))}
                      >
                        <X className="size-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {app === 'DISTRIBUTOR' && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="notification-image" className="mb-1.5 flex items-center gap-1 text-sm font-medium text-slate-700">
                  <ImagePlus className="size-4" /> Image (optional)
                </label>
                {image ? (
                  <p className="flex items-center gap-2 text-sm">
                    {image.name}
                    <Button variant="ghost" onClick={() => setImage(null)}>
                      Remove
                    </Button>
                  </p>
                ) : (
                  <input
                    id="notification-image"
                    type="file"
                    accept=".jpg,.jpeg,.png"
                    disabled={busy === 'upload'}
                    onChange={(e) => void addFiles(e.target.files, 'NOTIFICATION_IMAGE')}
                    className="block w-full text-sm text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-brand-700"
                  />
                )}
              </div>
              <Select
                label="Opens in the app (optional)"
                placeholder="Notification details"
                options={LINK_SCREENS}
                value={link}
                onChange={(e) => setLink(e.target.value)}
              />
            </div>
          )}

          <div className="flex flex-wrap items-end gap-4">
            <div className="flex items-center gap-2">
              <Switch checked={later} onChange={setLater} label="Send later" />
              <span className="text-sm text-slate-700">Send later</span>
            </div>
            {later && (
              <TextField label="Date and time" required type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
