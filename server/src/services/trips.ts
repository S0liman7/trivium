import type { Prisma, SeatClass, Station } from '@prisma/client';
import type { Context } from '../context.ts';
import { seatPrice } from '../domain/pricing.ts';
import { seatCount } from '../domain/seat-layout.ts';
import { badRequest, notFound } from '../lib/errors.ts';
import type { Db } from '../lib/prisma.ts';
import { dayOffset, minutesBetween, stationDay, toStation } from '../lib/time.ts';

export const tripInclude = {
  route: { include: { from: true, to: true } },
  train: { include: { carriages: { orderBy: { number: 'asc' } } } },
} satisfies Prisma.TripInclude;

export type TripRow = Prisma.TripGetPayload<{ include: typeof tripInclude }>;

/** A station the way every page shows it. The place on the map is null until an administrator adds it. */
export const presentStation = ({ code, name, city, latitude, longitude }: Station) => ({ code, name, city, latitude, longitude });

/** A trip the way every page shows it. */
export type TripSummary = ReturnType<typeof presentTrip>;

export function presentTrip(trip: TripRow, now: Date) {
  return {
    id: trip.id,
    from: presentStation(trip.route.from),
    to: presentStation(trip.route.to),
    /** With the class of each carriage, from the front of the train to the back. */
    train: { code: trip.train.code, name: trip.train.name, carriages: trip.train.carriages.map((carriage) => carriage.seatClass) },
    departureAt: trip.departureAt.toISOString(),
    arrivalAt: trip.arrivalAt.toISOString(),
    departure: toStation(trip.departureAt),
    arrival: toStation(trip.arrivalAt),
    /** 1 means the train arrives the next day ("+1 day"). */
    dayOffset: dayOffset(trip.departureAt, trip.arrivalAt),
    durationMinutes: minutesBetween(trip.departureAt, trip.arrivalAt),
    distanceKm: trip.route.distanceKm,
    departed: trip.departureAt <= now,
  };
}

/** A hold counts only until it runs out, even if its row has not been cleaned up yet. */
export function activeClaims(now: Date): Prisma.SeatClaimWhereInput {
  return { OR: [{ state: 'BOOKED' }, { state: 'HELD', holdExpiresAt: { gt: now } }] };
}

export type ClassAvailability = { seatClass: SeatClass; priceKurus: number; seats: number; available: number };
export type TripOffer = TripSummary & { classes: ClassAvailability[] };

/** Adds price and free seats per class to each trip. */
export async function withAvailability(db: Db, trips: TripRow[], now: Date): Promise<TripOffer[]> {
  const taken = await db.seatClaim.groupBy({
    by: ['tripId', 'seatClass'],
    where: { tripId: { in: trips.map((trip) => trip.id) }, ...activeClaims(now) },
    _count: true,
  });
  return trips.map((trip) => ({
    ...presentTrip(trip, now),
    classes: (['STANDARD', 'FIRST'] as const).flatMap((seatClass) => {
      const carriages = trip.train.carriages.filter((carriage) => carriage.seatClass === seatClass).length;
      if (carriages === 0) return [];
      const seats = carriages * seatCount(seatClass);
      const used = taken.find((row) => row.tripId === trip.id && row.seatClass === seatClass)?._count ?? 0;
      return [{ seatClass, priceKurus: seatPrice(trip.basePriceKurus, seatClass), seats, available: seats - used }];
    }),
  }));
}

export async function getTrip(db: Db, tripId: number): Promise<TripRow> {
  const trip = await db.trip.findUnique({ where: { id: tripId }, include: tripInclude });
  if (!trip) throw notFound('This trip does not exist.');
  return trip;
}

export type SearchResult = {
  date: string;
  trips: TripOffer[];
  /** The next day with a train, when the chosen day has none left. */
  nextDate: string | null;
};

async function tripsOnDay(ctx: Context, from: string, to: string, date: string): Promise<SearchResult> {
  const now = ctx.now();
  const { start, end } = stationDay(date);
  const route = { from: { code: from }, to: { code: to } };
  const rows = await ctx.prisma.trip.findMany({
    where: { route, departureAt: { gte: start, lt: end, gt: now } },
    include: tripInclude,
    orderBy: { departureAt: 'asc' },
  });
  if (rows.length > 0) return { date, trips: await withAvailability(ctx.prisma, rows, now), nextDate: null };
  const next = await ctx.prisma.trip.findFirst({
    where: { route, departureAt: { gt: end > now ? end : now } },
    orderBy: { departureAt: 'asc' },
  });
  return { date, trips: [], nextDate: next ? toStation(next.departureAt).date : null };
}

export type SearchInput = { from: string; to: string; date: string; returnDate?: string | undefined };

export async function searchTrips(ctx: Context, input: SearchInput) {
  const { from, to, date, returnDate } = input;
  if (from === to) throw badRequest('Choose two different stations.', { to: 'Choose a different station.' });
  if (returnDate && returnDate < date) {
    throw badRequest('The return date is before the departure date.', { returnDate: 'Choose the same day or later.' });
  }
  const known = await ctx.prisma.station.count({ where: { code: { in: [from, to] } } });
  if (known !== 2) throw notFound('We do not know one of these stations.');
  return {
    outbound: await tripsOnDay(ctx, from, to, date),
    inbound: returnDate ? await tripsOnDay(ctx, to, from, returnDate) : null,
  };
}

/** The next trains to leave, for the departure boards. */
export async function nextDepartures(ctx: Context, stationCode: string | undefined, limit: number) {
  const now = ctx.now();
  const rows = await ctx.prisma.trip.findMany({
    where: { departureAt: { gt: now }, ...(stationCode ? { route: { from: { code: stationCode } } } : {}) },
    include: tripInclude,
    orderBy: { departureAt: 'asc' },
    take: limit,
  });
  return rows.map((row) => presentTrip(row, now));
}

/** The last day in the timetable, so the calendar on the website knows where to stop. */
export async function lastTimetableDate(ctx: Context): Promise<string> {
  const { _max } = await ctx.prisma.trip.aggregate({ _max: { departureAt: true } });
  const now = ctx.now();
  return toStation(_max.departureAt && _max.departureAt > now ? _max.departureAt : now).date;
}

/** İzmir comes before Konya. SQLite would put it after Z. */
export const byCity = (a: Station, b: Station) => a.city.localeCompare(b.city, 'tr') || a.name.localeCompare(b.name, 'tr');

/** Every station, with the stations it has a direct train to. */
export async function listStations(ctx: Context) {
  const stations = await ctx.prisma.station.findMany({
    include: { routesFrom: { include: { to: true } } },
  });
  return stations
    .sort(byCity)
    .map((station) => ({
      ...presentStation(station),
      destinations: station.routesFrom.map((route) => route.to.code).sort(),
    }));
}
