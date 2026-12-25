import { showDate } from '../lib/format';
import { ButtonLink } from '../ui/controls';
import { TIMES_OF_DAY } from './arrange-trips';
import type { Filters } from './search-url';

type Option<K extends keyof Filters> = [value: Filters[K], label: string];
const CLASSES: Option<'seatClass'>[] = [['any', 'Both classes'], ['STANDARD', 'Standard'], ['FIRST', 'First']];
const TIMES = Object.entries(TIMES_OF_DAY).map(([value, { label }]) => [value, label]) as Option<'time'>[];
const SORTS: Option<'sort'>[] = [['departure', 'Departure'], ['price', 'Lowest price'], ['duration', 'Travel time']];

export function FilterBar({ filters, onChange }: { filters: Filters; onChange: (filters: Filters) => void }) {
  return (
    <div role="group" aria-label="Filter and sort" className="mb-7 grid grid-cols-2 gap-3 sm:flex sm:gap-4">
      <Choice label="Class" value={filters.seatClass} options={CLASSES} onChange={(seatClass) => onChange({ ...filters, seatClass })} />
      <Choice label="Leaves" value={filters.time} options={TIMES} onChange={(time) => onChange({ ...filters, time })} />
      <Choice label="Sort by" value={filters.sort} options={SORTS} onChange={(sort) => onChange({ ...filters, sort })} className="col-span-2" />
    </div>
  );
}

type ChoiceProps<T extends string> = {
  label: string;
  value: T;
  options: [value: T, label: string][];
  onChange: (value: T) => void;
  className?: string;
};

function Choice<T extends string>({ label, value, options, onChange, className = '' }: ChoiceProps<T>) {
  return (
    <label className={`block text-white/75 ${className}`}>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="select-arrow mt-1 block h-12 w-full cursor-pointer rounded-sm border-2 border-white/45 bg-board pr-9 pl-3 text-lg text-lamp hover:border-lamp sm:w-44"
      >
        {options.map(([option, text]) => (
          <option key={option} value={option}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** One day earlier or later. A day that cannot be chosen has no button. */
export function DaySteps({ earlier, later }: { earlier: { date: string; to: string } | null; later: { date: string; to: string } | null }) {
  return (
    <nav aria-label="Other days" className="flex gap-2">
      {[earlier, later].map(
        (day) =>
          day && (
            <ButtonLink key={day.date} to={day.to} preventScrollReset className="px-4 text-base!">
              <span className="sr-only">{day === earlier ? 'Day before: ' : 'Day after: '}</span>
              {showDate(day.date)}
            </ButtonLink>
          ),
      )}
    </nav>
  );
}
