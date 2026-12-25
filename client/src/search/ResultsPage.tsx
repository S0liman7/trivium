import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import type { Offer, SearchAnswer, Timetable, Trip, TripsOnDay } from '../lib/api';
import { addDays, count, showDate } from '../lib/format';
import { useLive } from '../lib/useLive';
import { Button, ButtonLink, Notice, TEXT_BUTTON } from '../ui/controls';
import { Loading, PageHeading, RouteHeading, TrainName } from '../ui/page';
import { arrangeTrips } from './arrange-trips';
import { FirstSearch } from './FirstSearch';
import { DaySteps, FilterBar } from './ResultsControls';
import { SearchForm } from './SearchForm';
import { NO_FILTERS, readFilters, readId, readSearch, resultsAddress, seatsAddress } from './search-url';
import type { Filters, Search } from './search-url';
import { TripBoard } from './TripBoard';

export function Component() {
  const [params] = useSearchParams();
  const search = readSearch(params);
  const live = useLive<Timetable>('/stations');

  if (live.data && search) return <Results search={search} timetable={live.data} />;
  return (
    <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-10">
      <PageHeading title="Search for a train" className="mb-8" />
      {search ? <Loading /> : <FirstSearch live={live} />}
    </main>
  );
}

function Results({ search, timetable }: { search: Search; timetable: Timetable }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [changing, setChanging] = useState(false);
  const filters = readFilters(params);
  const { data, error } = useLive<SearchAnswer>(tripsUrl(search), 30);

  // On a return journey, the train there is chosen first and stays in the address as `out`.
  const outId = search.returnDate === null ? null : readId(params, 'out');
  const outbound = data?.outbound.trips.find((trip) => trip.id === outId) ?? null;
  const goingBack = data ? outbound !== null : outId !== null;
  const leg = goingBack
    ? { from: search.to, to: search.from, date: search.returnDate!, earliest: search.date }
    : { from: search.from, to: search.to, date: search.date, earliest: timetable.today };
  const heading = search.returnDate === null ? 'Choose your train' : goingBack ? 'Choose your train back' : 'Choose your train there';

  const cityOf = (code: string) => timetable.stations.find((station) => station.code === code)?.city ?? code;
  const show = (next: Filters, out = outId) =>
    navigate(resultsAddress(search, next, out), { replace: true, preventScrollReset: true });

  /** The same search on another day of the leg being chosen. */
  const onDay = (date: string) => {
    const next = goingBack
      ? { ...search, returnDate: date }
      : { ...search, date, returnDate: search.returnDate && search.returnDate < date ? date : search.returnDate };
    return { date, to: resultsAddress(next, filters, goingBack ? outId : null) };
  };
  const possible = (date: string) => (date >= leg.earliest && date <= timetable.lastDate ? onDay(date) : null);

  const addressFor = (trip: Offer) => {
    if (search.returnDate !== null && !goingBack) return resultsAddress(search, filters, trip.id);
    return seatsAddress(outbound ? [outbound.id, trip.id] : [trip.id], search.passengers, filters.seatClass);
  };

  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-4 pt-6 pb-7 sm:px-8 sm:pt-10 sm:pb-9">
        <RouteHeading key={String(goingBack)} from={cityOf(leg.from)} to={cityOf(leg.to)} />
        <div className="mt-3 flex flex-wrap items-center gap-x-5">
          <p className="text-lg">
            {showDate(search.date)}
            {search.returnDate && `, back on ${showDate(search.returnDate)}`}, {count(search.passengers, 'passenger')}
          </p>
          <button type="button" aria-expanded={changing} onClick={() => setChanging(!changing)} className={TEXT_BUTTON}>
            {changing ? 'Keep this search' : 'Change search'}
          </button>
        </div>
        {changing && (
          <div className="mt-6 border-t-2 border-ink pt-6">
            <SearchForm key={resultsAddress(search)} timetable={timetable} start={search} onSubmit={() => setChanging(false)} />
          </div>
        )}
      </div>
      <div className="platform-edge" aria-hidden="true" />

      <div className="on-board flex-1 bg-board text-lamp">
        <div className="mx-auto max-w-6xl px-4 pt-7 pb-14 sm:px-8 sm:pt-9">
          {outbound && <ChosenOutbound trip={outbound} onChange={() => show(filters, null)} />}
          <div className="mb-6 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
            <div>
              <h2 className="font-sign text-3xl font-semibold sm:text-4xl">{heading}</h2>
              <p className="mt-1 text-lg text-white/75">{showDate(leg.date)}</p>
            </div>
            <DaySteps earlier={possible(addDays(leg.date, -1))} later={possible(addDays(leg.date, 1))} />
          </div>
          <FilterBar filters={filters} onChange={(next) => show(next)} />
          {error && !data ? (
            <Notice>{error.message}</Notice>
          ) : (
            <Trips day={(goingBack ? data?.inbound : data?.outbound) ?? null} filters={filters} today={timetable.today} onDay={onDay} onClear={() => show({ ...NO_FILTERS, sort: filters.sort })}>
              {(trips) => (
                <TripBoard
                  trips={trips}
                  passengers={search.passengers}
                  seatClass={filters.seatClass}
                  notBefore={outbound?.arrivalAt ?? null}
                  action={search.returnDate !== null && !goingBack ? 'Choose this train' : 'Choose seats'}
                  addressFor={addressFor}
                  here={resultsAddress(search, filters, outId)}
                />
              )}
            </Trips>
          )}
        </div>
      </div>
    </main>
  );
}

const tripsUrl = ({ from, to, date, returnDate, passengers }: Search) =>
  `/trips?${new URLSearchParams({ from, to, date, ...(returnDate && { returnDate }), passengers: String(passengers) })}`;

function ChosenOutbound({ trip, onChange }: { trip: Trip; onChange: () => void }) {
  return (
    <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-l-[6px] border-safety pl-4">
      <p className="text-lg">
        <span className="text-white/75">There: </span>
        {showDate(trip.departure.date)}, {trip.departure.time} to {trip.arrival.time}
        {trip.dayOffset > 0 && <span className="text-safety"> +{count(trip.dayOffset, 'day')}</span>}, <TrainName train={trip.train} />
      </p>
      <button type="button" onClick={onChange} className={TEXT_BUTTON}>
        Change
      </button>
    </div>
  );
}

type TripsProps = {
  day: TripsOnDay | null;
  filters: Filters;
  today: string;
  onDay: (date: string) => { to: string };
  onClear: () => void;
  children: (trips: Offer[] | null) => React.ReactNode;
};

/** The board, or what to do when there is nothing to put on it. */
function Trips({ day, filters, today, onDay, onClear, children }: TripsProps) {
  const trips = day && arrangeTrips(day.trips, filters);
  if (!day || !trips || trips.length > 0) return children(trips);
  if (day.trips.length > 0) {
    return (
      <div className="border-t border-white/12 pt-6 text-lg">
        <p>No train on this day matches your filters.</p>
        <Button onClick={onClear} className="mt-4">
          Clear filters
        </Button>
      </div>
    );
  }
  return (
    <div className="border-t border-white/12 pt-6 text-lg">
      <p>{day.date === today ? 'There are no more trains today.' : `There are no trains on ${showDate(day.date)}.`}</p>
      {day.nextDate && (
        <ButtonLink look="main" to={onDay(day.nextDate).to} className="mt-4">
          Next train: {showDate(day.nextDate)}
        </ButtonLink>
      )}
    </div>
  );
}
