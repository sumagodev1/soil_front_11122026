import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, Shuffle, Video } from 'lucide-react';
import { toApiError } from '@/api/errors';
import { farmerManagementApi, type FarmerDetail } from '@/api/farmerManagement.api';
import type { MeetingCandidate } from '@/api/meetings.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { FullPageSpinner } from '@/components/common/Spinner';
import { Tabs } from '@/components/common/Tabs';
import { useCan } from '@/features/access/useCan';
import { formatDateTime } from '@/lib/format';
import { MeetingFormModal } from '@/pages/meetings/MeetingFormModal';
import { ForbiddenPage } from '@/pages/errors/ForbiddenPage';
import { NotFoundPage } from '@/pages/errors/NotFoundPage';
import { ProfileStatusBadge } from '../ProfileParts';
import { FarmerActivityTab } from './FarmerActivityTab';
import { FarmerCropResultsTab } from './FarmerCropResultsTab';
import { FarmerDocumentsTab } from './FarmerDocumentsTab';
import { FarmerEducationTab } from './FarmerEducationTab';
import { FarmerFarmsTab } from './FarmerFarmsTab';
import { FarmerMeetingsTab } from './FarmerMeetingsTab';
import { FarmerNotesTab } from './FarmerNotesTab';
import { FarmerProfileTab } from './FarmerProfileTab';
import { FarmerPurchasesTab } from './FarmerPurchasesTab';
import { FarmerScheduleTab } from './FarmerScheduleTab';
import { FarmerTicketsTab } from './FarmerTicketsTab';
import { FarmerUsageTab } from './FarmerUsageTab';
import { FarmerVideosTab } from './FarmerVideosTab';
import { FarmerVisitsTab } from './FarmerVisitsTab';
import { ReassignFarmerModal } from './ReassignFarmerModal';

type Tab =
  | 'profile'
  | 'location'
  | 'farms'
  | 'schedule'
  | 'education'
  | 'activity'
  | 'notes'
  | 'videos'
  | 'support'
  | 'meetings'
  | 'visits'
  | 'crop-results'
  | 'purchases'
  | 'usage';
const TABS: readonly Tab[] = [
  'profile',
  'location',
  'farms',
  'schedule',
  'education',
  'activity',
  'notes',
  'videos',
  'support',
  'meetings',
  'visits',
  'crop-results',
  'purchases',
  'usage',
];

/**
 * The farmer record (Admin Panel §6.1): profile, location & documents, farms & plantations, schedule,
 * education, activity, private notes, my videos, support tickets, meetings (with "Schedule one-to-one"), visits (visit
 * requests, Distributor and Officer visits), crop results (submissions from the Farmer App, incl. those the farmer deleted),
 * purchases (the farmer's Farmer Sales Invoices) and app usage (visits, time spent, Distributor contact taps).
 */
