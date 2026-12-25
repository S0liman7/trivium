import type { Prisma } from '@prisma/client';
import { Router } from 'express';
import { z } from 'zod';
import type { Context } from '../context.ts';
import { badRequest, conflict, notFound } from '../lib/errors.ts';
import { idParam, parse } from '../lib/http.ts';
import { isStillInUse, isUniqueViolation } from '../lib/prisma.ts';
import { adminsOnly } from '../services/auth.ts';
import { presentBooking } from '../services/bookings.ts';
import { getDashboard } from '../services/dashboard.ts';
import { addCarriage, changeCarriageClass, removeCarriage } from '../services/fleet.ts';
import { createTrip, LONGEST_TRIP_MINUTES, removeTrip, tripsOnTheWay, updateTrip } from '../services/timetable.ts';
import { byCity, tripInclude } from '../services/trips.ts';

// The messages are shown next to the fields of the admin pages.
const text = (max: number) => z.string().trim().min(1, 'Fill this in.').max(max, `Use at most ${max} characters.`);
const whole = (min: number, max: number, unit: string) =>
  z.int('Enter a whole number.').min(min, `Enter at least ${min} ${unit}.`).max(max, `Enter at most ${max} ${unit}.`);
const chosen = (what: string) => z.int(`Choose a ${what}.`).positive(`Choose a ${what}.`);
const kurus = z.int('Enter a price, such as 950.').min(0, 'Enter a price, such as 950.').max(10_000_000, 'Enter at most ₺100,000.');
const seatClass = z.enum(['FIRST', 'STANDARD']);
const moment = z.iso.datetime({ offset: true, message: 'Choose a date and time.' }).transform((value) => new Date(value));

