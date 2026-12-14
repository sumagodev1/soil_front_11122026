import { useState, type FormEvent } from 'react';
import { History, Lock, Pencil } from 'lucide-react';
import { farmerManagementApi, type PrivateNote } from '@/api/farmerManagement.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { failure, FailureAlert, type Failure } from './farmerParts';

const NOTE_MAX = 2000;

/**
 * Private notes tab (permission farmer_notes:view). Admin-only: never returned by any app API.
 * Notes cannot be deleted; each edit keeps the previous text as a version.
 */
export function FarmerNotesTab({ farmerId, canAdd }: { farmerId: string; canAdd: boolean }) {
  const notes = useAsync(() => farmerManagementApi.notes(farmerId), [farmerId]);
  const [versionsOf, setVersionsOf] = useState<PrivateNote | null>(null);
  const replace = (n: PrivateNote) => notes.setData((list) => (list ?? []).map((x) => (x.id === n.id ? n : x)));

  return (
    <div className="space-y-4">
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        <Lock className="size-3.5" aria-hidden /> Visible only in the admin panel. Officers, distributors and the farmer never see these.
      </p>
      {canAdd && <AddNote farmerId={farmerId} onAdded={(n) => notes.setData((list) => [n, ...(list ?? [])])} />}
      {notes.error ? (
        <Alert tone="error">{notes.error}</Alert>
      ) : notes.loading && !notes.data ? (
        <Spinner />
      ) : !notes.data?.length ? (
        <p className="text-sm text-slate-500">No private notes yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.data.map((n) => (
            <NoteItem key={n.id} farmerId={farmerId} note={n} onSaved={replace} onReload={notes.reload} onVersions={setVersionsOf} />
          ))}
        </ul>
      )}
      <VersionsModal farmerId={farmerId} note={versionsOf} onClose={() => setVersionsOf(null)} />
    </div>
  );
}

function AddNote({ farmerId, onAdded }: { farmerId: string; onAdded: (n: PrivateNote) => void }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return setError('Write the note first');
    setSaving(true);
    setError(undefined);
    try {
      onAdded(await farmerManagementApi.addNote(farmerId, text));
      setBody('');
      toast.success('Note added');
    } catch (err) {
      const f = failure(err);
      setError(f.fields['body.body'] ?? f.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-2">
      <TextArea
        label="New note"
        required
        rows={3}
        maxLength={NOTE_MAX}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        error={error}
        hint={`Up to ${NOTE_MAX} characters.`}
      />
      <Button type="submit" loading={saving}>
        Add note
      </Button>
    </form>
  );
}

function NoteItem({
  farmerId,
  note: n,
  onSaved,
  onReload,
  onVersions,
}: {
  farmerId: string;
  note: PrivateNote;
  onSaved: (n: PrivateNote) => void;
  onReload: () => Promise<void>;
  onVersions: (n: PrivateNote) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(n.body);
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const text = body.trim();
    if (!text) return setFieldError('The note cannot be empty');
    setSaving(true);
    setFieldError(undefined);
    setError(null);
    try {
      onSaved(await farmerManagementApi.editNote(farmerId, n.id, { body: text, expectedUpdatedAt: n.updatedAt }));
      setEditing(false);
      toast.success('Note saved');
    } catch (err) {
      const f = failure(err);
      if (f.fields['body.body']) setFieldError(f.fields['body.body']);
      else setError(f);
    } finally {
      setSaving(false);
    }
  }

  return (
    <li className="rounded-lg border border-slate-200 p-3 text-sm">
      {editing ? (
        <form onSubmit={onSubmit} noValidate className="space-y-2">
          <FailureAlert
            error={error}
            onReload={async () => {
              setError(null);
              setEditing(false);
              await onReload();
            }}
          />
          <TextArea
            label="Edit note"
            required
            rows={4}
            maxLength={NOTE_MAX}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            error={fieldError}
            data-autofocus
          />
          <div className="flex gap-2">
            <Button type="submit" loading={saving}>
              Save note
            </Button>
            <Button type="button" variant="secondary" disabled={saving} onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <p className="whitespace-pre-wrap text-slate-800">{n.body}</p>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>
          {n.createdBy?.name ?? 'Unknown'} · {formatDateTime(n.createdAt)}
        </span>
        {n.edited && (
          <span>
            Edited{n.updatedBy ? ` by ${n.updatedBy.name}` : ''} · {formatDateTime(n.updatedAt)}
          </span>
        )}
        <span className="ml-auto flex gap-1">
          {n.edited && (
            <Button variant="ghost" className="px-2 py-0.5 text-xs" onClick={() => onVersions(n)} aria-label="Earlier versions">
              <History className="size-3.5" /> Versions
            </Button>
          )}
          {n.canEdit && !editing && (
            <Button
              variant="ghost"
              className="px-2 py-0.5 text-xs"
              aria-label="Edit note"
              onClick={() => {
                setBody(n.body);
                setFieldError(undefined);
                setError(null);
                setEditing(true);
              }}
            >
              <Pencil className="size-3.5" /> Edit
            </Button>
          )}
        </span>
      </div>
    </li>
  );
}

function VersionsModal({ farmerId, note, onClose }: { farmerId: string; note: PrivateNote | null; onClose: () => void }) {
  const versions = useAsync(() => farmerManagementApi.noteVersions(farmerId, note!.id), [farmerId, note?.id], !!note);
  return (
    <Modal open={!!note} onClose={onClose} size="lg" title="Earlier versions" description="The text before each edit, newest first.">
      {versions.error ? (
        <Alert tone="error">{versions.error}</Alert>
      ) : versions.loading || !versions.data ? (
        <Spinner />
      ) : versions.data.length === 0 ? (
        <p className="text-sm text-slate-500">No earlier versions.</p>
      ) : (
        <ol className="space-y-3 text-sm">
          {versions.data.map((v) => (
            <li key={v.id} className="rounded-lg border border-slate-200 p-3">
              <p className="whitespace-pre-wrap text-slate-800">{v.body}</p>
              <p className="mt-1 text-xs text-slate-500">
                Replaced{v.editedBy ? ` by ${v.editedBy.name}` : ''} · {formatDateTime(v.editedAt)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  );
}
