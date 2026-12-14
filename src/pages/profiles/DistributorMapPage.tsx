import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { LEVEL_LABEL, type LocationLevel } from '@/api/locations.api';
import { ACCOUNT_STATUS_LABEL, distributorsApi, VERIFICATION_LABEL, type AccountStatus, type MapMarker } from '@/api/profiles.api';
import { tiersApi } from '@/api/tiers.api';
import { Alert } from '@/components/common/Alert';
import { PageHeader } from '@/components/common/PageHeader';
import { ResetFiltersButton } from '@/components/common/ResetFiltersButton';
import { Select } from '@/components/common/Select';
import { useCan } from '@/features/access/useCan';
import { useAsync } from '@/hooks/useAsync';
import { LocationFilter } from './LocationFilter';

const INDIA: [number, number] = [20.5937, 78.9629];
/** Marker colours by role (tier), in tier order; dark enough for the white farmer-count label. */
const PALETTE = ['#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#4d7c0f', '#c2410c', '#334155', '#a21caf'];
const LEVEL_ORDER: LocationLevel[] = ['STATE', 'DIVISION', 'DISTRICT', 'TALUKA', 'VILLAGE'];

type TierKey = { id: string; name: string; code: string };

/** "Pune (District), Haveli (Taluka)": the assigned areas by level, then name. */
function areasLabel(areas: MapMarker['areas']): string {
  return [...areas]
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level) || a.name.localeCompare(b.name))
    .map((a) => `${a.name} (${LEVEL_LABEL[a.level] ?? a.level})`)
    .join(', ');
}

/**
 * Distributor Location Map (DA12, Admin Panel §8.5): a pin per Distributor that has map coordinates, coloured by role
 * (tier; legend) and labelled with its farmer count. Filters: role (tiers:list), account status, location of any level
 * (locations:list; a Distributor matches when one of its assigned areas is in, under or contains it). The popup shows
 * the business, owner, role, mobile, statuses, farmers, assigned areas and View Profile (the Distributors list searched
 * by the Distributor ID).
 */
