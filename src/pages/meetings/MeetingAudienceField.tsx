import { useEffect, useState } from 'react';
import { AlertTriangle, Users } from 'lucide-react';
import { toApiError } from '@/api/errors';
import type { LocationLevel } from '@/api/locations.api';
import {
  meetingsApi,
  type MeetingApp,
  type MeetingAudience,
  type MeetingAudienceOptions,
  type MeetingAudiencePreview,
  type MeetingAudienceRefs,
  type MeetingCandidate,
} from '@/api/meetings.api';
import type { AreaRef } from '@/api/profiles.api';
import { Checkbox } from '@/components/common/Checkbox';
import { Select } from '@/components/common/Select';
import { cn } from '@/lib/cn';
import { REQUIRED_MARK } from '@/lib/requiredMark';
import { AreaListPicker } from '@/pages/profiles/ProfileParts';
import { MeetingCandidatePicker } from './MeetingCandidatePicker';
import { countOf, MEETING_APP_NOUN } from './meetingParts';

type Mode = MeetingAudience['mode'];

/** The audience as the form edits it (names kept for the chips; ids are sent). */
export interface AudienceDraft {
  mode: Mode;
  /** Area level whose cascade adds locations. */
  level: LocationLevel;
  locations: AreaRef[];
  tierIds: string[];
  cropIds: string[];
  profiles: MeetingCandidate[];
}

const FILTER_LEVELS: Record<MeetingApp, LocationLevel[]> = {
  FARMER: ['DISTRICT', 'TALUKA', 'VILLAGE'],
  DISTRIBUTOR: ['DIVISION', 'DISTRICT', 'TALUKA', 'VILLAGE'],
};
const LEVEL_NAME: Partial<Record<LocationLevel, string>> = {
  DIVISION: 'Division',
  DISTRICT: 'District',
  TALUKA: 'Taluka (Block)',
  VILLAGE: 'Village',
};
const PREVIEW_DEBOUNCE_MS = 300;

export const emptyAudience = (app: MeetingApp): AudienceDraft => ({
  mode: 'ALL',
  level: FILTER_LEVELS[app][0]!,
  locations: [],
  tierIds: [],
  cropIds: [],
  profiles: [],
});

/** The draft of a stored audience (edit form), with the names from `refs`. */
export function audienceDraftOf(app: MeetingApp, audience: MeetingAudience, refs: MeetingAudienceRefs | null | undefined): AudienceDraft {
  const base = emptyAudience(app);
  if (audience.mode === 'FILTERED') {
    const locations = audience.locationIds.map(
      (id) => refs?.locations.find((l) => l.id === id) ?? { id, name: 'Chosen area', code: null, level: base.level },
    );
    const level = locations[0] && FILTER_LEVELS[app].includes(locations[0].level) ? locations[0].level : base.level;
    return { ...base, mode: 'FILTERED', level, locations, tierIds: [...audience.tierIds], cropIds: [...(audience.cropIds ?? [])] };
  }
  if (audience.mode === 'SELECTED') return { ...base, mode: 'SELECTED', profiles: [...(refs?.profiles ?? [])] };
  return base;
}

/** What is sent: tiers only for distributors, crops only for farmers. */
export function toAudience(app: MeetingApp, d: AudienceDraft): MeetingAudience {
  if (d.mode === 'ALL') return { mode: 'ALL' };
  if (d.mode === 'SELECTED') return { mode: 'SELECTED', profileIds: d.profiles.map((p) => p.id) };
  return {
    mode: 'FILTERED',
    locationIds: d.locations.map((l) => l.id),
    tierIds: app === 'DISTRIBUTOR' ? d.tierIds : [],
    cropIds: app === 'FARMER' ? d.cropIds : [],
  };
}

/** Client check that mirrors the server (the 0-match check is left to the server). */
export function audienceError(app: MeetingApp, d: AudienceDraft): string | null {
  const a = toAudience(app, d);
  if (a.mode === 'FILTERED' && !a.locationIds.length && !a.tierIds.length && !a.cropIds.length) return 'Choose at least one filter.';
  if (a.mode === 'SELECTED' && !a.profileIds.length) return `Choose at least one ${MEETING_APP_NOUN[app].one}.`;
  return null;
}

/** "120 farmers · 96 with app login", plus the over-capacity warning. */
export function AudiencePreviewLine({ app, preview }: { app: MeetingApp; preview: MeetingAudiencePreview }) {
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-2 text-sm text-slate-700">
        <Users className="size-4 text-brand-600" aria-hidden />
        <span>
          <strong>{countOf(app, preview.matched)}</strong> · {preview.reachable} with app login
        </span>
      </p>
      {preview.overCapacity && (
        <p className="flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 ring-1 ring-amber-200 ring-inset">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          More than the Zoom limit of {preview.maxParticipants} participants including the host. You will be asked to confirm.
        </p>
      )}
    </div>
  );
}

/**
 * Group meeting audience: All / Filtered / Selected. Farmers are filtered by locations AND crops, distributors by
 * roles AND locations; Selected picks named people. Shows the live audience size (POST /meetings/audience-preview,
 * 300 ms after the last change) with the over-capacity warning.
 */
