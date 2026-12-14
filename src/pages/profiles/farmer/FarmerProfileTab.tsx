import { ArrowRight, History, MapPin, Phone, Smartphone, UserRound, Users } from 'lucide-react';
import { farmerManagementApi, type AssignmentChange, type FarmerDetail } from '@/api/farmerManagement.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { formatDateTime } from '@/lib/format';
import { ageOn, Field, Fields, Section } from '../BusinessProfileParts';
import { LinkedUserCell, ProfileStatusBadge } from '../ProfileParts';
import { formatDay, LANGUAGE_LABEL, SOURCE_LABEL } from './farmerParts';

/** Profile tab: the record fields, the current Officer / Distributor and the assignment history. */
export function FarmerProfileTab({
  farmer: f,
  historyVersion,
  showHistory,
}: {
  farmer: FarmerDetail;
  historyVersion: number;
  showHistory: boolean;
}) {
  const dob = f.dateOfBirth?.slice(0, 10) ?? null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4">
        <Section title="Personal details" icon={UserRound} description="Who the farmer is">
          <Fields>
            <Field label="Name">{f.name}</Field>
            <Field label="Farmer ID">
              <span className="font-mono">{f.code}</span>
            </Field>
            <Field label="Date of birth">{dob && `${formatDay(dob)} (${ageOn(dob)} years)`}</Field>
            <Field label="Language">{f.language && LANGUAGE_LABEL[f.language]}</Field>
          </Fields>
        </Section>
        <Section title="Contact" icon={Phone} description="How to reach the farmer">
          <Fields>
            <Field label="Mobile">
              <span className="tabular-nums">{f.mobile}</span>
            </Field>
            <Field label="WhatsApp">
              {f.whatsappConfirmed === null ? null : f.whatsappConfirmed ? (
                <Badge tone="green">{`Yes${f.whatsappConfirmedAt ? `, confirmed ${formatDateTime(f.whatsappConfirmedAt)}` : ''}`}</Badge>
              ) : (
                'No'
              )}
            </Field>
            <Field label="Address">{f.address}</Field>
          </Fields>
        </Section>
      </div>

      <div className="space-y-4">
        <Section title="Location" icon={MapPin} description="Village the farmer belongs to">
          <Fields>
            <Field label="Village">{f.village.name}</Field>
            <Field label="Area">{f.villagePath}</Field>
          </Fields>
        </Section>
        <Section title="Assigned to" icon={Users} description="Who looks after this farmer">
          <Fields>
            <Field label="Officer">{f.officer && `${f.officer.name} (${f.officer.code})`}</Field>
            <Field label="Distributor">{f.distributor && `${f.distributor.businessName} (${f.distributor.code})`}</Field>
          </Fields>
        </Section>
        <Section title="App account" icon={Smartphone} description="Farmer App login and consent">
          <Fields>
            <Field label="Status">
              <ProfileStatusBadge status={f.status} reason={f.statusReason} loginEnabled={f.loginEnabled} />
            </Field>
            <Field label="Login user">
              <LinkedUserCell user={f.user} />
            </Field>
            <Field label="Last login">{f.lastLoginAt ? formatDateTime(f.lastLoginAt) : 'Never'}</Field>
            <Field label="Consent">{f.consentAt ? formatDateTime(f.consentAt) : 'Not recorded'}</Field>
            <Field label="Registered">{formatDateTime(f.createdAt)}</Field>
            <Field label="Updated">{formatDateTime(f.updatedAt)}</Field>
          </Fields>
        </Section>
      </div>

      {showHistory && <AssignmentHistory farmerId={f.id} version={historyVersion} />}
    </div>
  );
}

const party = (p: AssignmentChange['from']) => (p ? `${p.name} (${p.code})` : 'None');

function AssignmentHistory({ farmerId, version }: { farmerId: string; version: number }) {
  const history = useAsync(() => farmerManagementApi.assignments(farmerId), [farmerId, version]);
  return (
    <Section title="Assignment history" icon={History} description="Every Officer / Distributor change" className="lg:col-span-2">
      {history.error ? (
        <Alert tone="error">{history.error}</Alert>
      ) : history.loading && !history.data ? (
        <Spinner />
      ) : !history.data?.length ? (
        <p className="text-sm text-slate-500">No officer or distributor changes yet.</p>
      ) : (
        <ol className="space-y-3 text-sm">
          {history.data.map((h) => (
            <li key={h.id} className="border-l-2 border-slate-200 pl-3">
              <p className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                <Badge tone={h.kind === 'OFFICER' ? 'blue' : 'brand'}>{h.kind === 'OFFICER' ? 'Officer' : 'Distributor'}</Badge>
                {party(h.from)} <ArrowRight className="size-3.5 text-slate-400" aria-label="to" /> {party(h.to)}
              </p>
              <p className="text-xs text-slate-500">
                {formatDateTime(h.createdAt)} · {SOURCE_LABEL[h.source] ?? h.source}
                {h.changedBy ? ` · ${h.changedBy.name}` : ''}
              </p>
              {h.reason && <p className="mt-0.5 text-slate-600">“{h.reason}”</p>}
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}
