import { useEffect, useState, type FormEvent } from 'react';
import { scheduleAlertsApi, type ScheduleAlertDetail } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { TextArea } from '@/components/common/TextArea';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime, timeAgo } from '@/lib/format';
import { Field, Fields, Section } from '@/pages/profiles/BusinessProfileParts';
import { failure, FailureAlert, formatDay, type Failure } from '@/pages/profiles/farmer/farmerParts';
import { ALERT_TYPE_LABEL, AlertStatusBadge, AlertTypeBadge, REMARK_MAX, RemarkForm, RemarkThread } from './scheduleParts';

/**
 * One alert of the Missed & Late Registration Queue: farmer and plantation, the missed activity
 * (or the activities missed before registration), the remarks thread, Add remark
 * (schedule_alerts:create; OPEN → FOLLOWED_UP) and Close with an optional reason
 * (schedule_alerts:edit). A closed alert is read-only.
 */
export function AlertDetailModal({
  alertId,
  version = 0,
  hidden = false,
  onClose,
  onChanged,
  onOpenActivity,
}: {
  /** null = closed. */
  alertId: string | null;
  /** Bump to reload the alert. */
  version?: number;
  /** Keeps the alert loaded but out of sight (while one of its activities is open). */
  hidden?: boolean;
  onClose: () => void;
  /** After a remark or close: the queue reloads. */
  onChanged: () => void;
  /**
   * Opens an activity (schedule_monitoring:view); absent = no "Open activity" buttons. `alertId` is this
   * alert unless it is closed: a remark on the activity then follows up this alert.
   */
  onOpenActivity?: (activityId: string, alertId?: string) => void;
}) {
  const { can } = useCan();
  const detail = useAsync<ScheduleAlertDetail | null>(
    () => (alertId ? scheduleAlertsApi.get(alertId) : Promise.resolve(null)),
    [alertId, version],
    !!alertId,
  );
  const a = detail.data && detail.data.id === alertId ? detail.data : null;
  const closed = a?.status === 'CLOSED';
  const canRemark = can('schedule_alerts:create') && !closed;
  const canClose = can('schedule_alerts:edit') && !closed;

  /** The close step: null = not started; otherwise the optional reason being typed. */
  const [closing, setClosing] = useState<string | null>(null);
  const [closeError, setCloseError] = useState<Failure | null>(null);
  const [closeBusy, setCloseBusy] = useState(false);
  /** The remark being typed; kept here so it survives the dialog being hidden while an activity is open. */
  const [remarkDraft, setRemarkDraft] = useState('');
  useEffect(() => {
    setClosing(null);
    setCloseError(null);
    setRemarkDraft('');
  }, [alertId]);

  const reload = () => void detail.reload();

  async function addRemark(body: string) {
    await scheduleAlertsApi.addRemark(alertId!, body);
    toast.success('Remark added');
    await detail.reload();
    onChanged();
  }

  async function confirmClose(e: FormEvent) {
    e.preventDefault();
    if (closing === null) return;
    setCloseBusy(true);
    setCloseError(null);
    try {
      await scheduleAlertsApi.close(alertId!, closing.trim() || undefined);
      toast.success('Alert closed');
      setClosing(null);
      await detail.reload();
      onChanged();
    } catch (err) {
      setCloseError(failure(err));
    } finally {
      setCloseBusy(false);
    }
  }

  const openActivity = (id: string, title: string) =>
    onOpenActivity && (
      <Button
        type="button"
        variant="ghost"
        className="px-2 py-0.5"
        onClick={() => onOpenActivity(id, closed ? undefined : (alertId ?? undefined))}
        aria-label={`Open activity ${title}`}
      >
        Open activity
      </Button>
    );

  return (
    <Modal
      open={!!alertId && !hidden}
      onClose={onClose}
      busy={closeBusy}
      size="xl"
      title={a ? `${ALERT_TYPE_LABEL[a.type] ?? a.type} · ${a.farmer.name}` : 'Alert'}
      description={a ? `Raised ${formatDateTime(a.createdAt)} (${timeAgo(a.createdAt)})` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose} disabled={closeBusy}>
          Done
        </Button>
      }
    >
      {detail.error && !a ? (
        <Alert tone="error">
          {detail.error}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={reload}>
            Retry
          </Button>
        </Alert>
      ) : !a ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading alert…
        </p>
      ) : (
        <div className="space-y-4">
          <Section title="Alert">
            <div className="mb-3 flex flex-wrap gap-1">
              <AlertTypeBadge type={a.type} />
              <AlertStatusBadge status={a.status} />
            </div>
            <Fields>
              <Field label="Farmer">
                <span className="font-medium">{a.farmer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{a.farmer.code}</span>
              </Field>
              <Field label="Mobile">{a.farmer.mobile}</Field>
              <Field label="Village">{a.farmer.villagePath}</Field>
              <Field label="Crop">
                {a.plantation.crop.name}
                {a.plantation.variety ? ` · ${a.plantation.variety}` : ''}
              </Field>
              <Field label="Farm">{a.plantation.farm.name}</Field>
              <Field label="Plantation date">{formatDay(a.plantation.plantationDate)}</Field>
              <Field label="Officer">{a.officer ? `${a.officer.name} (${a.officer.code})` : 'No officer'}</Field>
              <Field label="Distributor">{a.distributor ? `${a.distributor.businessName} (${a.distributor.code})` : null}</Field>
              {a.type === 'LATE_REGISTRATION' && <Field label="Missed before registration">{a.missedCount}</Field>}
              {a.followedUpAt && <Field label="Followed up">{formatDateTime(a.followedUpAt)}</Field>}
              {a.closedAt && (
                <Field label="Closed on">
                  {formatDateTime(a.closedAt)}
                  {a.closedBy ? ` by ${a.closedBy.name}` : ''}
                  {a.closeReason ? ` · ${a.closeReason}` : ''}
                </Field>
              )}
            </Fields>
          </Section>

          {a.activity && (
            <Section title="Missed activity">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>
                  <span className="font-medium">{a.activity.title}</span>{' '}
                  <span className="text-slate-500">due {formatDay(a.activity.dueDate)}</span>
                </span>
                {openActivity(a.activity.id, a.activity.title)}
              </div>
            </Section>
          )}
          {a.missedActivities.length > 0 && (
            <Section title="Activities missed before registration">
              <ul className="divide-y divide-slate-100">
                {a.missedActivities.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                    <span>
                      <span className="font-medium">{m.title}</span> <span className="text-slate-500">due {formatDay(m.dueDate)}</span>
                    </span>
                    {openActivity(m.id, m.title)}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {a.type === 'NO_SCHEDULE' && (
            <Alert tone="info">
              {a.plantation.crop.name} has no published schedule. The alert closes by itself when a schedule is published.
            </Alert>
          )}

          <Section title="Follow-up remarks">
            <RemarkThread remarks={a.remarks} />
            {canRemark && (
              <div className="mt-4">
                <RemarkForm resetKey={alertId} value={remarkDraft} onValueChange={setRemarkDraft} onSubmit={addRemark} onReload={reload} />
              </div>
            )}
          </Section>

          {canClose && (
            <Section title="Close alert">
              {closing === null ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-600">Close the alert once the farmer has been contacted.</p>
                  <Button type="button" variant="secondary" onClick={() => setClosing('')}>
                    Close alert
                  </Button>
                </div>
              ) : (
                <form className="space-y-2" onSubmit={confirmClose} noValidate>
                  <TextArea
                    label="Reason for closing (optional)"
                    rows={2}
                    maxLength={REMARK_MAX}
                    value={closing}
                    data-autofocus
                    hint={`Up to ${REMARK_MAX} characters.`}
                    onChange={(e) => setClosing(e.target.value)}
                  />
                  <FailureAlert
                    error={closeError}
                    onReload={() => {
                      setClosing(null);
                      setCloseError(null);
                      reload();
                    }}
                  />
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={closeBusy}
                      onClick={() => {
                        setClosing(null);
                        setCloseError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" loading={closeBusy}>
                      Confirm close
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