const stationBody = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z]{2,5}$/, 'Use 2 to 5 letters, such as IST.'),
  name: text(60),
  city: text(30),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
});
const trainBody = z.object({ code: text(8), name: text(30) });
const routeBody = z.object({
  fromId: chosen('station'),
  toId: chosen('station'),
  distanceKm: whole(1, 5000, 'km'),
  durationMinutes: whole(1, LONGEST_TRIP_MINUTES, 'minute'),
  basePriceKurus: kurus,
});
const tripBody = z.object({
  routeId: chosen('route'),
  trainId: chosen('train'),
  departureAt: moment,
  arrivalAt: moment.optional(),
  basePriceKurus: kurus.optional(),
});
const tripsQuery = z.object({ date: z.iso.date().optional() });
const bookingsQuery = z.object({
  status: z.enum(['CONFIRMED', 'CANCELLED']).optional(),
  search: z.string().trim().max(100).optional(),
  trip: z.coerce.number().int().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
const dashboardQuery = z.object({
  from: z.iso.date().optional(),
  days: z.coerce.number().int().min(1).max(90).default(30),
});

/** Runs a change and explains, in plain words, why the database refused it. */
async function change<T>(action: Promise<T>, reasons: { taken?: string; inUse?: string }): Promise<T> {
  try {
    return await action;
  } catch (error) {
    if (reasons.taken && isUniqueViolation(error)) throw conflict('ALREADY_EXISTS', reasons.taken);
    if (reasons.inUse && isStillInUse(error)) throw conflict('STILL_IN_USE', reasons.inUse);
    throw error;
  }
}

const withCarriages = {
  carriages: { orderBy: { number: 'asc' }, include: { _count: { select: { seats: true } } } },
} satisfies Prisma.TrainInclude;

const presentTrain = ({ carriages, ...train }: Prisma.TrainGetPayload<{ include: typeof withCarriages }>) => ({
  ...train,
  carriages: carriages.map(({ id, number, seatClass, _count }) => ({ id, number, seatClass, seats: _count.seats })),
});

/** SQLite ignores the case of A to Z only, so "çağla" is looked up as "Çağla" as well. */
function spellings(word: string): string[] {
  const small = word.toLocaleLowerCase('tr');
  return [...new Set([word, small, small.charAt(0).toLocaleUpperCase('tr') + small.slice(1)])];
}

/** Bookings with this word in the reference, an email address or somebody's name. */
const bookingWith = (word: string): Prisma.BookingWhereInput => ({
  OR: spellings(word).flatMap((contains) => [
    { reference: { contains } },
    { contactEmail: { contains } },
    { user: { OR: [{ email: { contains } }, { name: { contains } }] } },
    { passengers: { some: { OR: [{ firstName: { contains } }, { lastName: { contains } }] } } },
  ]),
});

/** Everything under /api/admin. The first line keeps everybody else out. */
export function adminRoutes(ctx: Context): Router {
  const { prisma } = ctx;
  const router = Router();
  router.use(adminsOnly);

  router.get('/dashboard', async (req, res) => {
    const { from, days } = parse(dashboardQuery, req.query);
    res.json(await getDashboard(ctx, from, days));
  });

  // Stations
  const stationTaken = { taken: 'Another station already uses this code.' };
  router.get('/stations', async (_req, res) => {
    res.json({ stations: (await prisma.station.findMany()).sort(byCity) });
  });
  router.post('/stations', async (req, res) => {
    const data = parse(stationBody, req.body);
    res.status(201).json({ station: await change(prisma.station.create({ data }), stationTaken) });
  });
  router.patch('/stations/:id', async (req, res) => {
    const where = parse(idParam, req.params);
    const data = parse(stationBody.partial(), req.body);
    res.json({ station: await change(prisma.station.update({ where, data }), stationTaken) });
  });
  router.delete('/stations/:id', async (req, res) => {
    await change(prisma.station.delete({ where: parse(idParam, req.params) }), {
      inUse: 'A route still uses this station. Remove the route first.',
    });
    res.status(204).end();
  });

  // Trains and their carriages
  const trainTaken = { taken: 'Another train already uses this code.' };
  const getTrain = async (id: number) => {
    const train = await prisma.train.findUnique({ where: { id }, include: withCarriages });
    if (!train) throw notFound('This train does not exist.');
    return presentTrain(train);
  };
  router.get('/trains', async (_req, res) => {
    const trains = await prisma.train.findMany({ include: withCarriages, orderBy: { code: 'asc' } });
    res.json({ trains: trains.map(presentTrain) });
  });
  router.post('/trains', async (req, res) => {
    const { carriages: classes, ...data } = parse(
      trainBody.extend({ carriages: z.array(seatClass).min(1).max(12).default(['FIRST', 'STANDARD', 'STANDARD', 'STANDARD']) }),
      req.body,
    );
    const { id } = await change(
      prisma.$transaction(async (tx) => {
        const train = await tx.train.create({ data });
        for (const [index, carriageClass] of classes.entries()) await addCarriage(tx, train.id, index + 1, carriageClass);
        return train;
      }),
      trainTaken,
    );
    res.status(201).json({ train: await getTrain(id) });
  });
  router.patch('/trains/:id', async (req, res) => {
    const where = parse(idParam, req.params);
    const data = parse(trainBody.partial(), req.body);
    await change(prisma.train.update({ where, data }), trainTaken);
    res.json({ train: await getTrain(where.id) });
  });
  router.delete('/trains/:id', async (req, res) => {
    await change(prisma.train.delete({ where: parse(idParam, req.params) }), {
      inUse: 'This train still has trips, so it cannot be removed.',
    });
    res.status(204).end();
  });
  router.post('/trains/:id/carriages', async (req, res) => {
    const train = await getTrain(parse(idParam, req.params).id);
    if (train.carriages.length >= 12) throw conflict('TOO_MANY_CARRIAGES', 'A train can have up to 12 carriages.');
    const body = parse(z.object({ seatClass }), req.body);
    await prisma.$transaction((tx) => addCarriage(tx, train.id, train.carriages.length + 1, body.seatClass));
    res.status(201).json({ train: await getTrain(train.id) });
  });
  router.patch('/carriages/:id', async (req, res) => {
    await changeCarriageClass(ctx, parse(idParam, req.params).id, parse(z.object({ seatClass }), req.body).seatClass);
    res.status(204).end();
  });
  router.delete('/carriages/:id', async (req, res) => {
    await removeCarriage(ctx, parse(idParam, req.params).id);
    res.status(204).end();
  });

  // Routes
  const ends = { from: true, to: true } satisfies Prisma.RouteInclude;
  router.get('/routes', async (_req, res) => {
    const routes = await prisma.route.findMany({ include: ends });
    res.json({ routes: routes.sort((a, b) => byCity(a.from, b.from) || byCity(a.to, b.to)) });
  });
  router.post('/routes', async (req, res) => {
    const data = parse(routeBody, req.body);
    if (data.fromId === data.toId) throw badRequest('A route needs two different stations.', { toId: 'Choose a different station.' });
    const route = await change(prisma.route.create({ data, include: ends }), {
      taken: 'This route already exists.',
      inUse: 'One of these stations does not exist.',
    });
    res.status(201).json({ route });
  });
  // The stations of a route stay fixed: changing them would rewrite trips people already took.
  router.patch('/routes/:id', async (req, res) => {
    const where = parse(idParam, req.params);
    const data = parse(routeBody.omit({ fromId: true, toId: true }).partial(), req.body);
    res.json({ route: await prisma.route.update({ where, data, include: ends }) });
  });
  router.delete('/routes/:id', async (req, res) => {
    await change(prisma.route.delete({ where: parse(idParam, req.params) }), {
      inUse: 'This route still has trips, so it cannot be removed.',
    });
    res.status(204).end();
  });

  // Trips
  router.get('/trips', async (req, res) => {
    res.json(await tripsOnTheWay(ctx, parse(tripsQuery, req.query).date));
  });
  router.post('/trips', async (req, res) => {
    res.status(201).json({ trip: await createTrip(ctx, parse(tripBody, req.body)) });
  });
  router.patch('/trips/:id', async (req, res) => {
    const { id } = parse(idParam, req.params);
    res.json({ trip: await updateTrip(ctx, id, parse(tripBody.partial(), req.body)) });
  });
  router.delete('/trips/:id', async (req, res) => {
    await removeTrip(ctx, parse(idParam, req.params).id);
    res.status(204).end();
  });

  // All bookings
  router.get('/bookings', async (req, res) => {
    const query = parse(bookingsQuery, req.query);
    const where: Prisma.BookingWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.trip ? { tickets: { some: { tripId: query.trip } } } : {}),
      // Every word has to be found, so a first and a last name together find that person.
      ...(query.search ? { AND: query.search.split(/\s+/).map(bookingWith) } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        include: {
          user: { select: { name: true, email: true } },
          tickets: { include: { passenger: true, trip: { include: tripInclude } }, orderBy: { id: 'asc' } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    const bookings = rows.map((row) => ({ ...presentBooking(row, ctx.now()), account: row.user }));
    res.json({ total, page: query.page, pageSize: query.pageSize, bookings });
  });

  return router;
}
