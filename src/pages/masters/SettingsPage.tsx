import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { RotateCcw } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { settingsApi, type Setting, type SettingValue } from '@/api/masters.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { Switch } from '@/components/common/Switch';
import { Tabs } from '@/components/common/Tabs';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { LegalPagesPanel } from './LegalPagesPanel';

const show = (s: Setting, v: SettingValue) =>
  s.type === 'bool'
    ? v
      ? 'On'
      : 'Off'
    : s.type === 'enum'
      ? (s.options?.find((o) => o.value === v)?.label ?? String(v))
      : v === ''
        ? '(empty)'
        : `${v}${s.unit ? ` ${s.unit}` : ''}`;

type Tab = 'settings' | 'legal';

/**
 * SCT configurable settings, grouped as in the Admin Panel document, and (tab "Legal pages", ?tab=legal) the
 * Terms / Privacy / About text of the apps. Both use settings:view / settings:edit.
 */
export function SettingsPage() {
  const { can } = useCan();
  const editable = can('settings:edit');
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'legal' ? 'legal' : 'settings';

  return (
    <>
      <PageHeader
        title="Settings"
        description={
          tab === 'legal'
            ? 'Terms & Conditions, Privacy Policy and About pages of the three apps. Every change is recorded in the audit log.'
            : 'Limits and defaults used by the three apps. A change applies to new records and is recorded in the audit log.'
        }
      />
      <Tabs<Tab>
        value={tab}
        onChange={(t) => setSearchParams(t === 'legal' ? { tab: 'legal' } : {})}
        items={[
          { value: 'settings', label: 'App settings' },
          { value: 'legal', label: 'Legal pages' },
        ]}
      />
      {tab === 'legal' ? <LegalPagesPanel editable={editable} /> : <AppSettings editable={editable} />}
    </>
  );
}

function AppSettings({ editable }: { editable: boolean }) {
  const settings = useAsync(() => settingsApi.list(), []);
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('');
  const [saving, setSaving] = useState<{ setting: Setting; value: SettingValue } | null>(null);

  const all = settings.data ?? [];
  const groups = [...new Set(all.map((s) => s.group))];
  const visible = all.filter(
    (s) => (!group || s.group === group) && (!search || `${s.label} ${s.group} ${s.key}`.toLowerCase().includes(search.toLowerCase())),
  );
  const byGroup = groups.map((g) => ({ g, items: visible.filter((s) => s.group === g) })).filter((x) => x.items.length);
  const changedCount = all.filter((s) => s.changed).length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SearchInput className="w-full sm:w-72" value={search} onChange={setSearch} placeholder="Search settings" />
        <Select
          className="w-52"
          placeholder="All groups"
          options={groups.map((g) => ({ value: g, label: g }))}
          value={group}
          onChange={(e) => setGroup(e.target.value)}
        />
        {changedCount > 0 && <span className="text-sm text-slate-500">{changedCount} changed from the default</span>}
      </div>
      {settings.error && <Alert tone="error">{settings.error}</Alert>}
      {settings.loading && !settings.data && <p className="text-sm text-slate-500">Loading…</p>}
      <div className="space-y-5">
        {byGroup.map(({ g, items }) => (
          <section key={g} aria-label={g} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">{g}</h2>
            <ul className="divide-y divide-slate-100">
              {items.map((s) => (
                <SettingRow key={s.key} setting={s} editable={editable} onSave={(value) => setSaving({ setting: s, value })} />
              ))}
            </ul>
          </section>
        ))}
        {settings.data && byGroup.length === 0 && <p className="text-sm text-slate-500">No setting matches the search.</p>}
      </div>
      <SaveSettingModal
        target={saving}
        onClose={() => setSaving(null)}
        onSaved={(s) => settings.setData((rs) => rs?.map((r) => (r.key === s.key ? s : r)) ?? null)}
      />
    </>
  );
}

function SettingRow({ setting: s, editable, onSave }: { setting: Setting; editable: boolean; onSave: (v: SettingValue) => void }) {
  const [draft, setDraft] = useState<string>(String(s.value));
  useEffect(() => setDraft(String(s.value)), [s.value]);
  const parsed: SettingValue = s.type === 'int' ? Number(draft) : s.type === 'bool' ? draft === 'true' : draft;
  const dirty = String(parsed) !== String(s.value);
  const invalid =
    s.type === 'int'
      ? draft.trim() === '' || !Number.isInteger(parsed) || (parsed as number) < s.min! || (parsed as number) > s.max!
      : s.type === 'time'
        ? !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft)
        : false;
  const id = `setting-${s.key}`;

  return (
    <li className="grid gap-3 px-5 py-3.5 md:grid-cols-[1fr_18rem] md:items-center">
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-slate-800">
          {s.label}
          {s.changed && <Badge tone="brand">Changed</Badge>}
          {s.assumed && (
            <Badge tone="amber" title="The PRDs give no default for this setting: SCT should confirm it.">
              Default to confirm
            </Badge>
          )}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          Default {show(s, s.default)}
          {s.type === 'int' && ` · allowed ${s.min}–${s.max}`}
          {s.hint && ` · ${s.hint}`}
          {s.changed && s.updatedAt && ` · changed ${formatDateTime(s.updatedAt)}`}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          {s.type === 'bool' ? (
            <Switch
              checked={draft === 'true'}
              disabled={!editable}
              label={`${s.label}: ${draft === 'true' ? 'on' : 'off'}`}
              onChange={(v) => onSave(v)}
            />
          ) : s.type === 'enum' ? (
            <Select
              id={id}
              aria-label={s.label}
              disabled={!editable}
              options={s.options ?? []}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
          ) : (
            <TextField
              id={id}
              label={s.label}
              hideLabel
              type={s.type === 'int' ? 'number' : s.type === 'time' ? 'time' : 'text'}
              min={s.min}
              max={s.max}
              maxLength={s.maxLength}
              disabled={!editable}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              error={dirty && invalid ? (s.type === 'int' ? `${s.min}–${s.max}` : 'HH:MM') : undefined}
            />
          )}
        </div>
        {editable && s.type !== 'bool' && (
          <Button variant={dirty ? 'primary' : 'secondary'} disabled={!dirty || invalid} onClick={() => onSave(parsed)}>
            Save
          </Button>
        )}
        {editable && s.changed && (
          <button
            type="button"
            title={`Back to default (${show(s, s.default)})`}
            aria-label={`Reset ${s.label} to default`}
            onClick={() => onSave(s.default)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            <RotateCcw className="size-4" />
          </button>
        )}
      </div>
    </li>
  );
}

function SaveSettingModal({
  target,
  onClose,
  onSaved,
}: {
  target: { setting: Setting; value: SettingValue } | null;
  onClose: () => void;
  onSaved: (s: Setting) => void;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setReason('');
    setError(null);
  }, [target]);
  const s = target?.setting;
  const summary = useMemo(() => (s && target ? `${show(s, s.value)} → ${show(s, target.value)}` : ''), [s, target]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = await settingsApi.update(s!.key, target!.value, reason.trim() || undefined);
      onSaved(saved);
      toast.success(`${s!.label} saved`);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={busy}
      size="sm"
      title={s ? `Change ${s.label}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="setting-form" loading={busy}>
            Save
          </Button>
        </>
      }
    >
      <form id="setting-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-slate-700">
          <span className="font-medium">{summary}</span>. Applies to new records from now on.
        </p>
        <TextField
          label="Reason (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={250}
          hint="Kept in the audit log."
        />
      </form>
    </Modal>
  );
}
