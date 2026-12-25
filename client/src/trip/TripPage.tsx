import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { FlapText } from '../board/Flap';
import type { ClassOffer, Offer, Trip } from '../lib/api';
import { CLASS_NAME, count, duration, money, showDate } from '../lib/format';
import { useLive } from '../lib/useLive';
import { readPassengers, resultsAddress, seatsAddress } from '../search/search-url';
import { ButtonLink, Notice, TEXT_BUTTON } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { City, Loading, PageHeading, RouteHeading, TrainName } from '../ui/page';
import { RideStage } from './RideStage';

/** What the page before this one adds to the link, when this trip is one half of a return journey. */
export type TripLinkState = { back: string; next: string; action: string };

export function Component() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const came = useLocation().state as TripLinkState | null;
  const passengers = readPassengers(params);
  const { data, error } = useLive<{ trip: Offer }>(`/trips/${encodeURIComponent(id)}`, 30);

  if (!data) {
    return (
      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pt-8 pb-16 sm:px-8">
        {!error ? (
          <Loading />
        ) : error.isConnectionProblem ? (
          <Notice>{error.message}</Notice>
        ) : (
          <>
            <PageHeading title="We could not find this trip" />
            <ButtonLink look="main" to="/" className="mt-6">
              Search for a train
            </ButtonLink>
          </>
        )}
      </main>
    );
  }

  const { trip } = data;
  const sameDay = resultsAddress({ from: trip.from.code, to: trip.to.code, date: trip.departure.date, returnDate: null, passengers });
  return (
    <main id="main" className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-6xl px-4 pt-4 pb-2 sm:px-8 sm:pt-6">
        {!trip.departed && (
          <Link to={came?.back ?? sameDay} className={TEXT_BUTTON}>
            Other trains
          </Link>
        )}
        <RouteHeading from={trip.from.city} to={trip.to.city} />
        <p className="mt-3 text-lg">
          {showDate(trip.departure.date)}, <TrainName train={trip.train} />
        </p>
      </div>
      <RideStage trip={trip} />
      <div className="platform-edge" aria-hidden="true" />

      <div className="on-board flex-1 bg-board text-lamp">
        <div className="mx-auto grid max-w-6xl gap-x-16 gap-y-8 px-4 pt-8 pb-14 sm:px-8 sm:pt-10 lg:grid-cols-[auto_minmax(0,1fr)]">
          <Times trip={trip} />
          <section aria-label="Prices">
            <ul>
              {trip.classes.map((offer) => (
                <ClassRow key={offer.seatClass} offer={offer} />
              ))}
            </ul>
            <div className="border-t border-white/12 pt-5">
              <Next trip={trip} passengers={passengers} to={came?.next ?? seatsAddress([trip.id], passengers)} action={came?.action ?? 'Choose seats'} />
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

function Times({ trip }: { trip: Trip }) {
  return (
    <section aria-label="Times">
      <div className="flex items-start gap-2 sm:gap-6">
        <Stop label="Leaves" place={trip.from} moment={trip.departure} />
        <ArrowIcon className="mt-10 size-6 text-white/65 sm:mt-12 sm:size-9" />
        <Stop label="Arrives" place={trip.to} moment={trip.arrival} extra={trip.dayOffset > 0 ? `+${count(trip.dayOffset, 'day')}` : null} />
      </div>
      <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-2 text-lg">
        {[
          ['Travel time', duration(trip.durationMinutes)],
          ['Distance', `${trip.distanceKm} km`],
        ].map(([name, value]) => (
          <div key={name}>
            <dt className="text-white/75">{name}</dt>
            <dd className="font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type StopProps = { label: string; place: Trip['from']; moment: Trip['departure']; extra?: string | null };

function Stop({ label, place, moment, extra = null }: StopProps) {
  return (
    // As wide as the time, so a long name of a station breaks into lines.
    <div className="w-min">
      <p className="text-white/75">{label}</p>
      <p className="mt-1 font-sign text-[clamp(2.1rem,11.5vw,3rem)] leading-none font-semibold whitespace-nowrap sm:text-6xl">
        <FlapText text={moment.time} />
      </p>
      <p className="mt-3 font-sign text-2xl leading-tight font-semibold">
        <City>{place.city}</City>
      </p>
      {place.name !== place.city && (
        <p className="text-white/75">
          <City>{place.name}</City>
        </p>
      )}
      <p>
        <span className="whitespace-nowrap">{showDate(moment.date)}</span> {extra && <span className="whitespace-nowrap text-safety">{extra}</span>}
      </p>
    </div>
  );
}

function ClassRow({ offer }: { offer: ClassOffer }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 border-t border-white/12 py-4">
      <div>
        <h2 className="font-sign text-2xl font-semibold">{CLASS_NAME[offer.seatClass]}</h2>
        <p className="text-white/75">{offer.available > 0 ? `${offer.available} of ${count(offer.seats, 'seat')} free` : 'Full'}</p>
      </div>
      <FlapText text={money(offer.priceKurus)} className="font-sign text-3xl leading-tight font-semibold sm:text-4xl" />
    </li>
  );
}

function Next({ trip, passengers, to, action }: { trip: Offer; passengers: number; to: string; action: string }) {
  if (trip.departed) {
    return (
      <>
        <p className="text-lg">This train has left.</p>
        <ButtonLink to="/" className="mt-4">
          Search for a train
        </ButtonLink>
      </>
    );
  }
  const free = trip.classes.reduce((sum, offer) => sum + offer.available, 0);
  if (free < passengers) return <p className="text-lg">There are not enough free seats for {count(passengers, 'passenger')}.</p>;
  return (
    <ButtonLink look="main" to={to} className="w-full sm:w-auto sm:min-w-56">
      {action}
    </ButtonLink>
  );
}
