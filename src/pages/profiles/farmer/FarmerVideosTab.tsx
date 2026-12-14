import { useState, type FormEvent } from 'react';
import { ExternalLink, Pencil, Plus, Trash2 } from 'lucide-react';
import { farmerManagementApi, type FarmerVideo, type VideoPreview } from '@/api/farmerManagement.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { Spinner } from '@/components/common/Spinner';
import { TextField } from '@/components/common/TextField';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { failure } from './farmerParts';

const TITLE_MAX = 200;

/** My videos tab: YouTube links added for this farmer only (shown in their app under Profile → My Videos). */
export function FarmerVideosTab({ farmerId, canManage }: { farmerId: string; canManage: boolean }) {
  const videos = useAsync(() => farmerManagementApi.videos(farmerId), [farmerId]);
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<FarmerVideo | null>(null);
  const replace = (v: FarmerVideo) => videos.setData((list) => (list ?? []).map((x) => (x.id === v.id ? v : x)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-slate-600">YouTube links only this farmer sees in the Farmer App.</p>
        {canManage && !adding && (
          <Button variant="secondary" className="ml-auto" onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add video
          </Button>
        )}
      </div>
      {adding && (
        <AddVideo
          farmerId={farmerId}
          onCancel={() => setAdding(false)}
          onAdded={(v) => {
            videos.setData((list) => [v, ...(list ?? [])]);
            setAdding(false);
          }}
        />
      )}
      {videos.error ? (
        <Alert tone="error">{videos.error}</Alert>
      ) : videos.loading && !videos.data ? (
        <Spinner />
      ) : !videos.data?.length ? (
        <p className="text-sm text-slate-500">No videos added for this farmer.</p>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {videos.data.map((v) => (
            <VideoCard key={v.id} farmerId={farmerId} video={v} canManage={canManage} onSaved={replace} onRemove={setRemoving} />
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={!!removing}
        onClose={() => setRemoving(null)}
        title="Remove video"
        confirmLabel="Remove"
        message={
          <>
            Remove <strong>{removing?.title}</strong>? The farmer will no longer see it in the app.
          </>
        }
        onConfirm={async () => {
          if (!removing) return;
          await farmerManagementApi.removeVideo(farmerId, removing.id);
          videos.setData((list) => (list ?? []).filter((x) => x.id !== removing.id));
          toast.success('Video removed');
        }}
      />
    </div>
  );
}

function AddVideo({ farmerId, onCancel, onAdded }: { farmerId: string; onCancel: () => void; onAdded: (v: FarmerVideo) => void }) {
  const [url, setUrl] = useState('');
  const [preview, setPreview] = useState<VideoPreview | null>(null);
  const [title, setTitle] = useState('');
  const [errors, setErrors] = useState<{ url?: string; title?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'preview' | 'add' | null>(null);

  const showFailure = (err: unknown) => {
    const f = failure(err);
    const fe = { url: f.fields['body.url'], title: f.fields['body.title'] };
    // A duplicate link (409) belongs to the URL field too.
    if (!fe.url && f.conflict) fe.url = f.message;
    setErrors(fe);
    setError(fe.url || fe.title ? null : f.message);
  };

  async function onPreview(e: FormEvent) {
    e.preventDefault();
    if (!url.trim()) return setErrors({ url: 'Paste a YouTube link' });
    setBusy('preview');
    setErrors({});
    setError(null);
    try {
      const p = await farmerManagementApi.previewVideo(url.trim());
      setPreview(p);
      setTitle(p.title ?? '');
    } catch (err) {
      setPreview(null);
      showFailure(err);
    } finally {
      setBusy(null);
    }
  }

  async function onAdd() {
    if (!preview) return;
    setBusy('add');
    setErrors({});
    setError(null);
    try {
      const t = title.trim();
      const v = await farmerManagementApi.addVideo(farmerId, { url: preview.url, ...(t ? { title: t } : {}) });
      toast.success('Video added');
      onAdded(v);
    } catch (err) {
      showFailure(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3 rounded-lg border border-slate-200 p-4">
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={onPreview} noValidate className="flex flex-wrap items-end gap-2">
        <TextField
          label="YouTube link"
          required
          className="min-w-64 flex-1"
          placeholder="https://www.youtube.com/watch?v=…"
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            setPreview(null);
          }}
          error={errors.url}
          data-autofocus
        />
        <Button type="submit" variant="secondary" loading={busy === 'preview'} disabled={busy === 'add'}>
          Preview
        </Button>
      </form>
      {preview && (
        <div className="flex flex-wrap gap-3">
          <img src={preview.thumbnailUrl} alt="Video thumbnail" className="h-24 w-40 rounded-md object-cover" />
          <div className="min-w-64 flex-1 space-y-2">
            <TextField
              label="Title"
              maxLength={TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={errors.title}
              hint={
                preview.title ? 'Fetched from YouTube; you can change it.' : 'The title could not be fetched. Type one, or leave it empty.'
              }
            />
            <p className="truncate text-xs text-slate-500">{preview.url}</p>
          </div>
        </div>
      )}
      <div className="flex gap-2">
        <Button onClick={() => void onAdd()} disabled={!preview || busy === 'preview'} loading={busy === 'add'}>
          Add video
        </Button>
        <Button variant="secondary" onClick={onCancel} disabled={!!busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
}

function VideoCard({
  farmerId,
  video: v,
  canManage,
  onSaved,
  onRemove,
}: {
  farmerId: string;
  video: FarmerVideo;
  canManage: boolean;
  onSaved: (v: FarmerVideo) => void;
  onRemove: (v: FarmerVideo) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(v.title);
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const t = title.trim();
    if (!t) return setError('Enter a title');
    setSaving(true);
    setError(undefined);
    try {
      onSaved(await farmerManagementApi.editVideo(farmerId, v.id, { title: t }));
      setEditing(false);
      toast.success('Video updated');
    } catch (err) {
      const f = failure(err);
      setError(f.fields['body.title'] ?? f.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="overflow-hidden rounded-lg border border-slate-200 text-sm">
      <a href={v.url} target="_blank" rel="noopener noreferrer" className="block">
        <img src={v.thumbnailUrl} alt={v.title} className="aspect-video w-full object-cover" />
      </a>
      <div className="space-y-1 p-3">
        {editing ? (
          <form onSubmit={onSubmit} noValidate className="space-y-2">
            <TextField
              label="Video title"
              required
              maxLength={TITLE_MAX}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              error={error}
            />
            <div className="flex gap-2">
              <Button type="submit" loading={saving}>
                Save
              </Button>
              <Button type="button" variant="secondary" disabled={saving} onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <a
            href={v.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-start gap-1 font-medium text-slate-800 hover:text-brand-700"
          >
            {v.title} <ExternalLink className="mt-0.5 size-3 shrink-0" aria-hidden />
          </a>
        )}
        <p className="text-xs text-slate-500">
          Added {formatDateTime(v.createdAt)}
          {v.addedBy ? ` by ${v.addedBy.name}` : ''}
        </p>
        {canManage && !editing && (
          <div className="flex gap-1 pt-1">
            <Button
              variant="ghost"
              className="px-2 py-0.5 text-xs"
              aria-label={`Edit title of ${v.title}`}
              onClick={() => {
                setTitle(v.title);
                setError(undefined);
                setEditing(true);
              }}
            >
              <Pencil className="size-3.5" /> Edit title
            </Button>
            <Button
              variant="ghost"
              className="px-2 py-0.5 text-xs text-red-600"
              aria-label={`Remove ${v.title}`}
              onClick={() => onRemove(v)}
            >
              <Trash2 className="size-3.5" /> Remove
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
