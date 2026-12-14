import { useEffect, useRef, useState } from 'react';
import { toApiError } from '@/api/errors';
import { LEVEL_LABEL, locationsApi, type LocationOption } from '@/api/locations.api';
import { Badge } from '@/components/common/Badge';
import { Select } from '@/components/common/Select';

interface Step {
  options: LocationOption[];
  selected: string;
}

/**
 * Cascading State → District → Taluka → Village selects for a list filter: the deepest chosen
 * location is the filter (farmers in it or anywhere inside it), so a District, a Taluka or a Village
 * can be chosen. Remount (change `key`) to reset it. Needs locations:list (GET /locations/options):
 * render it only when the user holds that permission.
 */
export function LocationFilter({ active, onChange }: { active: boolean; onChange: (locationId: string) => void }) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [error, setError] = useState<string | null>(null);
  /** Bumped on every choice; a child-options response of an older choice is dropped. */
  const seq = useRef(0);

  useEffect(() => {
    let live = true;
    locationsApi
      .options('root')
      .then((o) => live && setSteps([{ options: o, selected: '' }]))
      .catch((e) => live && setError(toApiError(e).message));
    return () => {
      live = false;
      // Unmounted: drop any child-options response still in flight.
      seq.current++;
    };
  }, []);

  async function select(i: number, id: string) {
    const my = ++seq.current;
    const next = steps.slice(0, i + 1).map((s, j) => (j === i ? { ...s, selected: id } : s));
    setSteps(next);
    onChange(id || next[i - 1]?.selected || '');
    if (!id) return;
    const opt = steps[i]!.options.find((o) => o.id === id);
    if (!opt || opt.level === 'VILLAGE') return;
    try {
      const children = await locationsApi.options(id);
      if (my !== seq.current) return; // a newer choice superseded this one
      if (children.length) setSteps([...next, { options: children, selected: '' }]);
    } catch (e) {
      if (my === seq.current) setError(toApiError(e).message);
    }
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  const chosen = steps.some((s) => s.selected);
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Location">
      {steps.map((s, i) => {
        const levels = [...new Set(s.options.map((o) => LEVEL_LABEL[o.level]))].join(' / ') || 'Location';
        return (
          <Select
            searchable
            key={i}
            className="w-44"
            aria-label={levels}
            placeholder={`Any ${levels.toLowerCase()}`}
            options={s.options.map((o) => ({ value: o.id, label: o.name }))}
            value={s.selected}
            onChange={(e) => void select(i, e.target.value)}
          />
        );
      })}
      {active && !chosen && <Badge tone="brand">Location filter on</Badge>}
    </div>
  );
}
