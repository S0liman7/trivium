import type { SeatClaim } from '@prisma/client';
import type { Context } from '../context.ts';
import { seatPrice } from '../domain/pricing.ts';
import { AppError, conflict, notFound } from '../lib/errors.ts';
import type { SeatOnTrip } from '../lib/errors.ts';
import { isUniqueViolation } from '../lib/prisma.ts';
import { MINUTE_MS } from '../lib/time.ts';
import { getSeatMap } from './seat-map.ts';
import { getTrip, presentTrip, tripInclude } from './trips.ts';
import type { TripRow } from './trips.ts';

export const HOLD_MINUTES = 10;
export const MAX_SEATS_PER_TRIP = 6;

/** Thrown inside a transaction: undoes it, and becomes a message with a fresh seat map outside. */
export class SeatsNotFree extends Error {}

export function assertNotDeparted(trip: TripRow, now: Date): void {
  if (trip.departureAt <= now) throw conflict('TRIP_DEPARTED', 'This train has already left. Please choose another trip.');
}

/** The answer for someone who lost a seat: which seats, in plain words, plus the current seat map. */
export async function seatsNotFreeError(ctx: Context, userId: number, wanted: SeatOnTrip[]): Promise<AppError> {
  const tripIds = [...new Set(wanted.map((seat) => seat.tripId))];
  const seatMaps = await Promise.all(tripIds.map((tripId) => getSeatMap(ctx, tripId, userId)));
  const stateOf = ({ tripId, seatId }: SeatOnTrip) =>
    seatMaps
      .find((map) => map.tripId === tripId)
      ?.carriages.flatMap((carriage) => carriage.seats)
      .find((seat) => seat.id === seatId)?.state;

  const lost = wanted.filter((seat) => ['held', 'booked'].includes(stateOf(seat) ?? ''));
  const name = (seats: SeatOnTrip[]) => {
    const ids = seats.map((seat) => seat.seatId).join(', ');
    return seats.length === 1 ? `Seat ${ids}` : `Seats ${ids}`;
  };
  if (lost.length > 0) {
    const message = `${name(lost)} ${lost.length === 1 ? 'was' : 'were'} just taken by someone else. Please choose another seat.`;
    return conflict('SEAT_TAKEN', message, { seats: lost, seatMaps });
  }
  const expired = wanted.filter((seat) => stateOf(seat) === 'available');
  const message = `Your ${HOLD_MINUTES}-minute hold has run out. ${name(expired)} ${expired.length === 1 ? 'is' : 'are'} free again, so you can choose ${expired.length === 1 ? 'it' : 'them'} once more.`;
  return conflict('HOLD_EXPIRED', message, { seats: expired, seatMaps });
}

/**
 * Choosing a seat: it is yours for 10 minutes. Choosing it again changes nothing, so a hold cannot
 * be stretched by clicking. `replaces` is the seat to give up for it: that happens in the same
 * transaction, so whoever loses the race for the new seat still has the old one.
 */
export async function holdSeat(
  ctx: Context,
  userId: number,
  tripId: number,
  seatId: string,
  replaces?: string,
): Promise<SeatClaim> {
  const trip = await getTrip(ctx.prisma, tripId);
  assertNotDeparted(trip, ctx.now());
  const seat = await ctx.prisma.seat.findUnique({
    where: { trainId_id: { trainId: trip.trainId, id: seatId } },
    include: { carriage: true },
  });
  if (!seat) throw notFound(`There is no seat ${seatId} on this train.`);

  try {
    return await ctx.prisma.$transaction(async (tx) => {
      const now = ctx.now();
      // Start with a write: SQLite then locks the database for this transaction straight away, so
      // everything read below stays true until the end. This also releases holds that ran out.
      await tx.seatClaim.deleteMany({ where: { tripId, state: 'HELD', holdExpiresAt: { lte: now } } });

      const current = await tx.seatClaim.findUnique({ where: { tripId_seatId: { tripId, seatId } } });
      if (current && (current.userId !== userId || current.state !== 'HELD')) throw new SeatsNotFree();
      if (replaces && replaces !== seatId) {
        await tx.seatClaim.deleteMany({ where: { tripId, seatId: replaces, userId, state: 'HELD' } });
      }
      if (current) return current;

      const mine = await tx.seatClaim.count({ where: { tripId, userId, state: 'HELD' } });
      if (mine >= MAX_SEATS_PER_TRIP) {
        throw conflict('TOO_MANY_SEATS', `You can hold up to ${MAX_SEATS_PER_TRIP} seats on one trip.`);
      }
      return tx.seatClaim.create({
        data: {
          tripId,
          trainId: trip.trainId,
          seatId,
          seatClass: seat.carriage.seatClass,
          userId,
          state: 'HELD',
          priceKurus: seatPrice(trip.basePriceKurus, seat.carriage.seatClass),
          holdExpiresAt: new Date(now.getTime() + HOLD_MINUTES * MINUTE_MS),
        },
      });
    });
  } catch (error) {
    // The unique constraint has the last word if two claims still arrive together.
    if (error instanceof SeatsNotFree || isUniqueViolation(error)) {
      throw await seatsNotFreeError(ctx, userId, [{ tripId, seatId }]);
    }
    throw error;
  }
}

export async function releaseSeat(ctx: Context, userId: number, tripId: number, seatId: string): Promise<void> {
  await ctx.prisma.seatClaim.deleteMany({ where: { tripId, seatId, userId, state: 'HELD' } });
}

/** The seats someone is holding now, with the prices they were promised. */
export async function listHolds(ctx: Context, userId: number, tripIds?: number[]) {
  const now = ctx.now();
  const claims = await ctx.prisma.seatClaim.findMany({
    where: {
      userId,
      state: 'HELD',
      holdExpiresAt: { gt: now },
      trip: { departureAt: { gt: now } },
      ...(tripIds ? { tripId: { in: tripIds } } : {}),
    },
    include: { trip: { include: tripInclude } },
    orderBy: [{ trip: { departureAt: 'asc' } }, { id: 'asc' }],
  });
  const total = (rows: typeof claims) => rows.reduce((sum, claim) => sum + claim.priceKurus, 0);
  const legs = [...new Set(claims.map((claim) => claim.tripId))].map((tripId) => {
    const onTrip = claims.filter((claim) => claim.tripId === tripId);
    return {
      trip: presentTrip(onTrip[0]!.trip, now),
      seats: onTrip.map(({ seatId, seatClass, priceKurus, holdExpiresAt }) => ({
        seatId,
        seatClass,
        priceKurus,
        holdExpiresAt: holdExpiresAt!.toISOString(),
      })),
      totalKurus: total(onTrip),
    };
  });
  return { serverTime: now.toISOString(), legs, totalKurus: total(claims) };
}

/**
 * Housekeeping. Expired holds already count as free everywhere; this removes their rows.
 */
export async function removeExpiredHolds(ctx: Context): Promise<number> {
  const { count } = await ctx.prisma.seatClaim.deleteMany({
    where: { state: 'HELD', holdExpiresAt: { lte: ctx.now() } },
  });
  return count;
}
