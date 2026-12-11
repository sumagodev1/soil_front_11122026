import type { FormEvent } from 'react';
import type { ReportOptions, ReportTypeInfo } from '@/api/reports.api';
import { Button } from '@/components/common/Button';
import { badRange, DateRange } from '@/pages/schedules/scheduleParts';
import { END_BEFORE_START_MESSAGE, FilterField, type FieldErrors, type FilterValues } from './reportParts';

/**
 * The filter card of a report: its date range (when the report has one; required ranges start on the current IST
 * month) and its filters rendered by kind, with View Report / Reset. Field messages (client checks or the server's
 * 422) show under the matching field.
 */
export function ReportFilters({
  info,
  values,
  errors,
  onChange,
  options,
  optionsError,
  parties,
  canLocations,
  locationKey,
  onView,
  onReset,
  viewing,
}: {
  info: ReportTypeInfo;
  values: FilterValues;
  errors: FieldErrors;
  onChange: (key: string, value: string, label?: string) => void;
  options: ReportOptions | null;
  optionsError: string | null;
  /** Names chosen in the Officer / Distributor pickers, by filter key. */
  parties: Record<string, string>;
  canLocations: boolean;
  locationKey: number;
  onView: () => void;
  onReset: () => void;
  viewing: boolean;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onView();
  };
  const rawDateError = errors.from ?? errors.to;
  // An inverted pair is already flagged by DateRange itself.
  const dateError = rawDateError === END_BEFORE_START_MESSAGE && badRange(values.from, values.to) ? undefined : rawDateError;

  return (
    <form
      className="mb-4 space-y-4 rounded-xl bg-white p-4 ring-1 ring-slate-200 print:hidden"
      onSubmit={submit}
      noValidate
      aria-label="Report filters"
    >
      {info.date && (
        <div>
          <DateRange label={info.date.label} from={values.from} to={values.to} onChange={(key, value) => onChange(key, value)} />
          <p className="mt-1 text-xs text-slate-500">
            {info.date.required ? 'A date range is required.' : 'Optional: leave empty for all dates.'}
            {info.maxRangeMonths ? ` At most ${info.maxRangeMonths} month${info.maxRangeMonths === 1 ? '' : 's'}.` : ''}
          </p>
          {dateError && (
            <p className="mt-1 text-xs text-red-600" role="alert">
              {dateError}
            </p>
          )}
        </div>
      )}
      {!info.date && <p className="text-xs text-slate-500">This report shows the current position (no date range).</p>}
      {info.filters.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {info.filters.map((def) => (
            <FilterField
              key={def.key}
              def={def}
              value={values[def.key] ?? ''}
              onChange={(value, label) => onChange(def.key, value, label)}
              options={options}
              error={errors[def.key]}
              partyLabel={parties[def.key]}
              canLocations={canLocations}
              locationKey={locationKey}
            />
          ))}
        </div>
      )}
      {optionsError && <p className="text-xs text-red-600">Some filter choices could not be loaded: {optionsError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={viewing}>
          View Report
        </Button>
        <Button type="button" variant="secondary" onClick={onReset}>
          Reset
        </Button>
      </div>
    </form>
  );
}
