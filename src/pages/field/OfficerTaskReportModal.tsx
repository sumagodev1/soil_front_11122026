import { useEffect, useRef, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { officerTaskReportsApi, type AdminOfficerTaskDetail, type TaskEvidenceFile } from '@/api/tasks.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, MapLink, Section } from '@/pages/profiles/BusinessProfileParts';
import { useDetail } from '@/pages/support/ticketParts';
import { fileSize, LivePhotoList, OfficerStatusBadges, ReviewForm, TaskFileList } from './officerTaskParts';
import { NO_TASK_REPORT_ACCESS, ReviewStatusBadge, TaskSourceBadge } from './taskParts';

/**
 * Officer task report review (A09 details): remarks, photos with location and time, documents, location, Download
 * Evidence, Review Remarks + Mark Reviewed. STUB with FIXED props (step 18a contract); owner FE-2. Used by the Task
 * Reports and Daily Work Reports pages ("Open Task"). Resets and reloads whenever `taskId` changes.
 */
export interface OfficerTaskReportModalProps {
  taskId: string | null;
  onClose(): void;
  onChanged?(): void;
}

const REVIEW_NOTE = "Review never changes the officer's report or the task status.";

/**
 * One officer's completion report (GET /officer-task-reports/:taskId, officer_task_reports:view): task summary,
 * remarks, live photos (location, accuracy, time, map link), documents, location, Completed Late note, Download
 * Evidence (short-lived links) and the review (Mark Reviewed with officer_task_reports:approve). A 403 closes the
 * dialog with a "no access" toast.
 */
export function OfficerTaskReportModal({ taskId, onClose, onChanged }: OfficerTaskReportModalProps) {
  const { can } = useCan();
  const detail = useDetail<AdminOfficerTaskDetail>(taskId, officerTaskReportsApi.get);
  const t = detail.data && detail.data.id === taskId ? detail.data : null;
  const loadError = detail.error;
  const [evidence, setEvidence] = useState<TaskEvidenceFile[] | null>(null);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [loadingEvidence, setLoadingEvidence] = useState(false);
  const evidenceFor = useRef<string | null>(null);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_TASK_REPORT_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setEvidence(null);
    setEvidenceError(null);
    setLoadingEvidence(false);
    evidenceFor.current = taskId;
  }, [taskId]);

  const reload = () => void detail.reload();
  const c = t?.completion ?? null;

  async function loadEvidence() {
    if (!t) return;
    const id = t.id;
    setLoadingEvidence(true);
    setEvidenceError(null);
    try {
      const r = await officerTaskReportsApi.evidence(id);
      if (evidenceFor.current === id) setEvidence(r.files);
    } catch (err) {
      if (evidenceFor.current === id) setEvidenceError(errorMessage(err));
    } finally {
      if (evidenceFor.current === id) setLoadingEvidence(false);
    }
  }

  async function review(remarks: string) {
    if (!t) return;
    const next = await officerTaskReportsApi.review(t.id, remarks ? { remarks } : {});
    detail.setData(next);
    toast.success('Report marked as reviewed.');
    onChanged?.();
  }

  return (
    <Modal
      open={!!taskId}
      onClose={onClose}
      size="xl"
      title={t ? t.title : 'Task report'}
      description={t ? `${t.officer.name} (${t.officer.code})${c ? ` · completed ${formatDateTime(c.completedAt)}` : ''}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Done
        </Button>
      }
    >
      {loadError?.status === 403 ? null : loadError && !t ? (
        <Alert tone="error">
          {loadError.message}
          {loadError.status !== 404 && (
            <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
              Retry
            </Button>
          )}
        </Alert>
      ) : !t ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading report…
        </p>
      ) : (
        <div className="space-y-4">
          {loadError && (
            <Alert tone="error">
              Could not refresh the report: {loadError.message}
              <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
                Retry
              </Button>
            </Alert>
          )}
          <Section title="Task">
            <div className="mb-3 flex flex-wrap items-center gap-1">
              <OfficerStatusBadges status={t.status} isLate={t.isLate} />
              <TaskSourceBadge source={t.source} />
            </div>
            <Fields>
              <Field label="Officer">
                <span className="font-medium">{t.officer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{t.officer.code}</span>
                {t.officer.designation ? ` · ${t.officer.designation.name}` : ''}
              </Field>
              <Field label="Priority">{t.priority.name}</Field>
              <Field label="Category">{t.category.name}</Field>
              <Field label="Start">{formatDateTime(t.startAt)}</Field>
              <Field label="End">{formatDateTime(t.endAt)}</Field>
            </Fields>
            <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{t.description}</p>
          </Section>

          {!c ? (
            <Alert tone="info">This task has no report yet.</Alert>
          ) : (
            <>
              <Section title="Completion report">
                <div className="space-y-4">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="text-slate-500">Completed</span>
                    <span className="text-slate-900">{formatDateTime(c.completedAt)}</span>
                    {c.isLate && <Badge tone="blue">Completed Late</Badge>}
                  </p>
                  {c.isLate && <p className="text-sm text-slate-600">Completed after the end time ({formatDateTime(t.endAt)}).</p>}
                  <div>
                    <p className="mb-1 text-sm font-medium text-slate-700">Completion remarks</p>
                    <p className="text-sm whitespace-pre-line text-slate-800">{c.completionRemarks}</p>
                  </div>
                  <div>
                    <p className="mb-2 text-sm font-medium text-slate-700">Photos</p>
                    <LivePhotoList photos={c.photos} />
                  </div>
                  <div>
                    <p className="mb-1 text-sm font-medium text-slate-700">Documents</p>
                    <TaskFileList files={c.documents} label="Documents" empty="No documents." />
                  </div>
                  <div className="text-sm">
                    <p className="mb-1 font-medium text-slate-700">Location</p>
                    {c.location ? (
                      <p>
                        {c.location.address && <span className="mr-1">{c.location.address} ·</span>}
                        <MapLink lat={c.location.latitude} lng={c.location.longitude} />
                      </p>
                    ) : (
                      <p className="text-slate-500">No location shared.</p>
                    )}
                  </div>
                </div>
              </Section>

              <Section title="Evidence">
                {evidence === null ? (
                  <div className="space-y-2">
                    <Button variant="secondary" loading={loadingEvidence} onClick={() => void loadEvidence()}>
                      Download Evidence
                    </Button>
                    {evidenceError && <p className="text-sm text-red-600">{evidenceError}</p>}
                  </div>
                ) : evidence.length === 0 ? (
                  <p className="text-sm text-slate-500">This report has no photos or documents.</p>
                ) : (
                  <div className="space-y-2">
                    <ul className="divide-y divide-slate-100" aria-label="Evidence files">
                      {evidence.map((f) => (
                        <li key={f.fileKey} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                          <span className="min-w-0">
                            <a
                              href={f.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-brand-700 underline"
                            >
                              {f.fileName} <ExternalLink className="size-3" aria-hidden />
                            </a>{' '}
                            <span className="text-xs text-slate-500">
                              {f.kind === 'PHOTO' ? 'Photo' : 'Document'} · {fileSize(f.sizeBytes)}
                              {f.capturedAt ? ` · ${formatDateTime(f.capturedAt)}` : ''}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-slate-500">
                      The links work for a few minutes.{' '}
                      <button type="button" className="text-brand-700 underline" onClick={() => void loadEvidence()}>
                        Get new links
                      </button>
                    </p>
                  </div>
                )}
              </Section>

              <Section title="Review">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <ReviewStatusBadge status={c.review.status} />
                    {c.review.status === 'REVIEWED' && (
                      <span className="text-slate-600">
                        {formatDateTime(c.review.at)}
                        {c.review.by ? ` by ${c.review.by.name}` : ''}
                      </span>
                    )}
                  </div>
                  {c.review.status === 'REVIEWED' ? (
                    <p className="text-sm whitespace-pre-line text-slate-800">{c.review.remarks || 'No review remarks.'}</p>
                  ) : can('officer_task_reports:approve') ? (
                    <ReviewForm onSubmit={review} onReload={reload} resetKey={taskId} note={REVIEW_NOTE} />
                  ) : (
                    <p className="text-sm text-slate-500">Not reviewed yet.</p>
                  )}
                  {c.review.status === 'REVIEWED' && <p className="text-xs text-slate-500">{REVIEW_NOTE}</p>}
                </div>
              </Section>
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
