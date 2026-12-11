import { useState } from 'react';
import { PencilLine } from 'lucide-react';
import { farmerScheduleApi, type Farm, type Plantation } from '@/api/schedules.api';
import { Alert } from '@/components/common/Alert';
import { Badge } from '@/components/common/Badge';
import { Button } from '@/components/common/Button';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { formatDate, formatDateTime } from '@/lib/format';
import { Field, Fields, ImageThumb, MapLink, Section } from '../BusinessProfileParts';
import { compliance, formatDay } from './farmerParts';
import { PlantationCorrectionModal } from './PlantationCorrectionModal';

const area = (value: number, unit: string | null) => `${value}${unit ? ` ${unit}` : ''}`;

/**
 * Farms & Plantations tab (Admin Panel §6.1, GET /farmers/:id/farms, farmers:view): the farmer's farms
 * with their plantations (harvested ones included), photos, schedule counts and compliance. Farms and
 * plantations are added by the farmer in the Farmer App; the admin can only correct a plantation's
 * date / crop (schedule_monitoring:approve), which recalculates the schedule.
 */
export function FarmerFarmsTab({ farmerId, canCorrect }: { farmerId: string; canCorrect: boolean }) {
  const farms = useAsync(() => farmerScheduleApi.farms(farmerId), [farmerId]);
  const [correctingId, setCorrectingId] = useState<string | null>(null);

  // Only when nothing has loaded: a failed reload (e.g. after a 409) keeps the list and an open correction dialog.
  if (farms.error && !farms.data) return <Alert tone="error">{farms.error}</Alert>;
  if (!farms.data) return <Spinner />;
  const list = farms.data;
  // Looked up on every render so a reload (after a 409) hands the modal the fresh plantation.
  const correcting = correctingId ? (list.flatMap((f) => f.plantations).find((p) => p.id === correctingId) ?? null) : null;

  function replace(updated: Plantation) {
    farms.setData((fs) =>
      (fs ?? []).map((f) => ({ ...f, plantations: f.plantations.map((p) => (p.id === updated.id ? { ...updated } : p)) })),
    );
  }

  return (
    <div className="space-y-4">
      {farms.error && <Alert tone="error">{farms.error}</Alert>}
      {list.length === 0 ? (
        <p className="text-sm text-slate-500">No farms yet. The farmer adds farms and plantations in the Farmer App.</p>
      ) : (
        list.map((farm) => <FarmSection key={farm.id} farm={farm} canCorrect={canCorrect} onCorrect={setCorrectingId} />)
      )}

      <PlantationCorrectionModal
        plantation={correcting}
        onClose={() => setCorrectingId(null)}
        onReload={farms.reload}
        reloadError={farms.error}
        onDone={(r) => replace(r.plantation)}
      />
    </div>
  );
}

function FarmSection({ farm, canCorrect, onCorrect }: { farm: Farm; canCorrect: boolean; onCorrect: (id: string) => void }) {
  return (
    <Section title={`Farm: ${farm.name}`}>
      <Fields>
        <Field label="Village">{farm.village?.path}</Field>
        <Field label="Total area">{area(farm.totalArea, farm.areaUnit)}</Field>
        <Field label="Irrigation">{farm.irrigationSource}</Field>
        <Field label="Soil type">{farm.soilType}</Field>
        <Field label="Location">
          {farm.latitude != null && farm.longitude != null ? <MapLink lat={farm.latitude} lng={farm.longitude} /> : null}
        </Field>
        <Field label="Added">{formatDate(farm.createdAt)}</Field>
      </Fields>
      <h4 className="mt-4 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">Plantations ({farm.plantations.length})</h4>
      {farm.plantations.length === 0 ? (
        <p className="text-sm text-slate-500">No plantations on this farm.</p>
      ) : (
        <ul className="space-y-3">
          {farm.plantations.map((p) => (
            <PlantationCard key={p.id} plantation={p} canCorrect={canCorrect} onCorrect={() => onCorrect(p.id)} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function PlantationCard({ plantation: p, canCorrect, onCorrect }: { plantation: Plantation; canCorrect: boolean; onCorrect: () => void }) {
  const name = `${p.crop.name}${p.variety ? ` · ${p.variety}` : ''}`;
  const c = p.counts;
  return (
    <li aria-label={`Plantation ${name}`} className="space-y-3 rounded-lg border border-slate-200 p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-slate-900">{name}</p>
          <p className="text-xs text-slate-500">
            Planted {formatDay(p.plantationDate)}
            {p.season ? ` · ${p.season.name}` : ''} · {area(p.area, p.areaUnit)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {p.status === 'HARVESTED' ? (
              <Badge title={p.harvestedAt ? `Harvested ${formatDateTime(p.harvestedAt)}` : undefined}>Harvested</Badge>
            ) : (
              <Badge tone="green">Active</Badge>
            )}
            {p.isLateRegistration && (
              <Badge tone="amber" title="Activities whose window had ended before the plantation was registered">
                Late registration · {p.missedBeforeRegistration} missed before registration
              </Badge>
            )}
            {p.schedule ? (
              <Badge tone="blue">Schedule v{p.schedule.version}</Badge>
            ) : (
              <Badge tone="amber" title="The crop has no published schedule yet">
                No schedule yet
              </Badge>
            )}
          </div>
        </div>
        {canCorrect && p.status === 'ACTIVE' && (
          <Button variant="secondary" onClick={onCorrect} aria-label={`Correct ${name}`}>
            <PencilLine className="size-4" /> Correct
          </Button>
        )}
      </div>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Count label="Upcoming" value={c.upcoming} />
        <Count label="Due today" value={c.dueToday} />
        <Count label="Completed" value={c.completed} />
        <Count label="Missed" value={c.missed} />
        <Count label="Compliance" value={compliance(p.compliancePercent)} />
      </dl>

      {p.photoKeys.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Plantation photos">
          {p.photoKeys.map((key, i) => (
            <li key={key}>
              <ImageThumb fileKey={key} alt={`${name} photo ${i + 1}`} className="size-20" />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-slate-400">No photos.</p>
      )}
      {p.remarks && <p className="text-slate-600">{p.remarks}</p>}
      <p className="text-xs text-slate-400">
        Registered {formatDateTime(p.registeredAt)}
        {p.status === 'HARVESTED' && p.harvestedAt ? ` · Harvested ${formatDateTime(p.harvestedAt)}` : ''}
      </p>
    </li>
  );
}

function Count({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md bg-slate-50 px-2 py-1.5">
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="font-semibold text-slate-900 tabular-nums">{value}</dd>
    </div>
  );
}