export function DistributorMapPage() {
  const { can } = useCan();
  const [tierId, setTierId] = useState('');
  const [status, setStatus] = useState('');
  const [locationId, setLocationId] = useState('');
  const [locationKey, setLocationKey] = useState(0);
  const tiers = useAsync(() => tiersApi.list(), [], can('tiers:list'));
  const map = useAsync(
    () =>
      distributorsApi.map({
        ...(tierId ? { tierId } : {}),
        ...(status ? { status } : {}),
        ...(locationId ? { locationId } : {}),
      }),
    [tierId, status, locationId],
  );
  const markers = useMemo(() => map.data?.markers ?? [], [map.data]);
  const center = useMemo<[number, number]>(() => {
    if (!markers.length) return INDIA;
    const lat = markers.reduce((s, m) => s + m.latitude, 0) / markers.length;
    const lng = markers.reduce((s, m) => s + m.longitude, 0) / markers.length;
    return [lat, lng];
  }, [markers]);

  /**
   * Tier → colour. With tiers:list the colours follow the tier list order (sortOrder, then name), so a tier keeps its
   * colour whatever the filters; otherwise the tiers on the map, by code.
   */
  const { colorOf, legend } = useMemo(() => {
    const ordered: TierKey[] = tiers.data
      ? [...tiers.data].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
      : [...new Map(markers.map((m) => [m.tier.id, m.tier])).values()].sort((a, b) => a.code.localeCompare(b.code));
    // A tier on the map but missing from the list (e.g. inactive) still gets a colour after the listed ones.
    for (const m of markers) if (!ordered.some((t) => t.id === m.tier.id)) ordered.push(m.tier);
    const index = new Map(ordered.map((t, i) => [t.id, i]));
    const colorOf = (id: string) => PALETTE[(index.get(id) ?? 0) % PALETTE.length]!;
    const onMap = new Set(markers.map((m) => m.tier.id));
    return { colorOf, legend: ordered.filter((t) => onMap.has(t.id) || t.id === tierId) };
  }, [tiers.data, markers, tierId]);

  const filtered = !!(tierId || status || locationId);
  return (
    <>
      <PageHeader
        title="Distributor map"
        description="Where Distributors are, from the map pin on their profile. Set the pin in Distributors → Edit. Each pin shows the Distributor's farmer count."
      />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        {can('tiers:list') && (
          <Select
            searchable
            className="w-48"
            aria-label="Role"
            placeholder="All roles"
            options={(tiers.data ?? []).map((t) => ({ value: t.id, label: t.name }))}
            value={tierId}
            onChange={(e) => setTierId(e.target.value)}
          />
        )}
        <Select
          className="w-52"
          aria-label="Account status"
          placeholder="All account statuses"
          options={(Object.keys(ACCOUNT_STATUS_LABEL) as AccountStatus[]).map((s) => ({ value: s, label: ACCOUNT_STATUS_LABEL[s] }))}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        />
        <ResetFiltersButton
          active={filtered}
          onClick={() => {
            setTierId('');
            setStatus('');
            setLocationId('');
            setLocationKey((k) => k + 1);
          }}
        />
        <span className="ml-auto text-sm text-slate-600" role="status">
          {markers.length} on the map{map.data?.withoutPin ? ` · ${map.data.withoutPin} without a pin` : ''}
        </span>
      </div>
      {can('locations:list') && (
        <div className="mb-3">
          <LocationFilter key={locationKey} active={!!locationId} onChange={setLocationId} />
        </div>
      )}
      {legend.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-3 text-xs text-slate-600" aria-label="Legend">
          {legend.map((t) => (
            <li key={t.id} className="flex items-center gap-1.5">
              <span className="inline-block size-3 rounded-full ring-2 ring-white" style={{ background: colorOf(t.id) }} />
              {t.name}
            </li>
          ))}
          <li className="text-slate-500">Number on a pin = farmers</li>
        </ul>
      )}
      {map.error && <Alert tone="error">{String(map.error)}</Alert>}
      <div className="h-[calc(100vh-17rem)] min-h-96 overflow-hidden rounded-xl border border-slate-200">
        <MapContainer key={center.join()} center={center} zoom={markers.length ? 7 : 5} className="size-full" scrollWheelZoom>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          {markers.map((m) => (
            <CircleMarker
              key={m.id}
              center={[m.latitude, m.longitude]}
              radius={13}
              pathOptions={{ color: '#ffffff', weight: 2, fillColor: colorOf(m.tier.id), fillOpacity: 0.95 }}
            >
              <Tooltip
                permanent
                direction="center"
                className="m-0! border-0! bg-transparent! p-0! text-[11px]! font-semibold! text-white! shadow-none!"
              >
                {m.farmerCount}
              </Tooltip>
              <Popup>
                <div className="min-w-52 space-y-1 text-sm">
                  <p className="font-semibold text-slate-900">{m.businessName}</p>
                  <p className="text-slate-700">
                    {m.ownerName} · <span className="font-mono text-xs">{m.code}</span>
                  </p>
                  <p className="text-slate-700">Role: {m.tier.name}</p>
                  <p>
                    Mobile:{' '}
                    <a href={`tel:+91${m.mobile}`} className="text-brand-700 underline">
                      {m.mobile}
                    </a>
                  </p>
                  <p className="text-slate-700">
                    Account: {ACCOUNT_STATUS_LABEL[m.accountStatus] ?? m.accountStatus} · Verification:{' '}
                    {VERIFICATION_LABEL[m.verificationStatus] ?? m.verificationStatus}
                  </p>
                  <p className="text-slate-700">Farmers: {m.farmerCount}</p>
                  <p className="text-slate-700">Assigned areas: {m.areas.length ? areasLabel(m.areas) : 'None'}</p>
                  <Link
                    to={`/profiles/distributors?search=${encodeURIComponent(m.code)}`}
                    className="inline-block font-medium text-brand-700 underline"
                  >
                    View Profile
                  </Link>
                </div>
              </Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
    </>
  );
}
