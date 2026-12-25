import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { minutesBetween, stationTime, toStation } from '../src/lib/time.ts';
import { ACCOUNTS } from '../src/seed/sample-data.ts';
import { seed } from '../src/seed/seed.ts';
import { startServer } from './helpers.ts';
import type { TestServer } from './helpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
  await seed(server.ctx);
});
afterAll(() => server?.close());

const allTrips = () =>
  server.prisma.trip.findMany({ include: { route: true, train: true }, orderBy: [{ trainId: 'asc' }, { departureAt: 'asc' }] });

test('five stations, four trains, one admin and one passenger', async () => {
  const { stations } = (await server.guest().get('/stations')).body;
  expect(stations.map((station: any) => station.city)).toEqual(['Ankara', 'Eskişehir', 'Istanbul', 'İzmir', 'Konya']);
  expect(stations.every((station: any) => station.destinations.length > 0)).toBe(true);
  // Everything lies in Türkiye: 26 to 45 degrees east and 36 to 42 degrees north.
  for (const { longitude, latitude } of stations) expect([longitude > 26 && longitude < 45, latitude > 36 && latitude < 42]).toEqual([true, true]);
  expect(await server.prisma.train.count()).toBe(4);
  expect((await server.prisma.user.findMany()).map((user) => user.role).sort()).toEqual(['ADMIN', 'PASSENGER']);
  for (const { email, password, role } of ACCOUNTS) {
    expect((await server.guest().post('/auth/login', { email, password })).body.user.role).toBe(role);
  }
});

test('a site on the internet gets everything but the accounts, because their passwords are public', async () => {
  const online = await startServer();
  await seed(online.ctx, { accounts: false });
  expect(await online.prisma.user.count()).toBe(0);
  expect(await online.prisma.trip.count()).toBe(await server.prisma.trip.count());
  await online.close();
});

test('every train has 27 first-class and 3 x 48 standard seats', async () => {
  for (const train of await server.prisma.train.findMany({ include: { carriages: { include: { _count: { select: { seats: true } } } } } })) {
    expect(train.carriages.map((c) => [c.number, c.seatClass, c._count.seats])).toEqual([
      [1, 'FIRST', 27],
      [2, 'STANDARD', 48],
      [3, 'STANDARD', 48],
      [4, 'STANDARD', 48],
    ]);
  }
});

describe('The timetable', () => {
  test('covers 30 days, every route runs every day, and some trips are overnight', async () => {
    const trips = await allTrips();
    const days = new Map<string, Set<number>>();
    for (const trip of trips) {
      const { date } = toStation(trip.departureAt);
      days.set(date, (days.get(date) ?? new Set()).add(trip.routeId));
    }
    expect(days.size).toBe(30);
    expect([...days.keys()].sort()[0]).toBe('2026-04-20');
    expect([...days.values()].every((routes) => routes.size === 10)).toBe(true);
    const overnight = trips.filter((trip) => toStation(trip.arrivalAt).date > toStation(trip.departureAt).date);
    expect(overnight).toHaveLength(4 * 30);
  });

  test('is possible: each train leaves from where it last arrived, at least 30 minutes later', async () => {
    const trips = await allTrips();
    for (const [i, trip] of trips.entries()) {
      const before = trips[i - 1];
      if (before?.trainId !== trip.trainId) continue;
      const where = `${trip.train.code} ${toStation(trip.departureAt).date} ${toStation(trip.departureAt).time}`;
      expect(trip.route.fromId, where).toBe(before.route.toId);
      expect(minutesBetween(before.arrivalAt, trip.departureAt), where).toBeGreaterThanOrEqual(30);
    }
  });

  test('running it again changes nothing; ten days later it adds ten days', async () => {
    const before = await allTrips();
    expect(await seed(server.ctx)).toEqual({ newTrips: 0 });

    // A trip the administrator removed stays removed.
    await server.prisma.trip.delete({ where: { id: before[0]!.id } });
    expect(await seed(server.ctx)).toEqual({ newTrips: 0 });

    server.clock.set('2026-04-30', '09:00');
    expect(await seed(server.ctx)).toEqual({ newTrips: 10 * 14 });
    const dates = new Set((await allTrips()).map((trip) => toStation(trip.departureAt).date));
    expect([...dates].sort().at(-1)).toBe('2026-05-29');
    expect(dates.size).toBe(40);
  });

  test('never sends a train out while it is still on a trip the administrator planned', async () => {
    const last = (await allTrips()).filter((trip) => trip.train.code === 'TR-01').at(-1)!;
    expect(toStation(last.departureAt)).toEqual({ date: '2026-05-29', time: '20:15' });
    await server.prisma.trip.update({ where: { id: last.id }, data: { arrivalAt: stationTime('2026-05-30', '12:00') } });

    server.clock.set('2026-05-01', '09:00');
    await seed(server.ctx);
    const nextDay = (await allTrips()).filter((trip) => trip.train.code === 'TR-01' && trip.departureAt > last.departureAt);
    expect(nextDay.map((trip) => toStation(trip.departureAt).time)).toEqual(['15:20', '20:15']); // not 06:00 and 10:40
  });
});
