import { locationsApi, type Location, type LocationLevel, type LocationOption } from '@/api/locations.api';
import { useAsync } from '@/hooks/useAsync';

/**
 * Cascading parent pickers for the location masters (State → Division → District → Taluka),
 * shared by the level master pages and the flat "All locations" view.
 */

/** The levels that get their own master screen, and the levels that can sit above them. */
export type MasterLevel = Exclude<LocationLevel, 'STATE'>;
export type ParentLevel = Exclude<LocationLevel, 'VILLAGE'>;

export const PARENTS: Record<MasterLevel, ParentLevel[]> = {
  DIVISION: ['STATE'],
  DISTRICT: ['STATE', 'DIVISION'],
  TALUKA: ['STATE', 'DIVISION', 'DISTRICT'],
  VILLAGE: ['STATE', 'DIVISION', 'DISTRICT', 'TALUKA'],
};

export const PLURAL: Record<LocationLevel, string> = {
  STATE: 'States',
  DIVISION: 'Divisions',
  DISTRICT: 'Districts',
  TALUKA: 'Talukas',
  VILLAGE: 'Villages',
};

/** URL filter key of each parent level. */
export const FILTER_KEY: Record<ParentLevel, string> = {
  STATE: 'stateId',
  DIVISION: 'divisionId',
  DISTRICT: 'districtId',
  TALUKA: 'talukaId',
};

/** Chosen parent per level ('' / missing = none). */
export type Chain = Partial<Record<ParentLevel, string>>;

/** Division is the only optional parent: a District may sit directly under its State. */
export const isRequired = (l: ParentLevel) => l !== 'DIVISION';
export const deepest = (chain: Chain, parents: ParentLevel[]) =>
  [...parents].reverse().reduce<string>((found, l) => found || chain[l] || '', '');
/** Clear every level below `level` after choosing it. */
export const pick = (chain: Chain, parents: ParentLevel[], level: ParentLevel, id: string): Chain => {
  const i = parents.indexOf(level);
  const next: Chain = { ...chain, [level]: id };
  for (const l of parents.slice(i + 1)) next[l] = '';
  return next;
};
export const pathName = (l: Location, level: LocationLevel) => l.path?.find((p) => p.level === level)?.name;

/** Districts of a Division, or — with no Division — those directly under the State (plus, with `all`, those of its Divisions). */
async function districtOptions(stateId: string, divisionId: string, all: boolean): Promise<LocationOption[]> {
  if (divisionId) return locationsApi.options(divisionId, 'DISTRICT');
  const direct = await locationsApi.options(stateId, 'DISTRICT');
  if (!all) return direct;
  const divisions = await locationsApi.options(stateId, 'DIVISION');
  const nested = await Promise.all(divisions.map((d) => locationsApi.options(d.id, 'DISTRICT')));
  return [...direct, ...nested.flat()].sort((a, b) => a.name.localeCompare(b.name));
}

/** Active options for each parent select, reloaded as the chain above changes. */
export function useChainOptions(chain: Chain, parents: ParentLevel[], enabled: boolean, allDistricts: boolean) {
  const has = (l: ParentLevel) => enabled && parents.includes(l);
  const state = chain.STATE ?? '';
  const division = chain.DIVISION ?? '';
  const district = chain.DISTRICT ?? '';
  const none = () => Promise.resolve<LocationOption[]>([]);
  const states = useAsync(() => locationsApi.options('root', 'STATE'), [], has('STATE'));
  const divisions = useAsync(() => (state ? locationsApi.options(state, 'DIVISION') : none()), [state], has('DIVISION'));
  const districts = useAsync(
    () => (state ? districtOptions(state, division, allDistricts) : none()),
    [state, division, allDistricts],
    has('DISTRICT'),
  );
  const talukas = useAsync(() => (district ? locationsApi.options(district, 'TALUKA') : none()), [district], has('TALUKA'));
  const error = states.error ?? divisions.error ?? districts.error ?? talukas.error;
  return {
    options: {
      STATE: states.data ?? [],
      DIVISION: state ? (divisions.data ?? []) : [],
      DISTRICT: state ? (districts.data ?? []) : [],
      TALUKA: district ? (talukas.data ?? []) : [],
    } as Record<ParentLevel, LocationOption[]>,
    error,
  };
}

/** A select is usable once the level above it (ignoring the optional Division) is chosen. */
export function upperChosen(chain: Chain, parents: ParentLevel[], level: ParentLevel) {
  const above = parents.slice(0, parents.indexOf(level)).filter(isRequired);
  return above.every((l) => !!chain[l]);
}
