import { useEffect, useRef } from 'react';
import { recognitionsApi, type RecognitionDetail } from '@/api/officerOps.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { useDetail } from '@/pages/support/ticketParts';
import { AnnouncementCard } from './recognitionParts';
import { NO_RECOGNITION_ACCESS } from './visitParts';

/**
 * Sent recognition (GET /recognitions/:id, recognitions:view): the announcement as Officers see it, recipients and read status. A 403 closes with NO_RECOGNITION_ACCESS.
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface RecognitionDetailModalProps {
  recognitionId: string | null;
  onClose(): void;
}

/** One sent recognition (read-only: never edited or deleted). Resets whenever `recognitionId` changes. */
export function RecognitionDetailModal({ recognitionId, onClose }: RecognitionDetailModalProps) {
  const detail = useDetail<RecognitionDetail>(recognitionId, recognitionsApi.get);
  const r = detail.data && detail.data.id === recognitionId ? detail.data : null;
  const loadError = detail.error;

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_RECOGNITION_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  const reload = () => void detail.reload();

  return (
    <Modal
      open={!!recognitionId}
      onClose={onClose}
      size="lg"
      title={r ? r.title : 'Recognition'}
      description={r ? `Sent ${formatDateTime(r.sentAt)}${r.sentBy ? ` by ${r.sentBy.name}` : ''}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !r ? (
        <Alert tone="error">
          {loadError.message}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !r ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading recognition…
        </p>
      ) : (
        <div className="space-y-4">
          <AnnouncementCard announcement={r.announcement} />
          <Section title="Delivery">
            <Fields>
              <Field label="Recognised officer">
                {r.officer.name} <span className="font-mono text-xs text-slate-500">{r.officer.code}</span>
              </Field>
              <Field label="Recipients">{r.recipientsMode === 'ALL' ? 'All active officers' : 'Selected officers'}</Field>
              <Field label="Read">
                <span className="tabular-nums">
                  {r.readCount} of {r.recipientCount}
                </span>
              </Field>
            </Fields>
          </Section>
          <Section title={`Recipients (${r.recipients.length})`}>
            {r.recipients.length === 0 ? (
              <p className="text-sm text-slate-500">No recipients.</p>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto" aria-label="Recipients">
                {r.recipients.map((x) => (
                  <li key={x.officer.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                    <span>
                      <span className="text-slate-900">{x.officer.name}</span>{' '}
                      <span className="font-mono text-xs text-slate-500">{x.officer.code}</span>
                      {!x.hasLogin && (
                        <span className="ml-1 align-middle">
                          <Badge tone="gray">No app login</Badge>
                        </span>
                      )}
                    </span>
                    {x.readAt ? (
                      <span className="text-xs text-emerald-700">Read {formatDateTime(x.readAt)}</span>
                    ) : (
                      <span className="text-xs text-slate-500">Not read</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}
    </Modal>
  );
}
