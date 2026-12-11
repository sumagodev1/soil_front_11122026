import { useMemo } from 'react';
import { Link } from 'react-router';
import { CircleMarker, MapContainer, Popup, TileLayer, Tooltip } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { distributorsApi } from '@/api/profiles.api';
import { Alert } from '@/components/common/Alert';
import { Spinner } from '@/components/common/Spinner';
import { useAsync } from '@/hooks/useAsync';
import { dashboardLink, WidgetCard } from './dashboardParts';

const INDIA: [number, number] = [20.5937, 78.9629];
/** Marker colours by role (tier code order on the map), as the Distributor Map page. */
const PALETTE = ['#1d4ed8', '#15803d', '#b45309', '#7c3aed', '#be123c', '#0f766e', '#4d7c0f', '#c2410c', '#334155', '#a21caf'];

/**
 * Small Distributor map (DA01): a pin per Distributor with a map pin, labelled with its farmer count, filtered like the
 * view (Role, location). Popup: business name, role, farmers. "Open map" → the full Distributor Map. The caller renders
 * it only with distributors:list.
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
  const colorOf = useMemo(() => {
    const codes = [...new Set(markers.map((m) => m.tier.code))].sort();
    return (code: string) => PALETTE[Math.max(0, codes.indexOf(code)) % PALETTE.length]!;
  }, [markers]);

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
                  className="m-0! border-0! bg-transparent! p-0! text-[10px]! font-semibold! text-white! shadow-none!"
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
      <Link to="/profiles/distributor-map" className="mt-3 inline-block text-xs font-medium text-brand-700 hover:underline">
        Open map
      </Link>
    </WidgetCard>
  );
}
