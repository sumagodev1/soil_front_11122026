import { useMemo, useState } from 'react';
import { officerFieldPermissionsApi, type OfficerField, type OfficerFieldPermissions } from '@/api/officerFieldPermissions.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { ConfirmDialog } from '@/components/common/ConfirmDialog';
import { PageHeader } from '@/components/common/PageHeader';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';

const REASON_MAX = 500;

interface FieldGroup {
  group: OfficerField['group'];
  label: string;
  fields: OfficerField[];
}

/** Groups in the order they first appear in the (catalog-ordered) field list. */
function groupFields(fields: OfficerField[]): FieldGroup[] {
  const groups: FieldGroup[] = [];
  for (const f of fields) {
    let g = groups.find((x) => x.group === f.group);
    if (!g) groups.push((g = { group: f.group, label: f.groupLabel, fields: [] }));
    g.fields.push(f);
  }
  return groups;
}

const sameSet = (a: Set<string>, b: string[]) => a.size === b.length && b.every((k) => a.has(k));

/**
 * Admin Panel A19 "Farmer Field-level Permissions": which farmer fields officers may edit in the Officer App
 * (O4.5 / O4.6). Every other field stays read-only. View with masters:list, change with masters:edit.
 */
export function OfficerFieldPermissionsPage() {
  const { can } = useCan();
  const editable = can('masters:edit');
  const perms = useAsync(() => officerFieldPermissionsApi.get(), []);
  /** The unsaved selection; null = the loaded one. */
  const [draft, setDraft] = useState<Set<string> | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');

  const data = perms.data;
  const loadedKeys = useMemo(() => new Set(data?.enabledKeys ?? []), [data]);
  const selected = draft ?? loadedKeys;
  const fields = useMemo(() => data?.fields ?? [], [data]);
  const groups = useMemo(() => groupFields(fields), [fields]);
  /** The selection in catalog order: what is sent to the server. */
  const enabledKeys = fields.filter((f) => selected.has(f.key)).map((f) => f.key);
  const dirty = !!data && !sameSet(selected, data.enabledKeys);
  const added = fields.filter((f) => selected.has(f.key) && !loadedKeys.has(f.key));
  const removed = fields.filter((f) => !selected.has(f.key) && loadedKeys.has(f.key));

  const change = (keys: string[], on: boolean) =>
    setDraft((d) => {
      const next = new Set(d ?? loadedKeys);
      for (const k of keys) {
        if (on) next.add(k);
        else next.delete(k);
      }
      return next;
    });

  async function save() {
    const saved: OfficerFieldPermissions = await officerFieldPermissionsApi.update({
      enabledKeys,
      ...(reason.trim() ? { reason: reason.trim() } : {}),
    });
    perms.setData(saved);
    setDraft(null);
    toast.success('Field permissions saved');
  }

  return (
    <>
      <PageHeader
        title="Officer Field Permissions"
        description="Choose which farmer fields officers may edit in the Officer App. All other fields stay read-only. Admin private notes are never shown to officers."
        actions={
          editable && data ? (
            <>
              <Button variant="secondary" disabled={!dirty} onClick={() => setDraft(null)}>
                Reset
              </Button>
              <Button
                disabled={!dirty}
                onClick={() => {
                  setReason('');
                  setConfirming(true);
                }}
              >
                Save
              </Button>
            </>
          ) : undefined
        }
      />
      {perms.error && <Alert tone="error">{perms.error}</Alert>}
      {perms.loading && !data && <p className="text-sm text-slate-500">Loading…</p>}
      {data && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span className="font-medium text-slate-800">
              {selected.size} of {fields.length} fields editable
            </span>
            {data.updatedAt && (
              <span>
                Last changed {formatDateTime(data.updatedAt)}
                {data.updatedBy && ` by ${data.updatedBy.name}`}
              </span>
            )}
            {!editable && <span className="text-slate-500">Read only: you cannot change these permissions.</span>}
          </div>
          {selected.size === 0 && <Alert tone="warning">Officers cannot edit any farmer field.</Alert>}
          <div className="grid gap-5 lg:grid-cols-3">
            {groups.map((g) => {
              const on = g.fields.filter((f) => selected.has(f.key)).length;
              return (
                <section key={g.group} aria-label={g.label} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3">
                    <h2 className="text-sm font-semibold text-slate-900">
                      {g.label}{' '}
                      <span className="font-normal text-slate-500">
                        ({on}/{g.fields.length})
                      </span>
                    </h2>
                    {editable && (
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          disabled={on === g.fields.length}
                          onClick={() =>
                            change(
                              g.fields.map((f) => f.key),
                              true,
                            )
                          }
                        >
                          Select all
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={on === 0}
                          onClick={() =>
                            change(
                              g.fields.map((f) => f.key),
                              false,
                            )
                          }
                        >
                          Clear
                        </Button>
                      </div>
                    )}
                  </div>
                  <ul className="space-y-3 px-5 py-4">
                    {g.fields.map((f) => (
                      <li key={f.key}>
                        <Checkbox
                          label={f.label}
                          checked={selected.has(f.key)}
                          disabled={!editable}
                          onChange={(e) => change([f.key], e.target.checked)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Save field permissions"
        tone="primary"
        confirmLabel="Save"
        onConfirm={save}
        message={
          <div className="space-y-3">
            <p>
              Officers will be able to edit {enabledKeys.length} of {fields.length} farmer fields. The change applies immediately in the
              Officer App and is recorded in the audit log.
            </p>
            {added.length > 0 && (
              <p>
                <span className="font-medium text-slate-800">Now editable:</span> {added.map((f) => f.label).join(', ')}
              </p>
            )}
            {removed.length > 0 && (
              <p>
                <span className="font-medium text-slate-800">Now read-only:</span> {removed.map((f) => f.label).join(', ')}
              </p>
            )}
            <TextArea
              label="Reason (optional)"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={REASON_MAX}
              hint="Kept in the audit log."
            />
          </div>
        }
      />
    </>
  );
}
