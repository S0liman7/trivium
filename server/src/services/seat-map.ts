import type { SeatClass, SeatPosition } from '@prisma/client';
import type { Context } from '../context.ts';
import { seatPrice } from '../domain/pricing.ts';
import { getTrip, presentTrip } from './trips.ts';
import type { TripSummary } from './trips.ts';

/** `selected` is held by the person asking; `held` is held by someone else. */
export type SeatState = 'available' | 'selected' | 'held' | 'booked';

export type SeatOnMap = {
  id: string; // 2-4A
  row: number;
  letter: string;
  position: SeatPosition;
  state: SeatState;
  /** When your own hold runs out. Only on `selected` seats. */
  holdExpiresAt?: string;
};

export type SeatMap = {
  tripId: number;
  trip: TripSummary;
  /** Lets the browser count down correctly even when its own clock is wrong. */
  serverTime: string;
  carriages: { number: number; seatClass: SeatClass; priceKurus: number; seats: SeatOnMap[] }[];
};

export async function getSeatMap(ctx: Context, tripId: number, userId?: number): Promise<SeatMap> {
  const now = ctx.now();
  const trip = await getTrip(ctx.prisma, tripId);
  const [seats, claims] = await Promise.all([
    ctx.prisma.seat.findMany({ where: { trainId: trip.trainId }, orderBy: [{ row: 'asc' }, { letter: 'asc' }] }),
    ctx.prisma.seatClaim.findMany({ where: { tripId } }),
  ]);
  const claimBySeat = new Map(claims.map((claim) => [claim.seatId, claim]));

  const stateOf = (seatId: string): Pick<SeatOnMap, 'state' | 'holdExpiresAt'> => {
    const claim = claimBySeat.get(seatId);
    if (!claim) return { state: 'available' };
    if (claim.state === 'BOOKED') return { state: 'booked' };
    if (!claim.holdExpiresAt || claim.holdExpiresAt <= now) return { state: 'available' };
    if (claim.userId !== userId) return { state: 'held' };
    return { state: 'selected', holdExpiresAt: claim.holdExpiresAt.toISOString() };
  };

  return {
    tripId,
    trip: presentTrip(trip, now),
    serverTime: now.toISOString(),
    carriages: trip.train.carriages.map((carriage) => ({
      number: carriage.number,
      seatClass: carriage.seatClass,
      priceKurus: seatPrice(trip.basePriceKurus, carriage.seatClass),
      seats: seats
        .filter((seat) => seat.carriageId === carriage.id)
        .map(({ id, row, letter, position }) => ({ id, row, letter, position, ...stateOf(id) })),
    })),
  };
}
