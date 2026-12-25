import type { Context } from '../context.ts';
import { tripBasePrice } from '../domain/pricing.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { isStillInUse } from '../lib/prisma.ts';
import { MINUTE_MS, minutesBetween, stationDay, toStation } from '../lib/time.ts';
import { activeClaims, getTrip, tripInclude, withAvailability } from './trips.ts';

/** Longer than any real trip. Mostly it catches a wrong date, which would block the train for weeks. */
export const LONGEST_TRIP_MINUTES = 48 * 60;

export type TripInput = {
  routeId: number;
  trainId: number;
  departureAt: Date;
  /** Left out: the route's usual travel time is used. */
  arrivalAt?: Date | undefined;
  /** Left out: worked out from the route's price, the day and the time. */
  basePriceKurus?: number | undefined;
};

/** One train cannot be on two trips at the same time. */
async function assertTrainIsFree(ctx: Context, trainId: number, from: Date, to: Date, ignoreTripId?: number) {
  const clash = await ctx.prisma.trip.findFirst({
    where: { trainId, departureAt: { lt: to }, arrivalAt: { gt: from }, ...(ignoreTripId ? { id: { not: ignoreTripId } } : {}) },
    include: { route: { include: { from: true, to: true } } },
  });
  if (!clash) return;
  const { date, time } = toStation(clash.departureAt);
  const trip = `${clash.route.from.city} to ${clash.route.to.city}, ${date} at ${time}`;
  throw conflict('TRAIN_BUSY', `This train is already on another trip then: ${trip}.`);
}

async function planTrip(ctx: Context, input: TripInput) {
  const [route, train] = await Promise.all([
    ctx.prisma.route.findUnique({ where: { id: input.routeId } }),
    ctx.prisma.train.findUnique({ where: { id: input.trainId } }),
  ]);
  if (!route) throw notFound('This route does not exist.');
  if (!train) throw notFound('This train does not exist.');
  const arrivalAt = input.arrivalAt ?? new Date(input.departureAt.getTime() + route.durationMinutes * MINUTE_MS);
  if (arrivalAt <= input.departureAt) {
    throw badRequest('The train must arrive after it leaves.', { arrivalAt: 'Choose a time after the departure.' });
  }
  if (minutesBetween(input.departureAt, arrivalAt) > LONGEST_TRIP_MINUTES) {
    throw badRequest('A trip can take up to 48 hours.', { arrivalAt: 'Choose a time within 48 hours of the departure.' });
  }
  return {
    routeId: route.id,
    trainId: train.id,
    departureAt: input.departureAt,
    arrivalAt,
    basePriceKurus: input.basePriceKurus ?? tripBasePrice(route.basePriceKurus, input.departureAt),
  };
}

/** Every trip of a day for the timetable, with the trains that are still on the way from the day before. */
export async function tripsOnTheWay(ctx: Context, date = toStation(ctx.now()).date) {
  const { start, end } = stationDay(date);
  const rows = await ctx.prisma.trip.findMany({
    where: {
      departureAt: { gt: new Date(start.getTime() - LONGEST_TRIP_MINUTES * MINUTE_MS), lt: end },
      OR: [{ departureAt: { gte: start } }, { arrivalAt: { gt: start } }],
    },
    include: tripInclude,
    orderBy: [{ departureAt: 'asc' }, { id: 'asc' }],
  });
  const offers = await withAvailability(ctx.prisma, rows, ctx.now());
  const trips = offers.map((offer, i) => {
    const { routeId, trainId, basePriceKurus } = rows[i]!;
    return { ...offer, routeId, trainId, basePriceKurus };
  });
  return { date, trips };
}

function assertInFuture(ctx: Context, departureAt: Date) {
  if (departureAt > ctx.now()) return;
  throw badRequest('Choose a departure in the future.', { departureAt: 'Choose a time in the future.' });
}

export async function createTrip(ctx: Context, input: TripInput) {
  assertInFuture(ctx, input.departureAt);
  const data = await planTrip(ctx, input);
  await assertTrainIsFree(ctx, data.trainId, data.departureAt, data.arrivalAt);
  return ctx.prisma.trip.create({ data });
}

/** Once seats are held or tickets sold, passengers rely on the train and the times: only the price can change. */
export async function updateTrip(ctx: Context, tripId: number, change: Partial<TripInput>) {
  const trip = await getTrip(ctx.prisma, tripId);
  if (trip.departureAt <= ctx.now()) throw conflict('TRIP_DEPARTED', 'This train has already left, so the trip cannot be changed.');
  const { basePriceKurus, ...journey } = change;
  if (Object.values(journey).every((value) => value === undefined)) {
    return ctx.prisma.trip.update({ where: { id: tripId }, data: basePriceKurus === undefined ? {} : { basePriceKurus } });
  }

  const [tickets, claims] = await Promise.all([
    ctx.prisma.ticket.count({ where: { tripId } }),
    ctx.prisma.seatClaim.count({ where: { tripId, ...activeClaims(ctx.now()) } }),
  ]);
  if (tickets + claims > 0) {
    throw conflict('STILL_IN_USE', 'People already hold or booked seats on this trip, so only its price can be changed.');
  }
  const departureAt = journey.departureAt ?? trip.departureAt;
  assertInFuture(ctx, departureAt);
  const sameLength = trip.arrivalAt.getTime() - trip.departureAt.getTime();
  const data = await planTrip(ctx, {
    routeId: journey.routeId ?? trip.routeId,
    trainId: journey.trainId ?? trip.trainId,
    departureAt,
    arrivalAt: journey.arrivalAt ?? (journey.routeId ? undefined : new Date(departureAt.getTime() + sameLength)),
    basePriceKurus: basePriceKurus ?? trip.basePriceKurus,
  });
  await assertTrainIsFree(ctx, data.trainId, data.departureAt, data.arrivalAt, tripId);
  // Holds that ran out may still have a row; they must not block a change of train.
  const [, updated] = await ctx.prisma.$transaction([
    ctx.prisma.seatClaim.deleteMany({ where: { tripId, state: 'HELD', holdExpiresAt: { lte: ctx.now() } } }),
    ctx.prisma.trip.update({ where: { id: tripId }, data }),
  ]);
  return updated;
}

/** Tickets keep their trip for good, also cancelled ones. */
export async function removeTrip(ctx: Context, tripId: number) {
  const holds = await ctx.prisma.seatClaim.count({ where: { tripId, state: 'HELD', ...activeClaims(ctx.now()) } });
  if (holds > 0) throw conflict('STILL_IN_USE', 'Somebody is choosing seats on this trip right now. Try again in 10 minutes.');
  try {
    await ctx.prisma.trip.delete({ where: { id: tripId } });
  } catch (error) {
    if (isStillInUse(error)) throw conflict('STILL_IN_USE', 'This trip has bookings, so it cannot be removed.');
    throw error;
  }
}
