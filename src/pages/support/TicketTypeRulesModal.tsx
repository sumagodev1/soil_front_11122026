import { useEffect, useMemo, useState } from 'react';
import { supportTicketsApi, type TicketRoute, type TicketTypeRule } from '@/api/support.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Checkbox } from '@/components/common/Checkbox';
import { Modal } from '@/components/common/Modal';
import { Select } from '@/components/common/Select';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { REQUEST_TYPE_LABEL, REQUEST_TYPES, ROUTE_LABEL, TICKET_ROUTES } from './ticketParts';

type Draft = { route: TicketRoute; photoRequired: boolean };

/**
 * Ticket types & routing (support_tickets:edit): every Complaint / Query Type with where a new ticket goes
 * (the farmer's Officer, a crop expert or central support) and whether the farmer must add a photo. Save
 * sends the changed types only (PUT /support-ticket-types). The types themselves are edited in Masters.
 */
export function TicketTypeRulesModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved?: () => void }) {
  const rules = useAsync(() => supportTicketsApi.typeRules(), [open], open);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Failure | null>(null);

  useEffect(() => {
    setDrafts({});
    setError(null);
  }, [open, rules.data]);

  const rows = rules.data ?? [];
  const value = (r: TicketTypeRule): Draft => drafts[r.typeId] ?? { route: r.route, photoRequired: r.photoRequired };
  const changed = useMemo(
    () =>
      (rules.data ?? [])
        .filter((r) => {
          const d = drafts[r.typeId];
          return d && (d.route !== r.route || d.photoRequired !== r.photoRequired);
        })
        .map((r) => ({ typeId: r.typeId, ...drafts[r.typeId]! })),
    [rules.data, drafts],
  );
  const set = (r: TicketTypeRule, patch: Partial<Draft>) => setDrafts((d) => ({ ...d, [r.typeId]: { ...value(r), ...patch } }));

  async function save() {
    if (!changed.length) return;
    setSaving(true);
    setError(null);
    try {
      const next = await supportTicketsApi.saveTypeRules(changed);
      rules.setData(next);
      toast.success('Ticket types saved');
      onSaved?.();
    } catch (ex) {
      setError(failure(ex));
    } finally {
      setSaving(false);
    }
  }

  /** "rules.<i>.typeId" errors name the type they belong to. */
  const fieldErrors = error
    ? Object.entries(error.fields).map(([k, msg]) => {
        const i = /^body\.rules\.(\d+)/.exec(k)?.[1];
        const typeId = i !== undefined ? changed[Number(i)]?.typeId : undefined;
        const name = rows.find((r) => r.typeId === typeId)?.name;
        return name ? `${name}: ${msg}` : msg;
      })
    : [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      busy={saving}
      size="xl"
      title="Ticket types & routing"
      description="Where a new ticket of each type goes and whether the farmer must add a photo. Add or rename types in Masters (Complaint Type, Query Type)."
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Done
          </Button>
          <Button onClick={() => void save()} loading={saving} disabled={!changed.length}>
            Save{changed.length ? ` (${changed.length})` : ''}
          </Button>
        </>
      }
    >
      {rules.error && !rules.data ? (
        <Alert tone="error">
          {rules.error}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void rules.reload()}>
            Retry
          </Button>
        </Alert>
      ) : !rules.data ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading ticket types…
        </p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-500">No Complaint or Query Types yet. Add them in Masters.</p>
      ) : (
        <div className="space-y-4">
          {REQUEST_TYPES.map((rt) => {
            const group = rows.filter((r) => r.requestType === rt);
            if (!group.length) return null;
            return (
              <table key={rt} className="w-full text-sm" aria-label={`${REQUEST_TYPE_LABEL[rt]} types`}>
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500 uppercase">
                    <th className="py-2 pr-3 font-medium">{REQUEST_TYPE_LABEL[rt]} type</th>
                    <th className="py-2 pr-3 font-medium">Route</th>
                    <th className="py-2 font-medium">Photo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {group.map((r) => {
                    const v = value(r);
                    return (
                      <tr key={r.typeId}>
                        <td className="py-2 pr-3">
                          <span className="text-slate-900">{r.name}</span> {!r.isActive && <Badge>Inactive</Badge>}
                        </td>
                        <td className="py-2 pr-3">
                          <Select
                            className="w-44"
                            aria-label={`Route for ${r.name}`}
                            options={TICKET_ROUTES.map((x) => ({ value: x, label: ROUTE_LABEL[x] }))}
                            value={v.route}
                            onChange={(e) => set(r, { route: e.target.value as TicketRoute })}
                          />
                        </td>
                        <td className="py-2">
                          <Checkbox
                            aria-label={`Photo required for ${r.name}`}
                            checked={v.photoRequired}
                            onChange={(e) => set(r, { photoRequired: e.target.checked })}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            );
          })}
          <p className="text-xs text-slate-500">
            Officer: the farmer&rsquo;s Officer (central support when the farmer has none). Changes apply to new tickets only.
          </p>
          <FailureAlert error={error} onReload={() => void rules.reload()} />
          {fieldErrors.length > 0 && (
            <ul className="list-disc pl-5 text-xs text-red-600">
              {fieldErrors.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Modal>
  );
}
