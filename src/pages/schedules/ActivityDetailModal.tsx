import { Link } from 'react-router';
import { farmerScheduleApi, scheduleMonitoringApi, type ActivityDetail } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Modal } from '@/components/common/Modal';
import { Spinner } from '@/components/common/Spinner';
import { toast } from '@/components/feedback/toast';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { Field, Fields, ImageThumb, Section } from '@/pages/profiles/BusinessProfileParts';
import { formatDay } from '@/pages/profiles/farmer/farmerParts';
import { ActivityStatusBadges, AlertStatusBadge, AlertTypeBadge, RemarkForm, RemarkThread } from './scheduleParts';

export interface ActivityDetailModalProps {
  /** null = closed. */
  activityId: string | null;
  /** Set when opened from a farmer record: loads through /farmers/:id/schedule/activities/:activityId (farmers:view). */
  farmerId?: string;
  /**
   * Set when opened from an alert of the queue (not a closed one): a remark added here is linked to that
   * alert and moves it OPEN → FOLLOWED_UP (POST …/remarks {body, alertId}).
   */
  alertId?: string;
  onClose: () => void;
  /** Called after a remark is added. */
  onChanged?: () => void;
}

/**
 * One plantation activity for review (Admin Panel §6.4: "Review completion forms & photos; add
 * remarks"): the activity, the plantation and farmer, the farmer's form answers, proof photos and
 * note, the follow-up remarks and alerts. Loads through GET /schedule-monitoring/activities/:id
 * (schedule_monitoring:view) or, with `farmerId`, the farmer record's route (farmers:view).
 * Add remark needs schedule_monitoring:create. Review is view-only plus remarks.
 */
export function ActivityDetailModal({ activityId, farmerId, alertId, onClose, onChanged }: ActivityDetailModalProps) {
  const { can } = useCan();
  const open = !!activityId;
  const detail = useAsync<ActivityDetail | null>(
    () =>
      activityId
        ? farmerId
          ? farmerScheduleApi.activity(farmerId, activityId)
          : scheduleMonitoringApi.activity(activityId)
        : Promise.resolve(null),
    [activityId, farmerId],
    open,
  );
  // A previous activity's data is never shown for another id.
  const a = detail.data && detail.data.id === activityId ? detail.data : null;
  const canRemark = can('schedule_monitoring:create');
  const canOpenFarmer = can('farmers:view') && !farmerId;

  async function addRemark(body: string) {
    await scheduleMonitoringApi.addRemark(activityId!, body, alertId);
    toast.success('Remark added');
    await detail.reload();
    onChanged?.();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={a ? a.title : 'Activity'}
      description={a ? `Day ${a.dayOffset} after plantation · due ${formatDay(a.dueDate)}` : undefined}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {detail.error && !a ? (
        <Alert tone="error">
          {detail.error}
          <Button type="button" variant="ghost" className="ml-2 px-2 py-0.5" onClick={() => void detail.reload()}>
            Retry
          </Button>
        </Alert>
      ) : !a ? (
        <p className="flex items-center gap-2 text-sm text-slate-500" role="status">
          <Spinner /> Loading activity…
        </p>
      ) : (
        <div className="space-y-4">
          <Section title="Activity">
            <div className="mb-3">
              <ActivityStatusBadges a={a} />
            </div>
            <Fields>
              <Field label="Due date">{formatDay(a.dueDate)}</Field>
              <Field label="Window ends">{formatDay(a.windowEndDate)}</Field>
              {a.completedAt && <Field label="Completed">{formatDateTime(a.completedAt)}</Field>}
              {a.missedOn && <Field label="Marked missed">{formatDay(a.missedOn)}</Field>}
              <Field label="Photo proof">{a.photoRequired ? 'Required' : 'Optional'}</Field>
              {(a.titleI18n?.mr || a.titleI18n?.hi) && (
                <Field label="Other languages">{[a.titleI18n.mr, a.titleI18n.hi].filter(Boolean).join(' · ')}</Field>
              )}
            </Fields>
            {a.instructions && <p className="mt-3 text-sm whitespace-pre-line text-slate-700">{a.instructions}</p>}
          </Section>

          <Section title="Farmer and plantation">
            <Fields>
              <Field label="Farmer">
                <span className="font-medium">{a.farmer.name}</span>{' '}
                <span className="font-mono text-xs text-slate-500">{a.farmer.code}</span>
                {canOpenFarmer && (
                  <>
                    {' · '}
                    <Link to={`/profiles/farmers/${a.farmer.id}`} className="text-brand-700 underline" onClick={onClose}>
                      Open farmer record
                    </Link>
                  </>
                )}
              </Field>
              <Field label="Mobile">{a.farmer.mobile}</Field>
              <Field label="Village">{a.farmer.villagePath}</Field>
              <Field label="Crop">
                {a.plantation.crop.name}
                {a.plantation.variety ? ` · ${a.plantation.variety}` : ''} {a.plantation.status === 'HARVESTED' && <Badge>Harvested</Badge>}
              </Field>
              <Field label="Farm">{a.plantation.farm.name}</Field>
              <Field label="Plantation date">{formatDay(a.plantation.plantationDate)}</Field>
              <Field label="Officer">{a.officer ? `${a.officer.name} (${a.officer.code})` : null}</Field>
              <Field label="Distributor">{a.distributor ? `${a.distributor.businessName} (${a.distributor.code})` : null}</Field>
            </Fields>
          </Section>

          <Section title="Completion form">
            {a.form.length ? (
              <Fields>
                {a.form.map((f) => (
                  <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`}>
                    {f.value === null || f.value === '' ? <span className="text-slate-400">Not answered</span> : String(f.value)}
                  </Field>
                ))}
              </Fields>
            ) : (
              <p className="text-sm text-slate-500">This activity has no form fields.</p>
            )}
            <div className="mt-3">
              <p className="mb-1 text-sm text-slate-500">Note from the farmer</p>
              {a.note ? (
                <p className="text-sm whitespace-pre-line text-slate-800">{a.note}</p>
              ) : (
                <p className="text-sm text-slate-400">No note</p>
              )}
            </div>
          </Section>

          <Section title="Proof photos">
            {a.photoKeys.length ? (
              <ul className="flex flex-wrap gap-3">
                {a.photoKeys.map((k, i) => (
                  <li key={k}>
                    <ImageThumb fileKey={k} alt={`Proof photo ${i + 1}`} className="size-32" />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No photos submitted.</p>
            )}
          </Section>

          {a.alerts.length > 0 && (
            <Section title="Alerts">
              <ul className="space-y-1.5">
                {a.alerts.map((al) => (
                  <li key={al.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <AlertTypeBadge type={al.type} />
                    <AlertStatusBadge status={al.status} />
                    <span className="text-slate-500">raised {formatDateTime(al.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Follow-up remarks">
            <RemarkThread remarks={a.remarks} />
            {canRemark &&
              (a.superseded ? (
                <p className="mt-3 text-sm text-slate-500">This activity was replaced by a crop correction; remarks are closed.</p>
              ) : (
                <div className="mt-4">
                  {alertId && <p className="mb-2 text-sm text-slate-600">The remark is also recorded as the alert&apos;s follow-up.</p>}
                  <RemarkForm resetKey={activityId} onSubmit={addRemark} onReload={() => void detail.reload()} />
                </div>
              ))}
          </Section>
        </div>
      )}
    </Modal>
  );
}
