import { Link } from 'react-router';
import type { Departures, Station, Trip } from '../lib/api';
import { count, showDate } from '../lib/format';
import type { Live } from '../lib/useLive';
import { seatsAddress } from '../search/search-url';
import { Notice } from '../ui/controls';
import { City } from '../ui/page';
import { Flap, FlapText } from './Flap';

const ROWS = 7;
const GRID = 'grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[8rem_minmax(0,12rem)_minmax(0,1fr)_11rem] sm:gap-x-6 lg:grid-cols-[8rem_minmax(0,15rem)_minmax(0,1fr)_11rem]';

type Props = { live: Pick<Live<Departures>, 'data' | 'error'>; from: string; stations: Station[]; passengers: number };

/** The board in the station hall: the next trains to leave. Each row leads to the seats of that train. */
export function NextTrains({ live: { data, error }, from, stations, passengers }: Props) {
  const cities = stations.map((row) => row.city.toLocaleUpperCase('tr'));

  return (
    <section aria-labelledby="next-trains" className="mx-auto max-w-6xl px-4 pt-8 pb-14 sm:px-8 sm:pt-10">
      <h2 id="next-trains" tabIndex={-1} className="mb-5 font-sign text-3xl font-semibold sm:text-4xl">
        Next trains from <City>{from}</City>
      </h2>
      {error && !data && <Notice>The timetable can’t be reached right now. Trying again…</Notice>}
      {data?.departures.length === 0 && <p className="text-lg">No trains are planned from this station.</p>}
      <div aria-hidden="true" className={`${GRID} pb-2 font-sign text-base text-white/65`}>
        <span>Leaves</span>
        <span>To</span>
        <span className="hidden sm:block">Train</span>
        <span>Arrives</span>
      </div>
      <ol>
        {(data?.departures ?? Array<null>(ROWS).fill(null)).map((trip, row) => (
          // The row keeps its place and its flaps turn, as on a real board.
          <li key={row} className="border-t border-white/12">
            <BoardRow trip={trip} today={data?.today ?? ''} cities={cities} passengers={passengers} delay={row * 70} />
          </li>
        ))}
      </ol>
      {data && (
        <p className="border-t border-white/12 pt-4 text-white/70">
          Choose a train to see its free seats for {count(passengers, 'passenger')}.
          {error && ' The board can’t be refreshed right now, so it may be out of date.'}
        </p>
      )}
    </section>
  );
}

type RowProps = { trip: Trip | null; today: string; cities: string[]; passengers: number; delay: number };

function BoardRow({ trip, today, cities, passengers, delay }: RowProps) {
  const flaps = (
    <>
      <span>
        <FlapText text={trip?.departure.time ?? '  :  '} spoken={trip ? `Leaves ${trip.departure.time}` : ''} delay={delay} />
        {trip && trip.departure.date !== today && (
          <span className="mt-1 block text-base text-white/65">{showDate(trip.departure.date)}</span>
        )}
      </span>
      <span className="min-w-0">
        <span className="sr-only">, to {trip?.to.city}, </span>
        <span aria-hidden="true" lang="tr" className="block">
          <Flap text={trip?.to.city.toLocaleUpperCase('tr') ?? ''} others={cities} delay={delay + 160} className="flap-word" />
        </span>
        <span className="mt-1 block truncate text-base text-white/65 sm:hidden">{trip && `${trip.train.code} ${trip.train.name}`}</span>
      </span>
      <span className="hidden truncate pt-1 text-xl font-medium text-white/80 sm:block">
        {trip && `${trip.train.code} ${trip.train.name}`}
      </span>
      <span className="text-right sm:text-left">
        <FlapText text={trip?.arrival.time ?? '  :  '} spoken={trip ? `, arrives ${trip.arrival.time}` : ''} delay={delay + 280} />
        {trip && trip.dayOffset > 0 && (
          <span className="mt-1 block text-base text-safety sm:mt-0 sm:ml-3 sm:inline">+{count(trip.dayOffset, 'day')}</span>
        )}
      </span>
    </>
  );
  const look = `${GRID} py-3 font-sign text-2xl leading-none font-semibold sm:text-3xl`;
  if (!trip) return <div className={look}>{flaps}</div>;
  return (
    <Link to={seatsAddress([trip.id], passengers)} className={`${look} hover:bg-white/8`}>
      {flaps}
    </Link>
  );
}
