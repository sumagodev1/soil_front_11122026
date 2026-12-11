import { useState } from 'react';
import { farmerManagementApi, type ActivityEvent, type ActivityType, type EducationCounts } from '@/api/farmerManagement.api';
import { errorMessage } from '@/api/errors';
import { Alert } from '@/components/common/Alert';
import { Badge, type BadgeTone } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatDateTime } from '@/lib/format';
import { Section } from '../BusinessProfileParts';
import { compliance, formatDay, Stat } from './farmerParts';

const PAGE = 50;
/** Shown while the farmer has no plantation (the schedule summary is null). */
const NO_PLANTATION = 'No plantation yet';

const TYPE_LABEL: Record<ActivityType, string> = {
  REGISTERED: 'Registered',
  PROFILE_UPDATED: 'Profile',
  STATUS_CHANGED: 'Status',
  USER_LINKED: 'Login user',
  DELETED: 'Deleted',
  RESTORED: 'Restored',
  OFFICER_CHANGED: 'Officer',
  DISTRIBUTOR_CHANGED: 'Distributor',
  DOCUMENT_ADDED: 'Documents',
  VIDEO_ADDED: 'My videos',
  VIDEO_UPDATED: 'My videos',
  VIDEO_REMOVED: 'My videos',
  FIRST_LOGIN: 'First login',
  CONTENT_OPENED: 'Education',
  CONTENT_COMPLETED: 'Education',
  PLANTATION_REGISTERED: 'Plantation',
  PLANTATION_HARVESTED: 'Harvested',
  PLANTATION_CORRECTED: 'Correction',
  ACTIVITY_COMPLETED: 'Activity done',
  ACTIVITY_MISSED: 'Missed',
  LATE_REGISTRATION: 'Late registration',
  FOLLOW_UP_REMARK: 'Follow-up',
  CROP_RESULT_SUBMITTED: 'Crop result submitted',
  CROP_RESULT_DELETED: 'Crop result deleted',
  DEALER_ENQUIRY_SUBMITTED: 'Dealer enquiry',
  DEALER_ENQUIRY_STATUS_CHANGED: 'Dealer enquiry status',
};
const TYPE_TONE: Partial<Record<ActivityType, BadgeTone>> = {
  REGISTERED: 'green',
  FIRST_LOGIN: 'green',
  DELETED: 'red',
  OFFICER_CHANGED: 'blue',
  DISTRIBUTOR_CHANGED: 'blue',
  CONTENT_COMPLETED: 'brand',
  PLANTATION_REGISTERED: 'green',
  PLANTATION_CORRECTED: 'blue',
  ACTIVITY_COMPLETED: 'brand',
  ACTIVITY_MISSED: 'red',
  LATE_REGISTRATION: 'amber',
  FOLLOW_UP_REMARK: 'blue',
  CROP_RESULT_SUBMITTED: 'green',
  CROP_RESULT_DELETED: 'gray',
  DEALER_ENQUIRY_SUBMITTED: 'brand',
  DEALER_ENQUIRY_STATUS_CHANGED: 'blue',
};

const counts = (c: EducationCounts) => `${c.completed} of ${c.total} completed`;
const countsHint = (c: EducationCounts) => `${c.inProgress} in progress, ${c.notStarted} not started`;

/** Appends `more` to `list`, skipping events whose id is already shown (defensive: pages must not overlap). */
function appendNew(list: ActivityEvent[], more: ActivityEvent[]): ActivityEvent[] {
  const seen = new Set(list.map((e) => e.id));
  const out = [...list];
  for (const e of more) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
  }
  return out;
}

/**
 * Activity tab: the Journey Summary on top, then the full timeline (newest first) with "Load older".
 * Paging: `nextBefore` is an opaque cursor; it is passed back unchanged as `before` and never parsed.
 */
