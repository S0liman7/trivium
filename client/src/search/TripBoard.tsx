import { Link } from 'react-router';
import { FlapText } from '../board/Flap';
import type { ClassOffer, Offer } from '../lib/api';
import { CLASS_SHORT, count, duration, money } from '../lib/format';
import type { TripLinkState } from '../trip/TripPage';
import { ButtonLink, TEXT_BUTTON } from '../ui/controls';
import { ArrowIcon } from '../ui/icons';
import { TrainName } from '../ui/page';
import { freeSeats } from './arrange-trips';
import { tripAddress } from './search-url';
import type { Filters } from './search-url';

type Props = {
  /** Null while loading: the board shows empty flaps, which then turn to the trains. */
  trips: Offer[] | null;
  passengers: number;
  seatClass: Filters['seatClass'];
  /** For the way back: when the train there arrives. Earlier trains cannot be chosen. */
  notBefore: string | null;
  action: string;
  addressFor: (trip: Offer) => string;
  /** The address of these results, for the way back from the page of a trip. */
  here: string;
};

const GRID = 'grid grid-cols-2 items-center gap-x-4 gap-y-3 lg:grid-cols-[22.5rem_minmax(0,1fr)_8rem_8rem_11rem] lg:gap-x-6';

export function TripBoard({ trips, passengers, seatClass, notBefore, action, addressFor, here }: Props) {
  return (
    <ol>
      {(trips ?? [null, null]).map((trip, row) => (
        // The row keeps its place and its flaps turn, as on a real board. Sorting shows it best.
        <li key={row} className={`${GRID} border-t border-white/12 py-5 lg:py-4`}>
          <TripTimes trip={trip} delay={row * 90} />
          <div className="col-span-2 -mt-1 flex flex-wrap items-center gap-x-4 text-lg lg:col-span-1 lg:mt-0">
            {trip && (
              <>
                <p className="text-white/75">
                  <span className="whitespace-nowrap">{duration(trip.durationMinutes)},</span> <TrainName train={trip.train} />
                </p>
                <Link to={tripAddress(trip.id, passengers)} state={{ back: here, next: addressFor(trip), action } satisfies TripLinkState} className={TEXT_BUTTON}>
                  <span>
                    Details<span className="sr-only"> of the {trip.departure.time} train</span>
                  </span>
                </Link>
              </>
            )}
          </div>
          {(['STANDARD', 'FIRST'] as const).map((name, i) => (
            <ClassPrice
              key={name}
              seatClass={name}
              offer={trip?.classes.find((offer) => offer.seatClass === name) ?? null}
              loading={!trip}
              muted={seatClass !== 'any' && seatClass !== name}
              delay={row * 90 + 260 + i * 120}
            />
          ))}
          <div className="col-span-2 lg:col-span-1">
            {trip && <Choose trip={trip} passengers={passengers} seatClass={seatClass} notBefore={notBefore} action={action} to={addressFor(trip)} />}
          </div>
        </li>
      ))}
    </ol>
  );
}

function TripTimes({ trip, delay }: { trip: Offer | null; delay: number }) {
  return (
    <div className="col-span-2 flex items-center gap-2.5 font-sign text-[2rem] leading-none font-semibold sm:gap-3 sm:text-4xl lg:col-span-1">
      <FlapText text={trip?.departure.time ?? '  :  '} spoken={trip ? `Leaves ${trip.departure.time},` : ''} delay={delay} />
      <ArrowIcon className="size-6 text-white/65" />
      <FlapText text={trip?.arrival.time ?? '  :  '} spoken={trip ? `arrives ${trip.arrival.time}` : ''} delay={delay + 160} />
      {trip && trip.dayOffset > 0 && <span className="text-lg whitespace-nowrap text-safety">+{count(trip.dayOffset, 'day')}</span>}
    </div>
  );
}

type ClassProps = { seatClass: ClassOffer['seatClass']; offer: ClassOffer | null; loading: boolean; muted: boolean; delay: number };

function ClassPrice({ seatClass, offer, loading, muted, delay }: ClassProps) {
  if (!offer && !loading) return <div />;
  const free = offer?.available ?? 0;
  return (
    <div className={muted ? 'opacity-45' : ''}>
      <p className="text-white/75">{CLASS_SHORT[seatClass]}</p>
      <FlapText
        text={offer ? money(offer.priceKurus) : '₺    '}
        delay={delay}
        className="font-sign text-2xl leading-tight font-semibold"
      />
      <p className="text-base text-white/75">
        {offer && (free === 0 ? 'Full' : free <= 5 ? `Only ${free} left` : `${free} seats free`)}
      </p>
    </div>
  );
}

type ChooseProps = Pick<Props, 'passengers' | 'seatClass' | 'notBefore' | 'action'> & { trip: Offer; to: string };

function Choose({ trip, passengers, seatClass, notBefore, action, to }: ChooseProps) {
  if (notBefore && trip.departureAt <= notBefore) return <p className="text-lg text-white/75">Leaves before you arrive</p>;
  if (freeSeats(trip, seatClass) < passengers) return <p className="text-lg text-white/75">Not enough free seats</p>;
  return (
    <ButtonLink look="main" to={to} className="w-full">
      {action}
      <span className="sr-only"> on the {trip.departure.time} train</span>
    </ButtonLink>
  );
}
