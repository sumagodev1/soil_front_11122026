import { useMemo } from 'react';
import { Link } from 'react-router';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { distributorsApi } from '@/api/profiles.api';
import { CATEGORICAL, STATUS } from '@/components/charts/Charts';
import { Alert } from '@/components/common/Alert';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { dashboardLink, WidgetCard } from './dashboardParts';

const INDIA: [number, number] = [20.5937, 78.9629];

/**
 * Dark or white pin text, whichever has the higher WCAG contrast on the fill: above a relative luminance of ~0.179
 * black text out-contrasts white ((L + 0.05) / 0.05 > 1.05 / (L + 0.05)).
 */
function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! > 0.179 ? 'text-slate-900!' : 'text-white!';
}

/**
 * Small Distributor map (DA01): a pin per Distributor with a map pin, labelled with its farmer count, filtered like the
 * view (Role, location). Popup: business name, role, farmers. "Open map" → the full Distributor Map. The caller renders
 * it only with distributors:list. Pin colours: one categorical slot per role (chart kit order, roles sorted by code; a 9th
 * role onwards is grey), with a role legend (pin count per role) under the map.
 */
export function DistributorMapWidget({ tierId, locationId }: { tierId: string; locationId: string }) {
  const map = useAsync(
    () => distributorsApi.map({ ...(tierId ? { tierId } : {}), ...(locationId ? { locationId } : {}) }),
    [tierId, locationId],
  );
  const markers = useMemo(() => map.data?.markers ?? [], [map.data]);
  const center = useMemo<[number, number]>(() => {
    if (!markers.length) return INDIA;
    return [markers.reduce((s, m) => s + m.latitude, 0) / markers.length, markers.reduce((s, m) => s + m.longitude, 0) / markers.length];
  }, [markers]);
  /** Roles on the map (code order) with their colour and pin count. */
  const roles = useMemo(() => {
    const byCode = new Map<string, { code: string; name: string; pins: number }>();
    for (const m of markers) {
      const r = byCode.get(m.tier.code) ?? { code: m.tier.code, name: m.tier.name, pins: 0 };
      r.pins += 1;
      byCode.set(m.tier.code, r);
    }
    return [...byCode.values()]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((r, i) => ({ ...r, color: i < CATEGORICAL.length ? CATEGORICAL[i]! : STATUS.neutral }));
  }, [markers]);
  const colorOf = (code: string) => roles.find((r) => r.code === code)?.color ?? STATUS.neutral;

  return (
    <WidgetCard
      title="Distributor map"
      note={map.data?.withoutPin ? `${map.data.withoutPin} without a map pin` : 'Number on a pin = farmers'}
      to={dashboardLink('/profiles/distributor-map')}
    >
      {map.error ? (
        <Alert tone="error">{map.error}</Alert>
      ) : !map.data ? (
        <div className="flex h-72 items-center justify-center">
          <Spinner className="size-6" />
        </div>
      ) : markers.length === 0 ? (
        <p className="text-sm text-slate-500">No Distributors with a map pin.</p>
      ) : (
        <div className="h-72 overflow-hidden rounded-xl border border-slate-200">
          <MapContainer key={center.join()} center={center} zoom={6} className="size-full" scrollWheelZoom={false}>
            <TileLayer
              attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
              url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
            />
            {markers.map((m) => (
              <CircleMarker
                key={m.id}
                center={[m.latitude, m.longitude]}
                radius={11}
                pathOptions={{ color: '#ffffff', weight: 2, fillColor: colorOf(m.tier.code), fillOpacity: 0.95 }}
              >
                <Tooltip
                  permanent
                  direction="center"
                  className={`m-0! border-0! bg-transparent! p-0! text-[10px]! font-semibold! shadow-none! ${inkOn(colorOf(m.tier.code))}`}
                >
                  {m.farmerCount}
                </Tooltip>
                <Popup>
                  <div className="min-w-40 space-y-0.5 text-sm">
                    <p className="font-semibold text-slate-900">{m.businessName}</p>
                    <p className="text-slate-700">Role: {m.tier.name}</p>
                    <p className="text-slate-700">Farmers: {m.farmerCount}</p>
                  </div>
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>
      )}
      {roles.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs" aria-label="Map legend">
          {roles.map((r) => (
            <li key={r.code} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-full ring-2 ring-white" style={{ background: r.color }} aria-hidden />
              <span className="text-slate-600">{r.name}</span>
              <span className="font-semibold text-slate-900 tabular-nums">{r.pins}</span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/profiles/distributor-map" className="mt-3 inline-block text-xs font-medium text-brand-700 hover:underline">
        Open map
      </Link>
    </WidgetCard>
  );
}