export function MeetingAudienceField({
  app,
  value,
  onChange,
  options,
  refs,
  error,
}: {
  app: MeetingApp;
  value: AudienceDraft;
  onChange(next: AudienceDraft): void;
  /** Crops (farmers) / roles (distributors) to filter by; null while loading. */
  options: MeetingAudienceOptions | null;
  /** Names of the stored audience (edit), so a crop or role that is no longer active still shows. */
  refs?: MeetingAudienceRefs | null;
  error?: string;
}) {
  const noun = MEETING_APP_NOUN[app];
  const set = (patch: Partial<AudienceDraft>) => onChange({ ...value, ...patch });
  const audience = toAudience(app, value);
  const complete = !audienceError(app, value);
  const key = JSON.stringify([app, audience]);

  const [preview, setPreview] = useState<MeetingAudiencePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState(false);

  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!complete) return;
    let stale = false;
    setPreviewing(true);
    const t = setTimeout(() => {
      meetingsApi
        .previewAudience(app, audience)
        .then((p) => !stale && setPreview(p))
        .catch((err) => !stale && setPreviewError(toApiError(err).message))
        .finally(() => !stale && setPreviewing(false));
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      stale = true;
      clearTimeout(t);
    };
    // `key` stands for the audience.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, complete]);

  const merge = (list: { id: string; name: string }[] | undefined, extra: { id: string; name: string }[] | undefined) => {
    const out = [...(list ?? [])];
    for (const e of extra ?? []) if (!out.some((o) => o.id === e.id)) out.push({ id: e.id, name: `${e.name} (inactive)` });
    return out;
  };
  const crops = merge(options?.crops, refs?.crops);
  const tiers = merge(options?.tiers, refs?.tiers);
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

  const modes: { value: Mode; label: string }[] = [
    { value: 'ALL', label: `All ${noun.many}` },
    { value: 'FILTERED', label: 'Filtered' },
    { value: 'SELECTED', label: `Selected ${noun.many}` },
  ];

  return (
    <div className="space-y-3">
      <div>
        <p className={cn('mb-1.5 text-sm font-medium text-slate-700', REQUIRED_MARK)}>Audience</p>
        <div className="flex flex-wrap gap-1 rounded-xl bg-brand-50 p-1" role="group" aria-label="Audience">
          {modes.map((m) => (
            <button
              key={m.value}
              type="button"
              aria-pressed={value.mode === m.value}
              onClick={() => set({ mode: m.value })}
              className={cn(
                'rounded-lg px-3 py-1.5 text-sm',
                value.mode === m.value ? 'bg-accent-100 font-semibold text-accent-700' : 'text-slate-600 hover:bg-white',
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {value.mode === 'FILTERED' && (
        <div className="space-y-3 rounded-xl border border-slate-200 p-3">
          {app === 'DISTRIBUTOR' && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700">Roles</legend>
              {!options ? (
                <p className="text-sm text-slate-500">Loading roles…</p>
              ) : !tiers.length ? (
                <p className="text-sm text-slate-500">No active roles.</p>
              ) : (
                <div className="flex flex-wrap gap-4">
                  {tiers.map((t) => (
                    <Checkbox
                      key={t.id}
                      label={t.name}
                      checked={value.tierIds.includes(t.id)}
                      onChange={(e) => set({ tierIds: toggle(value.tierIds, t.id, e.target.checked) })}
                    />
                  ))}
                </div>
              )}
            </fieldset>
          )}
          <Select
            label="Area level"
            options={FILTER_LEVELS[app].map((l) => ({ value: l, label: LEVEL_NAME[l]! }))}
            value={value.level}
            onChange={(e) => set({ level: e.target.value as LocationLevel })}
          />
          <AreaListPicker
            label="Locations"
            level={value.level}
            value={value.locations}
            onChange={(locations) => set({ locations })}
            hint={app === 'FARMER' ? 'Farmers whose village is in any of these areas.' : 'Distributors whose areas overlap any of these.'}
          />
          {app === 'FARMER' && (
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium text-slate-700">Crops</legend>
              {!options ? (
                <p className="text-sm text-slate-500">Loading crops…</p>
              ) : !crops.length ? (
                <p className="text-sm text-slate-500">No active crops.</p>
              ) : (
                <div className="flex max-h-40 flex-wrap gap-x-4 gap-y-2 overflow-y-auto">
                  {crops.map((c) => (
                    <Checkbox
                      key={c.id}
                      label={c.name}
                      checked={value.cropIds.includes(c.id)}
                      onChange={(e) => set({ cropIds: toggle(value.cropIds, c.id, e.target.checked) })}
                    />
                  ))}
                </div>
              )}
              <p className="mt-1 text-xs text-slate-500">Farmers with an active plantation of any of these crops.</p>
            </fieldset>
          )}
          <p className="text-xs text-slate-500">Every chosen filter must match.</p>
        </div>
      )}

      {value.mode === 'SELECTED' && (
        <MeetingCandidatePicker
          multiple
          required
          app={app}
          label={`Choose ${noun.many}`}
          value={value.profiles}
          onChange={(profiles) => set({ profiles })}
        />
      )}

      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}

      <div aria-live="polite" className="min-h-6">
        {preview ? (
          <AudiencePreviewLine app={app} preview={preview} />
        ) : previewError ? (
          <p className="text-sm text-red-600">{previewError}</p>
        ) : previewing ? (
          <p className="text-sm text-slate-500">Counting the audience…</p>
        ) : (
          <p className="text-sm text-slate-500">The audience size appears here.</p>
        )}
      </div>
    </div>
  );
}
