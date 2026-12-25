import type { ReactNode } from 'react';
import type { HeldSeat, Trip } from '../lib/api';
import { CLASS_SHORT, count, money, showDate } from '../lib/format';
import { ArrowIcon } from '../ui/icons';
import { City, TrainName } from '../ui/page';
import { useFlow } from './flow';
import { HoldTimer } from './HoldTimer';

function TripLine({ trip, className = '' }: { trip: Trip; className?: string }) {
  return (
    <p className={className}>
      <span className="flex flex-wrap items-center gap-x-2 font-sign text-2xl leading-tight font-semibold">
        <City>{trip.from.city}</City>
        <ArrowIcon className="size-5" />
        <span className="sr-only">to</span>
        <City>{trip.to.city}</City>
      </span>
      <span className="block text-lg opacity-85">
        {showDate(trip.departure.date)}, {trip.departure.time} to {trip.arrival.time}
        {trip.dayOffset > 0 && <strong className="font-semibold"> +{count(trip.dayOffset, 'day')}</strong>}, <TrainName train={trip.train} />
      </span>
    </p>
  );
}

/** What is chosen so far and what it costs. All prices come from the server. */
export function Summary({ names, children }: { names?: string[]; children?: ReactNode }) {
  const { legs, holds, expiresAt } = useFlow();
  const seatInfo = (tripId: number, seat: string): HeldSeat | undefined =>
    holds.data?.legs.find((leg) => leg.trip.id === tripId)?.seats.find((held) => held.seatId === seat);

  return (
    <section aria-labelledby="summary" className="on-board rounded-sm bg-board p-5 text-lamp">
      <div className="mb-4 flex min-h-9 items-center justify-between gap-4">
        <h2 id="summary" className="font-sign text-2xl font-semibold">
          Your booking
        </h2>
        {/* On a phone the timer is at the top of the page or in the bar at the bottom. */}
        {expiresAt && (
          <div className="hidden items-center gap-2.5 lg:flex">
            <span aria-hidden="true" className="text-white/75">
              On hold for
            </span>
            <HoldTimer />
          </div>
        )}
      </div>
      {legs.map((leg) => (
        <div key={leg.tripId} className="border-t border-white/15 py-4">
          {leg.trip && <TripLine trip={leg.trip} />}
          <ul className="mt-2 text-lg">
            {leg.seats.map((seat, i) => {
              const info = seat ? seatInfo(leg.tripId, seat) : undefined;
              return (
                <li key={i} className="flex items-baseline justify-between gap-3 py-0.5">
                  <span className="min-w-0 truncate">
                    {names?.[i] ?? (leg.seats.length === 1 ? 'Your seat' : `Passenger ${i + 1}`)}
                  </span>
                  <span className="shrink-0">
                    {seat ? (
                      <>
                        <strong className="font-semibold">{seat}</strong> {info && <span className="text-white/75">{CLASS_SHORT[info.seatClass]}</span>}{' '}
                        <span className="inline-block min-w-16 text-right">{info ? money(info.priceKurus) : '…'}</span>
                      </>
                    ) : (
                      <span className="text-white/75">No seat yet</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
      <p className="flex items-baseline justify-between border-t-2 border-white/40 pt-3 text-xl font-semibold">
        <span>Total</span>
        <span className="font-sign text-3xl">{money(holds.data?.totalKurus ?? 0)}</span>
      </p>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}
