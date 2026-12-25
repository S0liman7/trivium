import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import type { CarriageOnMap, SeatClass, SeatMap, Station, Trip } from '../lib/api';
import { CLASS_NAME, count, money, showDate } from '../lib/format';
import { useLive } from '../lib/useLive';
import { graphics } from '../lib/view3d';
import { seatsAddress } from '../search/search-url';
import { fetchEarly } from '../train3d/files';
import { CatchBroken } from '../ui/CatchBroken';
import { ButtonLink, TEXT_BUTTON } from '../ui/controls';
import { City, TrainName } from '../ui/page';
import { carriageList } from './along';
import type { Stop } from './along';

/** Made for these until the real train is known. */
const USUAL: SeatClass[] = ['FIRST', 'STANDARD', 'STANDARD', 'STANDARD'];

const savesData = () => (navigator as { connection?: { saveData?: boolean } }).connection?.saveData ?? false;

type Props = { station: Station | null; departures: Trip[] | null; passengers: number };

/**
 * The next train pulls in, and scrolling walks along it. The signs on the way are normal page text, so
 * without 3D they simply stand next to each other.
 */
export function Walk({ station, departures, passengers }: Props) {
  const next = departures?.[0] ?? null;
  const { data: map } = useLive<SeatMap>(next && `/trips/${next.id}/seats`, 30);
  const [is3D, setIs3D] = useState(() => graphics() === 'good' && !savesData());
  const walk = useRef<HTMLDivElement>(null);

  const carriages = map?.carriages ?? null;
  const classes = carriages?.map((carriage) => carriage.seatClass).join() ?? USUAL.join();
  const stops = useMemo(() => {
    const order = classes.split(',') as SeatClass[];
    const inside = (['FIRST', 'STANDARD'] as const).map((seatClass) => order.indexOf(seatClass)).filter((index) => index >= 0);
    return [{ at: 'front' }, ...inside.map((index) => ({ at: 'carriage', index }) as const), { at: 'seat', index: inside.at(-1) ?? 0 }] satisfies Stop[];
  }, [classes]);

  if (departures && !next) return null; // the board below says that no trains are planned
  return (
    <div ref={walk} className="walk" data-flat={!is3D}>
      {is3D && (
        <Stage walk={walk} station={station} departures={departures ?? []} classes={classes} carriages={carriages} stops={stops} onBroken={() => setIs3D(false)} />
      )}
      <div className="walk-stops">
        {stops.map((stop) =>
          stop.at === 'seat' && !is3D ? null : (
            <section key={`${stop.at} ${stop.at === 'front' ? '' : stop.index}`} className="walk-stop">
              <div className="enamel-sign">
                {stop.at === 'front' ? (
                  <NextTrain trip={next} passengers={passengers} />
                ) : stop.at === 'carriage' ? (
                  <ClassFacts seatClass={classes.split(',')[stop.index] as SeatClass} carriages={carriages} />
                ) : (
                  <Sign title="The view from your seat">
                    <p>Choose a seat in the 3D train, then look around from it before you pay.</p>
                    {next && (
                      <ButtonLink look="main" to={seatsAddress([next.id], passengers)} className="mt-4 w-full">
                        Look inside this train
                      </ButtonLink>
                    )}
                  </Sign>
                )}
              </div>
            </section>
          ),
        )}
      </div>
    </div>
  );
}

const Sign = ({ title, children }: { title: ReactNode; children: ReactNode }) => (
  <>
    <h2 className="font-sign text-3xl leading-tight font-semibold sm:text-4xl">{title}</h2>
    <div className="mt-2 text-lg leading-snug">{children}</div>
  </>
);

function NextTrain({ trip, passengers }: { trip: Trip | null; passengers: number }) {
  if (!trip) return <Sign title="The next train">Looking it up…</Sign>;
  return (
    <Sign
      title={
        <>
          {trip.departure.time} to <City>{trip.to.city}</City>
        </>
      }
    >
      <p>
        The next train from <City>{trip.from.city}</City>, {showDate(trip.departure.date)}. <TrainName train={trip.train} /> arrives at {trip.arrival.time}
        {trip.dayOffset > 0 && <strong className="font-semibold"> +{count(trip.dayOffset, 'day')}</strong>}.
      </p>
      <ButtonLink look="main" to={seatsAddress([trip.id], passengers)} className="mt-4 w-full">
        Choose seats
      </ButtonLink>
      {/* Past the 3D train, for those who are in a hurry. Only the link scrolls, so Back returns to here. */}
      <Link to="#next-trains" onClick={() => document.getElementById('next-trains')?.focus({ preventScroll: true })} className={`${TEXT_BUTTON} mt-2`}>
        <span>
          More trains from <City>{trip.from.city}</City>
        </span>
      </Link>
    </Sign>
  );
}

/** How the seats are placed, facing the front of the train. The same as in the models. */
const ROWS: Record<SeatClass, string> = {
  FIRST: 'one on the left of the aisle and two on the right',
  STANDARD: 'two on each side of the aisle',
};

function ClassFacts({ seatClass, carriages }: { seatClass: SeatClass; carriages: CarriageOnMap[] | null }) {
  const same = carriages?.filter((carriage) => carriage.seatClass === seatClass) ?? [];
  const [one] = same;
  const free = same.flatMap((carriage) => carriage.seats).filter((seat) => seat.state === 'available').length;
  return (
    <Sign title={CLASS_NAME[seatClass]}>
      {one ? (
        <>
          <p>
            {carriageList(same.map((carriage) => carriage.number))} {same.length > 1 ? 'have' : 'has'} {one.seats.length} seats{same.length > 1 && ' each'}, {ROWS[seatClass]}.
          </p>
          <p className="mt-2 font-semibold">
            {free > 0 ? `${count(free, 'seat')} free on this train, ${money(one.priceKurus)} each` : 'All taken on this train'}
          </p>
        </>
      ) : (
        <p>The seats are {ROWS[seatClass]}.</p>
      )}
    </Sign>
  );
}

type StageProps = Omit<Parameters<typeof import('./Walk3D').default>[0], 'ready' | 'onReady'>;

/** The 3D part. It waits until the page has nothing else to do, so the search form always comes first. */
function Stage(props: StageProps) {
  const [Walk3D] = useState(() => lazy(() => (fetchEarly(), import('./Walk3D'))));
  const [isIdle, setIsIdle] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!('requestIdleCallback' in window)) {
      const timer = setTimeout(() => setIsIdle(true), 300);
      return () => clearTimeout(timer);
    }
    const waiting = requestIdleCallback(() => setIsIdle(true), { timeout: 2500 });
    return () => cancelIdleCallback(waiting);
  }, []);
  return (
    <div aria-hidden="true" className="walk-stage" data-ready={ready}>
      {isIdle && (
        <CatchBroken onBroken={props.onBroken}>
          <Suspense fallback={null}>
            <Walk3D {...props} ready={ready} onReady={() => setReady(true)} />
          </Suspense>
        </CatchBroken>
      )}
    </div>
  );
}
