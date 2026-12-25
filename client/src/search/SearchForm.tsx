import { useId, useState } from 'react';
import type { ComponentProps, FormEvent } from 'react';
import { useNavigate } from 'react-router';
import type { Station, Timetable } from '../lib/api';
import { addDays } from '../lib/format';
import { Button } from '../ui/controls';
import { MinusIcon, PlusIcon, SwapIcon } from '../ui/icons';
import { MAX_PASSENGERS, resultsAddress } from './search-url';
import type { Search } from './search-url';

type Props = {
  timetable: Timetable;
  start: Search;
  /** Told about every change, so the page around the form can follow along. */
  onChange?: (search: Search) => void;
  onSubmit?: () => void;
};

export function SearchForm({ timetable: { stations, today, lastDate }, start, onChange, onSubmit }: Props) {
  const navigate = useNavigate();
  const [search, setSearch] = useState(start);
  const isReturn = search.returnDate !== null;

  function change(part: Partial<Search>) {
    const next = { ...search, ...part };
    // Only stations with a direct train can be chosen, and nobody travels back before they leave.
    const destinations = stations.find((station) => station.code === next.from)?.destinations ?? [];
    if (!destinations.includes(next.to)) next.to = destinations[0] ?? '';
    if (next.returnDate !== null && next.returnDate < next.date) next.returnDate = next.date;
    setSearch(next);
    onChange?.(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit?.();
    navigate(resultsAddress(search));
  }

  const reachable = stations.find((station) => station.code === search.from)?.destinations ?? [];
  const later = addDays(search.date, 2);

  return (
    <form onSubmit={submit} className="grid gap-6">
      <fieldset className="flex w-fit rounded-sm border-2 border-ink">
        <legend className="sr-only">Kind of journey</legend>
        {[
          { label: 'One way', checked: !isReturn, returnDate: null },
          { label: 'Return', checked: isReturn, returnDate: later < lastDate ? later : lastDate },
        ].map(({ label, checked, returnDate }) => (
          <label
            key={label}
            className="flex min-h-11 cursor-pointer items-center px-5 text-lg font-medium has-checked:bg-ink has-checked:text-enamel has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-ink"
          >
            <input type="radio" name="kind" checked={checked} onChange={() => change({ returnDate })} className="sr-only" />
            {label}
          </label>
        ))}
      </fieldset>

      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-3 gap-y-4 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-x-6">
        <StationSelect label="From" value={search.from} stations={stations.filter((station) => station.destinations.length > 0)} onChange={(from) => change({ from })} />
        <button
          type="button"
          onClick={() => change({ from: search.to, to: search.from })}
          className="row-span-2 grid size-14 cursor-pointer place-items-center self-center rounded-full border-2 border-ink hover:bg-ink hover:text-enamel md:row-span-1 md:self-end"
        >
          <SwapIcon className="size-7 rotate-90 md:rotate-0" />
          <span className="sr-only">Swap the two stations</span>
        </button>
        <StationSelect
          label="To"
          value={search.to}
          stations={stations.filter((station) => reachable.includes(station.code))}
          onChange={(to) => change({ to })}
        />
      </div>

      <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
        <DateField label="Leaving on" value={search.date} min={today} max={lastDate} onChange={(date) => change({ date })} />
        {search.returnDate !== null && (
          <DateField label="Coming back on" value={search.returnDate} min={search.date} max={lastDate} onChange={(returnDate) => change({ returnDate })} />
        )}
        <Passengers value={search.passengers} onChange={(passengers) => change({ passengers })} />
        <Button type="submit" look="main" className="min-h-14 w-full px-8 text-xl sm:ml-auto sm:w-auto">
          Show trains
        </Button>
      </div>
    </form>
  );
}

type SelectProps = { label: string; value: string; stations: Station[]; onChange: (code: string) => void };

/** Station names as large as on the signs along the platform. */
function StationSelect({ label, value, stations, onChange }: SelectProps) {
  const id = useId();
  // The city says enough, unless it has more than one station.
  const isOnly = ({ city }: Station) => stations.filter((station) => station.city === city).length === 1;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="block font-medium text-steel">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="select-arrow block h-14 w-full cursor-pointer truncate border-b-4 border-ink bg-transparent pr-9 font-sign text-4xl font-semibold sm:h-16 sm:text-5xl"
      >
        {stations.map((station) => (
          <option key={station.code} value={station.code} lang="tr">
            {isOnly(station) ? station.city : station.name}
          </option>
        ))}
      </select>
    </div>
  );
}

type DateProps = Pick<ComponentProps<'input'>, 'min' | 'max'> & { label: string; value: string; onChange: (date: string) => void };

function DateField({ label, value, onChange, ...limits }: DateProps) {
  const id = useId();
  return (
    <div className="flex-1 basis-40 sm:flex-none">
      <label htmlFor={id} className="block font-medium text-steel">
        {label}
      </label>
      <input
        id={id}
        type="date"
        required
        value={value}
        // Clearing the field gives an empty value: keep the last date instead.
        onChange={(event) => event.target.value && onChange(event.target.value)}
        className="mt-1 block h-14 w-full rounded-sm border-2 border-ink bg-white px-3 text-lg sm:w-48"
        {...limits}
      />
    </div>
  );
}

function Passengers({ value, onChange }: { value: number; onChange: (amount: number) => void }) {
  const id = useId();
  const step = 'grid h-full w-14 cursor-pointer place-items-center hover:bg-ink hover:text-enamel disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent disabled:hover:text-ink';
  return (
    <div role="group" aria-labelledby={id} className="flex-1 basis-40 sm:flex-none">
      <span id={id} className="block font-medium text-steel">
        Passengers
      </span>
      <div className="mt-1 flex h-14 items-center justify-between rounded-sm border-2 border-ink bg-white">
        <button type="button" disabled={value <= 1} onClick={() => onChange(value - 1)} className={step}>
          <MinusIcon />
          <span className="sr-only">One passenger fewer</span>
        </button>
        <output className="w-10 text-center text-xl font-semibold">{value}</output>
        <button type="button" disabled={value >= MAX_PASSENGERS} onClick={() => onChange(value + 1)} className={step}>
          <PlusIcon />
          <span className="sr-only">One passenger more</span>
        </button>
      </div>
    </div>
  );
}