export function FarmerDetailPage() {
  const { id = '' } = useParams();
  const { can } = useCan();
  const [params, setParams] = useSearchParams();

  const [farmer, setFarmer] = useState<FarmerDetail | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'notfound' | 'forbidden' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [reassigning, setReassigning] = useState(false);
  /** Bumped after a reassignment so the assignment history reloads. */
  const [historyVersion, setHistoryVersion] = useState(0);
  const [scheduling, setScheduling] = useState(false);
  /** Bumped after a one-to-one meeting is scheduled so the Meetings tab reloads. */
  const [meetingsVersion, setMeetingsVersion] = useState(0);
  const currentId = useRef(id);
  currentId.current = id;

  const load = useCallback(async () => {
    try {
      const f = await farmerManagementApi.get(id);
      if (currentId.current !== id) return; // the page moved to another farmer meanwhile
      setFarmer(f);
      setStatus('ready');
    } catch (err) {
      if (currentId.current !== id) return;
      const e = toApiError(err);
      setStatus(e.status === 404 || e.status === 422 ? 'notfound' : e.status === 403 ? 'forbidden' : 'error');
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    setStatus('loading');
    setFarmer(null);
    void load();
  }, [load]);

  // Stable between renders so the form does not see a "new" person on every render.
  const preset = useMemo<MeetingCandidate | null>(
    () =>
      farmer ? { id: farmer.id, code: farmer.code, name: farmer.name, mobile: farmer.mobile, place: farmer.villagePath, tier: null } : null,
    [farmer],
  );

  if (status === 'loading') return <FullPageSpinner label="Loading farmer…" />;
  if (status === 'notfound') return <NotFoundPage />;
  if (status === 'forbidden') return <ForbiddenPage />;
  if (status === 'error' || !farmer) return <Alert tone="error">{error ?? 'Could not load the farmer.'}</Alert>;

  const deleted = !!farmer.deletedAt;
  const hidden: Record<Tab, boolean> = {
    profile: false,
    location: deleted,
    farms: deleted || !can('farmers:view'),
    schedule: deleted || !can('farmers:view'),
    education: deleted || !can('edu_farmer:view'),
    activity: deleted,
    notes: deleted || !can('farmer_notes:view'),
    videos: deleted,
    support: deleted || !can('farmers:view') || !can('support_tickets:list'),
    meetings: deleted || !can('farmers:view') || !can('meetings:list'),
    visits: deleted || !can('farmers:view') || (!can('farm_visits:list') && !can('officer_visits:list')),
    'crop-results': deleted || !can('farmers:view') || !can('crop_results:list'),
    purchases: deleted || !can('farmers:view') || !can('invoices:list'),
    usage: deleted || !can('farmers:view') || !can('farmer_ranking:list'),
  };
  const raw = params.get('tab') as Tab | null;
  const tab: Tab = raw && TABS.includes(raw) && !hidden[raw] ? raw : 'profile';
  const canEdit = can('farmers:edit') && !deleted;
  // The form reads GET /meetings/config (meetings:list), so scheduling from here needs both permissions.
  const canSchedule = can('meetings:create') && can('meetings:list') && !deleted;
  const invitable = farmer.status === 'ACTIVE' && farmer.loginEnabled;

  return (
    <>
      <Link to="/profiles/farmers" className="mb-4 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="size-4" /> Farmers
      </Link>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{farmer.name}</h1>
          <p className="font-mono text-sm text-slate-500">{farmer.code}</p>
          <div className="mt-1.5 flex flex-wrap items-start gap-1.5">
            {deleted ? (
              <Badge tone="red">Deleted</Badge>
            ) : (
              <ProfileStatusBadge status={farmer.status} reason={farmer.statusReason} loginEnabled={farmer.loginEnabled} />
            )}
            {farmer.isNew && <Badge tone="brand">New</Badge>}
            {farmer.source === 'APP' ? <Badge tone="blue">Self-registered</Badge> : <Badge>Manual</Badge>}
          </div>
        </div>
        {(canEdit || canSchedule) && (
          <div className="flex flex-wrap gap-2">
            {canSchedule && (
              <Button
                variant="secondary"
                disabled={!invitable}
                title={invitable ? undefined : 'Only active farmers with an app login can be invited.'}
                onClick={() => setScheduling(true)}
              >
                <Video className="size-4" /> Schedule one-to-one
              </Button>
            )}
            {canEdit && (
              <Button variant="secondary" onClick={() => setReassigning(true)}>
                <Shuffle className="size-4" /> Reassign
              </Button>
            )}
          </div>
        )}
      </div>

      {deleted && (
        <div className="mb-4">
          <Alert tone="warning">
            Deleted on {formatDateTime(farmer.deletedAt)}. Restore it from the Farmers list to see the rest of the record.
          </Alert>
        </div>
      )}

      <Tabs<Tab>
        value={tab}
        onChange={(t) => setParams(t === 'profile' ? {} : { tab: t }, { replace: true })}
        items={[
          { value: 'profile', label: 'Profile' },
          { value: 'location', label: 'Location & documents', hidden: hidden.location },
          { value: 'farms', label: 'Farms & plantations', hidden: hidden.farms },
          { value: 'schedule', label: 'Schedule', hidden: hidden.schedule },
          { value: 'education', label: 'Education', hidden: hidden.education },
          { value: 'activity', label: 'Activity', hidden: hidden.activity },
          { value: 'notes', label: 'Private notes', hidden: hidden.notes },
          { value: 'videos', label: 'My videos', hidden: hidden.videos },
          { value: 'support', label: 'Support', hidden: hidden.support },
          { value: 'meetings', label: 'Meetings', hidden: hidden.meetings },
          { value: 'visits', label: 'Visits', hidden: hidden.visits },
          { value: 'crop-results', label: 'Crop results', hidden: hidden['crop-results'] },
          { value: 'purchases', label: 'Purchases', hidden: hidden.purchases },
          { value: 'usage', label: 'Usage', hidden: hidden.usage },
        ]}
      />

      <div className="rounded-xl bg-white p-5 ring-1 ring-slate-200">
        {tab === 'profile' && <FarmerProfileTab farmer={farmer} historyVersion={historyVersion} showHistory={!deleted} />}
        {tab === 'location' && <FarmerDocumentsTab farmer={farmer} canUpload={canEdit} />}
        {tab === 'farms' && <FarmerFarmsTab farmerId={farmer.id} canCorrect={can('schedule_monitoring:approve')} />}
        {tab === 'schedule' && <FarmerScheduleTab farmerId={farmer.id} />}
        {tab === 'education' && <FarmerEducationTab farmerId={farmer.id} />}
        {tab === 'activity' && <FarmerActivityTab farmerId={farmer.id} />}
        {tab === 'notes' && <FarmerNotesTab farmerId={farmer.id} canAdd={can('farmer_notes:create')} />}
        {tab === 'videos' && <FarmerVideosTab farmerId={farmer.id} canManage={canEdit} />}
        {tab === 'support' && <FarmerTicketsTab farmerId={farmer.id} />}
        {tab === 'meetings' && <FarmerMeetingsTab farmerId={farmer.id} version={meetingsVersion} />}
        {tab === 'visits' && <FarmerVisitsTab farmerId={farmer.id} />}
        {tab === 'crop-results' && <FarmerCropResultsTab farmerId={farmer.id} />}
        {tab === 'purchases' && <FarmerPurchasesTab farmerId={farmer.id} />}
        {tab === 'usage' && <FarmerUsageTab farmerId={farmer.id} />}
      </div>

      {canSchedule && (
        <MeetingFormModal
          open={scheduling}
          app="FARMER"
          presetParticipant={preset}
          onClose={() => setScheduling(false)}
          onSaved={() => {
            setScheduling(false);
            setMeetingsVersion((v) => v + 1);
            if (!hidden.meetings) setParams({ tab: 'meetings' }, { replace: true });
          }}
        />
      )}

      <ReassignFarmerModal
        farmer={reassigning ? farmer : null}
        onClose={() => setReassigning(false)}
        onReload={load}
        onDone={(updated) => {
          setFarmer(updated);
          setHistoryVersion((v) => v + 1);
        }}
      />
    </>
  );
}
