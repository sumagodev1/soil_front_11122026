import { useEffect, useState } from 'react';
import { FileText } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { APP_LABEL, filesApi, notificationsApi } from '@/api/notifications.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { audienceText, STATUS_BADGE } from './NotificationsPage';

/** One message: text, attachments, recipients with read status; cancel when still scheduled. */
export function CampaignDetailModal({
  target,
  onClose,
  onChanged,
}: {
  target: { id: string; cancel?: boolean } | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const detail = useAsync(() => notificationsApi.get(target!.id), [target?.id], !!target);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setCancelling(!!target?.cancel);
    setReason('');
    setError(null);
  }, [target]);

  async function cancel() {
    if (reason.trim().length < 3) return setError('Give a reason');
    setBusy(true);
    try {
      await notificationsApi.cancel(target!.id, reason.trim());
      toast.success('Scheduled message cancelled');
      onChanged();
      onClose();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setBusy(false);
    }
  }

  const c = detail.data;
  const unread = c ? c.recipients.filter((r) => !r.readAt).length : 0;
  return (
    <Modal
      open={!!target}
      onClose={onClose}
      busy={busy}
      size="lg"
      title={c?.title ?? 'Message'}
      footer={
        cancelling ? (
          <>
            <Button variant="secondary" onClick={() => setCancelling(false)} disabled={busy}>
              Back
            </Button>
            <Button variant="danger" onClick={cancel} loading={busy}>
              Cancel message
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        )
      }
    >
      {detail.error && <Alert tone="error">{detail.error}</Alert>}
      {c && (
        <div className="space-y-4 text-sm">
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex flex-wrap gap-2">
            <Badge tone="brand">{APP_LABEL[c.app]}</Badge>
            <Badge tone={STATUS_BADGE[c.status].tone}>{STATUS_BADGE[c.status].label}</Badge>
            <span className="text-slate-600">{audienceText(c)}</span>
          </div>
          <p className="whitespace-pre-line text-slate-800">{c.message}</p>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Recipients', c.recipientCount],
              ['Read', c.readCount],
              [c.status === 'SCHEDULED' ? 'Scheduled for' : 'Sent', formatDateTime(c.sentAt ?? c.scheduleAt)],
              ['Created', formatDateTime(c.createdAt)],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-lg bg-slate-50 px-3 py-2">
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="font-medium text-slate-900 tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {c.cancelReason && <Alert tone="warning">Cancelled: {c.cancelReason}</Alert>}
          {c.attachments.length > 0 && (
            <div>
              <p className="mb-1 font-medium text-slate-700">Attachments</p>
              <ul className="flex flex-wrap gap-2">
                {c.attachments.map((a) => (
                  <li key={a.fileKey}>
                    <Button variant="ghost" onClick={() => filesApi.open(a.fileKey).catch((err) => setError(toApiError(err).message))}>
                      <FileText className="size-4" /> {a.name}
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {cancelling ? (
            <TextArea
              label="Reason for cancelling"
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
            />
          ) : (
            c.recipients.length > 0 && (
              <div>
                <p className="mb-1 font-medium text-slate-700">
                  Recipients <span className="font-normal text-slate-500">({unread} not read yet)</span>
                </p>
                <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-left">
                    <thead className="sticky top-0 bg-slate-50 text-xs text-slate-500 uppercase">
                      <tr>
                        <th className="px-3 py-2">Name</th>
                        <th className="px-3 py-2">Mobile</th>
                        <th className="px-3 py-2">Read</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {c.recipients.map((r) => (
                        <tr key={r.userId}>
                          <td className="px-3 py-1.5">{r.name}</td>
                          <td className="px-3 py-1.5 text-slate-600">{r.phone ?? '—'}</td>
                          <td className="px-3 py-1.5">
                            {r.readAt ? (
                              <span className="text-emerald-700">{formatDateTime(r.readAt)}</span>
                            ) : (
                              <span className="text-slate-400">Not read</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </Modal>
  );
}
