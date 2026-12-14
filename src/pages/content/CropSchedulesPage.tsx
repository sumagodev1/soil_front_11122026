import { useEffect, useState } from 'react';
import { Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { schedulesApi, type Activity, type Schedule } from '@/api/crops.api';
import { toApiError } from '@/api/errors';
import { filesApi } from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Modal } from '@/components/common/Modal';
import { PageHeader } from '@/components/common/PageHeader';
import { SearchInput } from '@/components/common/SearchInput';
import { Select } from '@/components/common/Select';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { ActivityModal } from './ActivityModal';

/**
 * Crop-wise Schedule Master (Admin Panel §7.5). One published version per crop; editing starts a new draft
 * copied from it. Everyone with crop_schedules:list may look; only Super Admin creates, edits and publishes.
 */
export function CropSchedulesPage() {
  const { isSuperAdmin } = useCan();
  const overview = useAsync(() => schedulesApi.overview(), []);
  const [search, setSearch] = useState('');
  const [cropId, setCropId] = useState('');
  const crops = (overview.data ?? []).filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase()));
  const crop = overview.data?.find((c) => c.id === cropId) ?? crops[0] ?? null;
  const versions = useAsync(() => schedulesApi.versions(crop!.id), [crop?.id], !!crop);
  const [versionId, setVersionId] = useState('');
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [activity, setActivity] = useState<Activity | 'new' | null>(null);
  const [removing, setRemoving] = useState<Activity | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [discarding, setDiscarding] = useState(false);

  // Show the draft if there is one, else the published version.
  useEffect(() => {
    const list = versions.data ?? [];
    setVersionId((list.find((v) => v.status === 'DRAFT') ?? list.find((v) => v.status === 'PUBLISHED') ?? list[0])?.id ?? '');
  }, [versions.data]);
  useEffect(() => {
    setSchedule(null);
    setError(null);
    if (versionId)
      schedulesApi
        .get(versionId)
        .then(setSchedule)
        .catch((e) => setError(toApiError(e).message));
  }, [versionId]);

  function refresh() {
    overview.reload();
    versions.reload();
  }

  async function newVersion() {
    setBusy(true);
    setError(null);
    try {
      const s = await schedulesApi.createDraft(crop!.id);
      toast.success(s.version === 1 ? 'Draft schedule created' : `Draft version ${s.version} created from the published one`);
      refresh();
      setSchedule(s);
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const draft = schedule?.status === 'DRAFT';
  const canWrite = isSuperAdmin && draft;
  const hasPublished = (versions.data ?? []).some((v) => v.status === 'PUBLISHED');

  return (
    <>
      <PageHeader
        title="Crop Schedule Master"
        description="Activities farmers get automatically after registering a plantation: due on plantation date + day offset (IST)."
      />
      {overview.error && <Alert tone="error">{overview.error}</Alert>}
      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Crops" className="space-y-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm lg:self-start">
          <SearchInput value={search} onChange={setSearch} placeholder="Search crop" />
          <ul className="space-y-0.5">
            {crops.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setCropId(c.id)}
                  aria-current={c.id === crop?.id ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm',
                    c.id === crop?.id ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-700 hover:bg-slate-50',
                  )}
                >
                  <span className={cn('truncate', !c.isActive && 'text-slate-400')}>{c.name}</span>
                  {c.published ? (
                    <Badge tone="green">v{c.published.version}</Badge>
                  ) : c.draft ? (
                    <Badge tone="amber">Draft</Badge>
                  ) : (
                    <Badge tone="gray">None</Badge>
                  )}
                </button>
              </li>
            ))}
            {overview.data && !overview.data.length && (
              <li className="px-3 py-2 text-sm text-slate-500">Add crops in Masters → Crops first.</li>
            )}
          </ul>
        </nav>

        {crop && (
          <section aria-label={`${crop.name} schedule`} className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <h2 className="text-lg font-semibold text-slate-900">{crop.name}</h2>
              {(versions.data ?? []).length > 0 && (
                <Select
                  searchable
                  className="w-56"
                  aria-label="Version"
                  options={(versions.data ?? []).map((v) => ({
                    value: v.id,
                    label: `Version ${v.version} · ${v.status === 'DRAFT' ? 'Draft' : v.status === 'PUBLISHED' ? 'Published' : 'Superseded'}`,
                  }))}
                  value={versionId}
                  onChange={(e) => setVersionId(e.target.value)}
                />
              )}
              <div className="ml-auto flex flex-wrap gap-2">
                {isSuperAdmin && !crop.draft && crop.isActive && (
                  <Button onClick={newVersion} loading={busy}>
                    <Plus className="size-4" /> {crop.published ? 'Edit as new version' : 'Create schedule'}
                  </Button>
                )}
                {canWrite && (
                  <>
                    <Button variant="secondary" onClick={() => setActivity('new')}>
                      <Plus className="size-4" /> Add activity
                    </Button>
                    <Button onClick={() => setPublishing(true)} disabled={!schedule?.activities.length}>
                      <Send className="size-4" /> Publish
                    </Button>
                    <Button variant="ghost" onClick={() => setDiscarding(true)}>
                      Discard draft
                    </Button>
                  </>
                )}
              </div>
            </div>
            {error && <Alert tone="error">{error}</Alert>}
            {!versions.loading && !(versions.data ?? []).length && (
              <Alert tone="warning">
                No schedule yet. Farmers planting {crop.name} see "Schedule for this crop will be available soon."
              </Alert>
            )}
            {schedule && (
              <>
                <p className="text-sm text-slate-600">
                  {schedule.status === 'PUBLISHED'
                    ? `Published ${formatDateTime(schedule.publishedAt)}${schedule.publishedBy ? ` by ${schedule.publishedBy}` : ''}`
                    : schedule.status === 'DRAFT'
                      ? `Draft${schedule.basedOnId ? ', copied from the published version' : ''}. Farmers do not see it until it is published.`
                      : 'Superseded by a newer version.'}
                  {' · '}
                  {schedule.activities.length} activit{schedule.activities.length === 1 ? 'y' : 'ies'} over {schedule.durationDays} days
                </p>
                <ol className="space-y-2">
                  {schedule.activities.map((a) => (
                    <li key={a.id} className="flex gap-4 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
                      <div className="w-16 shrink-0 text-center">
                        <p className="text-xs text-slate-500">Day</p>
                        <p className="text-xl font-semibold text-slate-900 tabular-nums">{a.dayOffset}</p>
                        {a.completionWindow > 0 && <p className="text-xs text-slate-500">+{a.completionWindow} d</p>}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900">{a.title.en}</p>
                        {(a.title.mr || a.title.hi) && (
                          <p className="text-xs text-slate-500">{[a.title.mr, a.title.hi].filter(Boolean).join(' · ')}</p>
                        )}
                        <p className="mt-1 text-sm whitespace-pre-line text-slate-700">{a.instructions.en}</p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          {a.photoRequired && <Badge tone="blue">Photo required</Badge>}
                          {a.formFields.map((f) => (
                            <Badge key={f.key} tone="gray">
                              {f.label.en}
                              {f.required ? ' *' : ''} ({f.type.toLowerCase()})
                            </Badge>
                          ))}
                          {a.products.map((p) => (
                            <Badge key={p.id} tone="brand">
                              {p.name}
                            </Badge>
                          ))}
                          {a.attachmentKey && (
                            <button type="button" className="text-brand-700 underline" onClick={() => filesApi.open(a.attachmentKey!)}>
                              Reference attachment
                            </button>
                          )}
                        </div>
                      </div>
                      {canWrite && (
                        <div className="flex shrink-0 flex-col gap-1">
                          <Button variant="ghost" aria-label={`Edit ${a.title.en}`} onClick={() => setActivity(a)}>
                            <Pencil className="size-4" />
                          </Button>
                          <Button variant="ghost" aria-label={`Remove ${a.title.en}`} onClick={() => setRemoving(a)}>
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
                {!schedule.activities.length && <p className="text-sm text-slate-500">No activities yet.</p>}
              </>
            )}
          </section>
        )}
      </div>

      {schedule && (
        <ActivityModal
          schedule={schedule}
          activity={activity}
          onClose={() => setActivity(null)}
          onSaved={(s) => {
            setSchedule(s);
            overview.reload();
          }}
        />
      )}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove activity"
        confirmLabel="Remove"
        message={removing && <>Remove "{removing.title.en}" from this draft?</>}
        onConfirm={async () => {
          setSchedule(await schedulesApi.removeActivity(schedule!.id, removing!.id));
          toast.success('Activity removed');
        }}
      />
      <ConfirmDialog
        open={discarding}
        onClose={() => setDiscarding(false)}
        title="Discard draft"
        confirmLabel="Discard"
        message={<>Discard draft version {schedule?.version}? The published version stays as it is.</>}
        onConfirm={async () => {
          await schedulesApi.discard(schedule!.id);
          toast.success('Draft discarded');
          refresh();
        }}
      />
      <PublishModal
        open={publishing}
        schedule={schedule}
        askApply={hasPublished}
        onClose={() => setPublishing(false)}
        onDone={(s) => {
          setSchedule(s);
          refresh();
        }}
      />
    </>
  );
}

function PublishModal({
  open,
  schedule,
  askApply,
  onClose,
  onDone,
}: {
  open: boolean;
  schedule: Schedule | null;
  askApply: boolean;
  onClose: () => void;
  onDone: (s: Schedule) => void;
}) {
  const [apply, setApply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setApply('');
    setError(null);
  }, [open]);
  async function publish() {
    if (askApply && !apply) return setError('Choose what happens to existing plantations');
    setBusy(true);
    setError(null);
    try {
      const s = await schedulesApi.publish(schedule!.id, askApply ? apply === 'yes' : undefined);
      toast.success(`Version ${s.version} published`);
      onDone(s);
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={busy}
      size="md"
      title={`Publish version ${schedule?.version ?? ''}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={publish} loading={busy}>
            Publish
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <p className="text-sm text-slate-600">
          New plantations of {schedule?.crop.name} get these {schedule?.activities.length} activities.
          {askApply && ' The current published version will be superseded.'}
        </p>
        {askApply && (
          <Select
            label="Existing plantations on the current version"
            required
            placeholder="Choose"
            options={[
              { value: 'no', label: 'Keep their current schedule' },
              { value: 'yes', label: 'Move them to this version' },
            ]}
            value={apply}
            onChange={(e) => setApply(e.target.value)}
          />
        )}
      </div>
    </Modal>
  );
}
