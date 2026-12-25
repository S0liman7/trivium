import type { Prisma } from '@prisma/client';
import type { Context } from '../context.ts';
import { tripBasePrice } from '../domain/pricing.ts';
import { addDays, DAY_MS, stationDay, stationTime, toStation } from '../lib/time.ts';
import { hashPassword } from '../services/auth.ts';
import { addCarriage } from '../services/fleet.ts';
import { ACCOUNTS, CARRIAGES, CONNECTIONS, STATIONS, TIMETABLE_DAYS, TRAINS } from './sample-data.ts';

type SeedContext = Pick<Context, 'prisma' | 'now'>;

async function addAccounts({ prisma, now }: SeedContext) {
  if ((await prisma.user.count()) > 0) return;
  for (const { password, ...account } of ACCOUNTS) {
    await prisma.user.create({ data: { ...account, passwordHash: await hashPassword(password), createdAt: now() } });
  }
}

async function addNetwork({ prisma }: SeedContext) {
  if ((await prisma.station.count()) > 0) return;
  await prisma.$transaction(async (tx) => {
    const stationIds = new Map<string, number>();
    for (const station of STATIONS) stationIds.set(station.code, (await tx.station.create({ data: station })).id);
    for (const { between, priceLira, ...route } of CONNECTIONS) {
      const [a, b] = between;
      for (const [from, to] of [[a, b], [b, a]] as const) {
        await tx.route.create({
          data: { ...route, fromId: stationIds.get(from)!, toId: stationIds.get(to)!, basePriceKurus: priceLira * 100 },
        });
      }
    }
    for (const { code, name } of TRAINS) {
      const train = await tx.train.create({ data: { code, name } });
      for (const [index, seatClass] of CARRIAGES.entries()) await addCarriage(tx, train.id, index + 1, seatClass);
    }
  });
}

/**
 * Plans trips so that there are always 30 days ahead, counting today. Each train continues after
 * its last planned day, so running this again only adds days that are missing at the end.
 */
async function addTrips({ prisma, now }: SeedContext): Promise<number> {
  const today = toStation(now()).date;
  const lastDay = addDays(today, TIMETABLE_DAYS - 1);
  const [trains, routes] = await Promise.all([
    prisma.train.findMany(),
    prisma.route.findMany({ include: { from: true, to: true } }),
  ]);
  const data: Prisma.TripCreateManyInput[] = [];

  for (const { code, legs } of TRAINS) {
    const train = trains.find((row) => row.code === code);
    if (!train) continue; // removed by an administrator
    const last = await prisma.trip.findFirst({
      where: { trainId: train.id, departureAt: { gte: stationDay(today).start, lt: stationDay(lastDay).end } },
      orderBy: { departureAt: 'desc' },
    });
    const planned = await prisma.trip.findMany({ where: { trainId: train.id, arrivalAt: { gt: stationDay(today).start } } });
    let date = last ? addDays(toStation(last.departureAt).date, 1) : today;
    for (; date <= lastDay; date = addDays(date, 1)) {
      for (const [from, to, departs, arrives] of legs(Date.parse(date) / DAY_MS)) {
        const route = routes.find((row) => row.from.code === from && row.to.code === to);
        if (!route) continue;
        const departureAt = stationTime(date, departs);
        const arrivalAt = stationTime(arrives > departs ? date : addDays(date, 1), arrives);
        // An administrator may have other plans for this train.
        if (planned.some((trip) => trip.departureAt < arrivalAt && trip.arrivalAt > departureAt)) continue;
        data.push({ routeId: route.id, trainId: train.id, departureAt, arrivalAt, basePriceKurus: tripBasePrice(route.basePriceKurus, departureAt) });
      }
    }
  }
  const { count } = await prisma.trip.createMany({ data });
  return count;
}

/**
 * Fills an empty database, and keeps the timetable 30 days long after that. Safe to run again.
 * A site on the internet leaves out the `accounts`: everybody can read their passwords.
 */
export async function seed(ctx: SeedContext, { accounts = true } = {}): Promise<{ newTrips: number }> {
  if (accounts) await addAccounts(ctx);
  await addNetwork(ctx);
  return { newTrips: await addTrips(ctx) };
}