export function FarmerActivityTab({ farmerId }: { farmerId: string }) {
  const first = useAsync(() => farmerManagementApi.activity(farmerId, { limit: PAGE }), [farmerId]);
  const [older, setOlder] = useState<{ farmerId: string; events: ActivityEvent[]; nextBefore: string | null } | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);

  if (first.error) return <Alert tone="error">{first.error}</Alert>;
  if (!first.data) return <Spinner />;
  const { summary: s } = first.data;
  // Older pages of another farmer (the tab was reused) are ignored.
  const mine = older?.farmerId === farmerId ? older : null;
  const events = appendNew(first.data.events, mine?.events ?? []);
  const nextBefore = mine ? mine.nextBefore : first.data.nextBefore;

  async function loadOlder() {
    if (!nextBefore || loadingOlder) return;
    setLoadingOlder(true);
    setOlderError(null);
    try {
      const page = await farmerManagementApi.activity(farmerId, { before: nextBefore, limit: PAGE });
      setOlder((o) => ({
        farmerId,
        events: appendNew(o?.farmerId === farmerId ? o.events : [], page.events),
        nextBefore: page.nextBefore,
      }));
    } catch (err) {
      setOlderError(errorMessage(err));
    } finally {
      setLoadingOlder(false);
    }
  }

  return (
    <div className="space-y-4">
      <Section title="Journey summary">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Start date" value={formatDate(s.registeredAt)} hint={s.source === 'APP' ? 'Self-registered' : 'Added manually'} />
          <Stat
            label="First login"
            value={s.firstLoginAt ? formatDate(s.firstLoginAt) : 'Never'}
            hint={s.lastLoginAt ? `Last ${formatDateTime(s.lastLoginAt)}` : undefined}
          />
          <Stat
            label="Plantation date"
            value={s.plantationDate ? formatDay(s.plantationDate) : s.schedule ? 'No active plantation' : NO_PLANTATION}
            hint={s.plantationDate ? 'Earliest active plantation' : undefined}
          />
          <Stat
            label="Compliance"
            value={s.schedule ? compliance(s.schedule.compliancePercent) : NO_PLANTATION}
            hint={s.schedule?.compliancePercent === null ? 'Nothing due yet' : undefined}
          />
          <Stat label="Completed activities" value={s.schedule ? s.schedule.completed : NO_PLANTATION} />
          <Stat label="Missed activities" value={s.schedule ? s.schedule.missed : NO_PLANTATION} />
          <Stat label="Upcoming activities" value={s.schedule ? s.schedule.upcoming : NO_PLANTATION} />
          <Stat
            label="Videos"
            value={s.education ? counts(s.education.videos) : 'No app login'}
            hint={s.education ? countsHint(s.education.videos) : undefined}
          />
          <Stat
            label="Articles"
            value={s.education ? counts(s.education.articles) : 'No app login'}
            hint={s.education ? countsHint(s.education.articles) : undefined}
          />
        </div>
      </Section>

      <Section title="Timeline">
        {events.length === 0 ? (
          <p className="text-sm text-slate-500">No activity yet.</p>
        ) : (
          <ol className="space-y-3 text-sm">
            {events.map((e) => (
              <li key={e.id} className="border-l-2 border-slate-200 pl-3">
                <p className="flex flex-wrap items-center gap-1.5 text-slate-800">
                  <Badge tone={TYPE_TONE[e.type] ?? 'gray'}>{TYPE_LABEL[e.type] ?? e.type}</Badge>
                  {e.title}
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateTime(e.at)}
                  {e.actor ? ` · ${e.actor.name}` : ''}
                </p>
              </li>
            ))}
          </ol>
        )}
        {olderError && (
          <div className="mt-3">
            <Alert tone="error">{olderError}</Alert>
          </div>
        )}
        {nextBefore && (
          <Button variant="secondary" className="mt-4" loading={loadingOlder} onClick={() => void loadOlder()}>
            Load older
          </Button>
        )}
      </Section>
    </div>
  );
}
