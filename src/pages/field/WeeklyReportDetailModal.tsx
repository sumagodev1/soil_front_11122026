import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download } from 'lucide-react';
import { weeklyReportsApi, type WeeklyReportDetail, type WeeklyReportFileLink, type WeeklyReportReviewNote } from '@/api/officerOps.api';
import { errorMessage } from '@/api/errors';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { useDetail } from '@/pages/support/ticketParts';
import { counter, lengthError } from './officerVisitParts';
import { ReviewForm, TaskFileList } from './officerTaskParts';
import { NO_WEEKLY_REPORT_ACCESS, REQUIRED_REMARKS_MAX, REQUIRED_REMARKS_MIN, WeeklyReportStatusBadge } from './visitParts';

/**
 * Weekly Distributor Report (GET /weekly-reports/:id, weekly_reports:view): files (open / Download all), additional information, covered Distributors, review / clarification; Mark Reviewed and Request Clarification (weekly_reports:approve). A 403 closes with NO_WEEKLY_REPORT_ACCESS.
 * FIXED props (step 18b contract); owner FE-2. Other files render it with exactly these props.
 */
export interface WeeklyReportDetailModalProps {
  reportId: string | null;
  onClose(): void;
  onChanged?(): void;
}

/** Starts a browser download of every link (each opens in a new tab when the browser ignores `download`). */
function downloadLinks(links: WeeklyReportFileLink[]) {
  for (const l of links) {
    const a = document.createElement('a');
    a.href = l.url;
    a.download = l.fileName;
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}

function ReviewNote({ title, note }: { title: string; note: WeeklyReportReviewNote }) {
  return (
    <div className="text-sm">
      <p className="font-medium text-slate-800">{title}</p>
      {note.remarks ? <p className="whitespace-pre-line text-slate-700">{note.remarks}</p> : <p className="text-slate-500">No remarks.</p>}
      <p className="text-xs text-slate-500">
        {formatDateTime(note.at)}
        {note.by ? ` · ${note.by.name}` : ''}
      </p>
    </div>
  );
}

/**
 * One weekly report (A14 View). Reports are never edited: an admin with weekly_reports:approve marks a SUBMITTED or
 * CLARIFICATION_REQUIRED report Reviewed (remarks optional ≤ 500) or asks for clarification on a SUBMITTED one (remarks
 * 10–500, kept on the report); the Officer is notified. Resets whenever `reportId` changes.
 */
export function WeeklyReportDetailModal({ reportId, onClose, onChanged }: WeeklyReportDetailModalProps) {
  const { can } = useCan();
  const detail = useDetail<WeeklyReportDetail>(reportId, weeklyReportsApi.get);
  const r = detail.data && detail.data.id === reportId ? detail.data : null;
  const loadError = detail.error;
  const [links, setLinks] = useState<WeeklyReportFileLink[] | null>(null);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [remarks, setRemarks] = useState('');
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [server, setServer] = useState<Failure | null>(null);
  const [saving, setSaving] = useState(false);

  const idRef = useRef(reportId);
  idRef.current = reportId;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (loadError?.status !== 403) return;
    toast.error(NO_WEEKLY_REPORT_ACCESS);
    onCloseRef.current();
  }, [loadError]);

  useEffect(() => {
    setLinks(null);
    setLinksError(null);
    setAsking(false);
    setRemarks('');
    setRemarksError(null);
    setServer(null);
  }, [reportId]);

  const reload = () => void detail.reload();
  const canApprove = can('weekly_reports:approve');
  const canReview = canApprove && !!r && r.status !== 'REVIEWED';
  const canAsk = canApprove && r?.status === 'SUBMITTED';

  async function downloadAll() {
    if (!r) return;
    const id = r.id;
    setDownloading(true);
    setLinksError(null);
    try {
      const res = await weeklyReportsApi.files(id);
      if (id !== idRef.current) return;
      setLinks(res.files);
      downloadLinks(res.files);
    } catch (ex) {
      setLinksError(errorMessage(ex));
    } finally {
      setDownloading(false);
    }
  }

  async function review(text: string) {
    if (!r) return;
    const next = await weeklyReportsApi.review(r.id, { ...(text ? { remarks: text } : {}), expectedUpdatedAt: r.updatedAt });
    detail.setData(next);
    toast.success('Report marked reviewed. The officer is notified.');
    onChanged?.();
  }

  async function askClarification(e: FormEvent) {
    e.preventDefault();
    if (!r) return;
    const err = lengthError('Remarks', remarks, REQUIRED_REMARKS_MIN, REQUIRED_REMARKS_MAX);
    setRemarksError(err);
    setServer(null);
    if (err) return;
    setSaving(true);
    try {
      const next = await weeklyReportsApi.requestClarification(r.id, { remarks: remarks.trim(), expectedUpdatedAt: r.updatedAt });
      detail.setData(next);
      setAsking(false);
      setRemarks('');
      toast.success('Clarification requested. The officer is notified.');
      onChanged?.();
    } catch (ex) {
      const f = failure(ex);
      if (f.fields['body.remarks']) setRemarksError(f.fields['body.remarks']);
      else setServer(f);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!reportId}
      onClose={onClose}
      busy={saving}
      size="xl"
      title={r ? `Weekly report: ${r.officer.name}` : 'Weekly report'}
      description={r ? `${r.officer.code} · submitted ${formatDateTime(r.submittedAt)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={saving}>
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
          <Section title="Report">
            <div className="mb-3">
              <WeeklyReportStatusBadge status={r.status} />
            </div>
            <Fields>
              <Field label="Officer">
                <span className="font-medium">{r.officer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{r.officer.code}</span>
                {r.officer.designation ? ` · ${r.officer.designation.name}` : ''}
                {r.officer.status !== 'ACTIVE' ? ` · ${r.officer.status.toLowerCase()}` : ''}
              </Field>
              <Field label="Submitted">{formatDateTime(r.submittedAt)}</Field>
              <Field label="Additional information">
                {r.additionalInformation ? <span className="whitespace-pre-line">{r.additionalInformation}</span> : null}
              </Field>
            </Fields>
          </Section>

          <Section title={`Files (${r.files.length})`}>
            <TaskFileList files={r.files} label="Report files" empty="No files." />
            {r.files.length > 0 && (
              <div className="mt-3 space-y-2">
                <Button variant="secondary" loading={downloading} onClick={() => void downloadAll()}>
                  <Download className="size-4" /> Download all
                </Button>
                {linksError && <p className="text-xs text-red-600">{linksError}</p>}
                {links && (
                  <div className="text-xs text-slate-600">
                    <p>If the browser blocked some downloads, use these links (valid for a few minutes):</p>
                    <ul className="mt-1 list-disc pl-5" aria-label="Download links">
                      {links.map((l) => (
                        <li key={l.fileKey}>
                          <a href={l.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                            {l.fileName}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </Section>

          <Section title={`Distributors covered (${r.coveredDistributors.length})`}>
            {r.coveredDistributors.length === 0 ? (
              <p className="text-sm text-slate-500">No Distributors were mapped to the officer when the report was submitted.</p>
            ) : (
              <ul className="divide-y divide-slate-100" aria-label="Distributors covered">
                {r.coveredDistributors.map((d) => (
                  <li key={d.id} className="py-1.5 text-sm">
                    <span className="font-medium text-slate-900">{d.businessName}</span>{' '}
                    <span className="font-mono text-xs text-slate-500">{d.code}</span>
                    {d.tier ? <span className="text-xs text-slate-500"> · {d.tier.name}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          {(r.clarification || r.review) && (
            <Section title="Review">
              <div className="space-y-3">
                {r.clarification && <ReviewNote title="Clarification requested" note={r.clarification} />}
                {r.review && <ReviewNote title="Reviewed" note={r.review} />}
              </div>
            </Section>
          )}

          {canReview && (
            <Section title="Review the report">
              {!asking ? (
                <div className="space-y-3">
                  <ReviewForm resetKey={reportId} onReload={reload} note="The officer is notified." onSubmit={review} />
                  {canAsk && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setAsking(true);
                        setServer(null);
                      }}
                    >
                      Request Clarification
                    </Button>
                  )}
                </div>
              ) : (
                <form className="space-y-2" onSubmit={askClarification} noValidate>
                  <TextArea
                    label="Clarification remarks"
                    required
                    rows={3}
                    maxLength={REQUIRED_REMARKS_MAX}
                    value={remarks}
                    data-autofocus
                    error={remarksError ?? undefined}
                    hint={counter(remarks, REQUIRED_REMARKS_MAX, `At least ${REQUIRED_REMARKS_MIN} characters. The officer is notified.`)}
                    onChange={(e) => setRemarks(e.target.value)}
                  />
                  <FailureAlert error={server} onReload={reload} />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={saving}
                      onClick={() => {
                        setAsking(false);
                        setRemarksError(null);
                      }}
                    >
                      Back
                    </Button>
                    <Button type="submit" loading={saving}>
                      Request Clarification
                    </Button>
                  </div>
                </form>
              )}
            </Section>
          )}
        </div>
      )}
    </Modal>
  );
}
