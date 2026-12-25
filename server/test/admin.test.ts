import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { toStation } from '../src/lib/time.ts';
import { makeAdministrator } from '../src/services/auth.ts';
import { createRailway, startServer } from './helpers.ts';
import type { Browser, Railway, TestServer } from './helpers.ts';

let server: TestServer;
let railway: Railway;
let admin: Browser;

beforeAll(async () => {
  server = await startServer();
  railway = await createRailway(server);
  admin = railway.admin;
});
afterAll(() => server?.close());

test('only administrators get in', async () => {
  const passenger = await server.person();
  for (const page of ['dashboard', 'stations', 'trains', 'routes', 'trips', 'bookings', 'anything']) {
    expect((await server.guest().get(`/admin/${page}`)).status, page).toBe(401);
    expect((await passenger.get(`/admin/${page}`)).status, page).toBe(403);
  }
  expect((await passenger.post('/admin/stations', { code: 'BAD', name: 'Bad', city: 'Bad' })).status).toBe(403);
});

test('an account can be made an administrator, and that counts at once', async () => {
  const person = server.guest();
  await person.post('/auth/register', { name: 'Deniz Kaya', email: 'deniz@example.com', password: 'correct horse' });
  expect((await person.get('/admin/dashboard')).status).toBe(403);
  expect(await makeAdministrator(server.ctx, 'nobody@example.com')).toBe(false);
  expect(await makeAdministrator(server.ctx, ' Deniz@Example.com ')).toBe(true);
  expect((await person.get('/admin/dashboard')).status).toBe(200);
});

describe('Stations and routes', () => {
  test('can be added, changed and removed while nothing uses them', async () => {
    const { station } = (await admin.post('/admin/stations', { code: 'brs', name: 'Bursa', city: 'Bursa' })).body;
    expect(station.code).toBe('BRS');
    expect((await admin.patch(`/admin/stations/${station.id}`, { name: 'Bursa Garı' })).body.station).toMatchObject({
      name: 'Bursa Garı',
      city: 'Bursa',
      latitude: null, // not on the map yet
    });
    const place = { latitude: 40.19, longitude: 29.06 };
    expect((await admin.patch(`/admin/stations/${station.id}`, place)).body.station).toMatchObject(place);
    expect((await admin.patch(`/admin/stations/${station.id}`, { latitude: 91 })).status).toBe(400);
    expect((await admin.post('/admin/stations', { code: 'BRS', name: 'X', city: 'X' })).body.error.code).toBe('ALREADY_EXISTS');
    const nothing = await admin.post('/admin/stations', { code: '', name: ' ', city: '' });
    expect(nothing.body.error.fields).toEqual({ code: 'Use 2 to 5 letters, such as IST.', name: 'Fill this in.', city: 'Fill this in.' });

    const route = { distanceKm: 100, durationMinutes: 60, basePriceKurus: 30_000 };
    const created = await admin.post('/admin/routes', { ...route, fromId: station.id, toId: railway.ankara.id });
    expect(created.status).toBe(201);
    expect((await admin.post('/admin/routes', { ...route, fromId: station.id, toId: station.id })).status).toBe(400);
    const empty = { fromId: null, toId: null, distanceKm: null, durationMinutes: 0, basePriceKurus: null };
    expect((await admin.post('/admin/routes', empty)).body.error.fields).toEqual({
      fromId: 'Choose a station.',
      toId: 'Choose a station.',
      distanceKm: 'Enter a whole number.',
      durationMinutes: 'Enter at least 1 minute.',
      basePriceKurus: 'Enter a price, such as 950.',
    });
    expect((await admin.delete(`/admin/stations/${station.id}`)).body.error.message).toContain('Remove the route first');

    expect((await admin.delete(`/admin/routes/${created.body.route.id}`)).status).toBe(204);
    expect((await admin.delete(`/admin/stations/${station.id}`)).status).toBe(204);
    expect((await admin.delete(`/admin/stations/${station.id}`)).status).toBe(404);
  });
});

test('stations and routes are sorted the Turkish way: İzmir before Konya', async () => {
  const ids: number[] = [];
  for (const [code, city] of [['KON', 'Konya'], ['IZM', 'İzmir']]) {
    const { station } = (await admin.post('/admin/stations', { code, city, name: city })).body;
    await admin.post('/admin/routes', { fromId: station.id, toId: railway.ankara.id, distanceKm: 1, durationMinutes: 1, basePriceKurus: 0 });
    ids.push(station.id);
  }
  const cities = async (list: string, cityOf: (row: any) => string) => (await admin.get(`/admin/${list}`)).body[list].map(cityOf);
  expect(await cities('stations', (station) => station.city)).toEqual(['Ankara', 'Istanbul', 'İzmir', 'Konya']);
  expect(await cities('routes', (route) => route.from.city)).toEqual(['Ankara', 'Istanbul', 'İzmir', 'Konya']);
  await server.prisma.route.deleteMany({ where: { fromId: { in: ids } } });
  await server.prisma.station.deleteMany({ where: { id: { in: ids } } });
});

describe('Trains and carriages', () => {
  test('a new train gets every seat, with the carriage number in the seat ID', async () => {
    const { train } = (await admin.post('/admin/trains', { code: 'T-9', name: 'New' })).body;
    expect(train.carriages.map((carriage: any) => carriage.seatClass)).toEqual(['FIRST', 'STANDARD', 'STANDARD', 'STANDARD']);
    expect(train.carriages.map((carriage: any) => carriage.seats)).toEqual([27, 48, 48, 48]);
    const seats = await server.prisma.seat.findMany({ where: { trainId: train.id } });
    expect(seats).toHaveLength(27 + 3 * 48);
    expect(seats.map((seat) => seat.id)).toEqual(expect.arrayContaining(['1-9C', '2-4A', '4-12D']));

    const longer = await admin.post(`/admin/trains/${train.id}/carriages`, { seatClass: 'FIRST' });
    expect(longer.body.train.carriages.at(-1)).toMatchObject({ number: 5, seatClass: 'FIRST' });
    expect((await admin.delete(`/admin/carriages/${train.carriages[0].id}`)).body.error.code).toBe('NOT_LAST_CARRIAGE');
    expect((await admin.delete(`/admin/carriages/${longer.body.train.carriages[4].id}`)).status).toBe(204);

    expect((await admin.patch(`/admin/carriages/${train.carriages[3].id}`, { seatClass: 'FIRST' })).status).toBe(204);
    expect(await server.prisma.seat.count({ where: { trainId: train.id } })).toBe(2 * 27 + 2 * 48);
    expect((await admin.delete(`/admin/trains/${train.id}`)).status).toBe(204);
    expect(await server.prisma.seat.count({ where: { trainId: train.id } })).toBe(0);
  });

  test('a carriage with booked seats cannot be changed until its trips have left', async () => {
    const { train } = (await admin.post('/admin/trains', { code: 'T-8', name: 'Busy' })).body;
    const trip = await railway.trip('2026-04-21', '06:00', { trainId: train.id });
    const person = await server.person();
    const { reference } = (await person.holdAndBook(trip, '4-4A')).body.booking;
    const last = train.carriages[3].id;

    expect((await admin.patch(`/admin/carriages/${last}`, { seatClass: 'FIRST' })).body.error.code).toBe('STILL_IN_USE');
    expect((await admin.delete(`/admin/carriages/${last}`)).body.error.code).toBe('STILL_IN_USE');
    expect(await person.seatState(trip, '4-4A')).toBe('booked');

    server.clock.set('2026-04-21', '06:00');
    expect((await admin.patch(`/admin/carriages/${last}`, { seatClass: 'FIRST' })).status).toBe(204);
    expect((await person.get(`/bookings/${reference}`)).body.booking.legs[0].tickets[0].seatId).toBe('4-4A');
  });
});

describe('Trips', () => {
  test('arrival and price are filled in, and a train cannot be in two places at once', async () => {
    const at = (departureAt: string) => ({ routeId: railway.there.id, trainId: railway.train.id, departureAt });
    const { trip } = (await admin.post('/admin/trips', at('2026-06-02T10:00:00+03:00'))).body;
    expect(trip).toMatchObject({ arrivalAt: '2026-06-02T11:00:00.000Z', basePriceKurus: 100_000 });

    const clash = await admin.post('/admin/trips', at('2026-06-02T13:59:00+03:00'));
    expect(clash.body.error).toMatchObject({
      code: 'TRAIN_BUSY',
      message: 'This train is already on another trip then: Istanbul to Ankara, 2026-06-02 at 10:00.',
    });
    expect((await admin.post('/admin/trips', at('2026-06-02T14:00:00+03:00'))).status).toBe(201);
    expect((await admin.post('/admin/trips', at('2020-01-01T10:00:00+03:00'))).status).toBe(400);
    const until = async (arrivalAt: string) =>
      (await admin.post('/admin/trips', { ...at('2026-06-05T10:00:00+03:00'), arrivalAt })).body.error.fields.arrivalAt;
    expect(await until('2026-06-05T09:00:00+03:00')).toBe('Choose a time after the departure.');
    expect(await until('2026-07-05T14:00:00+03:00')).toBe('Choose a time within 48 hours of the departure.'); // the wrong month
  });

  test('the list of a day has every train on the way, also those that left the evening before', async () => {
    await railway.trip('2026-05-10', '22:00', { arrivalAt: '2026-05-11T05:30:00+03:00' });
    await railway.trip('2026-05-11', '08:00', { back: true });
    await railway.trip('2026-05-11', '22:00', { arrivalAt: '2026-05-12T05:30:00+03:00' });
    const onDay = async (query: string) => (await admin.get(`/admin/trips${query}`)).body;

    const day = await onDay('?date=2026-05-11');
    expect(day.trips.map((trip: any) => [trip.departure.date, trip.departure.time])).toEqual([
      ['2026-05-10', '22:00'],
      ['2026-05-11', '08:00'],
      ['2026-05-11', '22:00'],
    ]);
    expect(day.trips[1]).toMatchObject({ routeId: railway.back.id, trainId: railway.train.id, basePriceKurus: 100_000 });
    expect((await onDay('?date=2026-05-13')).trips).toEqual([]);
    expect((await onDay('')).date).toBe(toStation(server.clock.now()).date);
  });

  test('can be moved or removed until someone has a seat', async () => {
    const trip = await railway.trip('2026-06-10', '10:00');
    const moved = await admin.patch(`/admin/trips/${trip}`, { departureAt: '2026-06-10T12:00:00+03:00' });
    expect(moved.body.trip.arrivalAt).toBe('2026-06-10T13:00:00.000Z');

    const early = await admin.patch(`/admin/trips/${trip}`, { departureAt: '2020-06-10T12:00:00+03:00' });
    expect(early.body.error.fields).toEqual({ departureAt: 'Choose a time in the future.' });

    const person = await server.person();
    await person.hold(trip, '2-4A');
    expect((await admin.patch(`/admin/trips/${trip}`, { departureAt: '2026-06-10T15:00:00+03:00' })).status).toBe(409);
    expect((await admin.delete(`/admin/trips/${trip}`)).body.error.message).toContain('Try again in 10 minutes');
    expect(await person.seatState(trip, '2-4A')).toBe('selected');
    server.clock.passMinutes(10);
    expect((await admin.patch(`/admin/trips/${trip}`, { departureAt: '2026-06-10T15:00:00+03:00' })).status).toBe(200);

    await person.holdAndBook(trip, '2-4A');
    expect((await admin.delete(`/admin/trips/${trip}`)).body.error.code).toBe('STILL_IN_USE');
    expect((await admin.patch(`/admin/trips/${trip}`, { basePriceKurus: 200_000 })).status).toBe(200);

    const unused = await railway.trip('2026-06-11', '10:00');
    await person.hold(unused, '2-4A');
    server.clock.passMinutes(10);
    expect((await admin.delete(`/admin/trips/${unused}`)).status).toBe(204);
  });

  test('cannot be changed any more once the train has left', async () => {
    const trip = await railway.trip('2026-06-12', '10:00');
    server.clock.set('2026-06-12', '10:00');
    for (const body of [{ basePriceKurus: 1000 }, { departureAt: '2026-06-13T10:00:00+03:00' }]) {
      expect((await admin.patch(`/admin/trips/${trip}`, body)).body.error.code).toBe('TRIP_DEPARTED');
    }
  });
});

test('the booking list shows everybody and can be searched', async () => {
  const trip = await railway.trip('2026-06-20', '10:00');
  const [one, two] = [await server.person(), await server.person()];
  const first = (await one.holdAndBook(trip, '2-1A')).body.booking;
  const second = (await two.holdAndBook(trip, '2-1B')).body.booking;
  await two.post(`/bookings/${second.reference}/cancel`);

  const found = async (query: string) =>
    (await admin.get(`/admin/bookings?${query}`)).body.bookings.map((booking: any) => booking.reference);
  expect(await found('')).toEqual(expect.arrayContaining([first.reference, second.reference]));
  expect(await found('status=CANCELLED')).toEqual([second.reference]);
  expect(await found(`search=${first.reference.slice(3)}`)).toEqual([first.reference]);
  const other = await railway.trip('2026-06-21', '10:00');
  await one.hold(other, '2-1A');
  const passengers = [{ firstName: 'Çağla', lastName: 'Işık' }];
  const third = (await one.book([{ tripId: other, seatIds: ['2-1A'] }], { passengers })).body.booking;
  for (const name of ['çağ', 'IŞIK', 'ışık çağla', 'Çağla  Işık']) {
    expect(await found(`search=${encodeURIComponent(name)}`), name).toEqual([third.reference]);
  }
  expect(await found(`search=${encodeURIComponent('Çağla Yılmaz')}`)).toEqual([]);
  expect(await found(`trip=${other}`)).toEqual([third.reference]);
  expect((await admin.get('/admin/bookings?pageSize=1&page=2')).body.bookings).toHaveLength(1);
});

test('the dashboard counts confirmed tickets only', async () => {
  const trip = await railway.trip('2026-07-01', '10:00', { basePriceKurus: 100_000 });
  await railway.trip('2026-07-02', '10:00');
  const person = await server.person();
  await person.holdAndBook(trip, '2-1A');
  await person.holdAndBook(trip, '1-1A');
  const { reference } = (await person.holdAndBook(trip, '2-1C')).body.booking;
  await person.post(`/bookings/${reference}/cancel`);

  const { body } = await admin.get('/admin/dashboard?from=2026-07-01&days=3');
  expect(body).toMatchObject({ trips: 2, bookings: { confirmed: 2, cancelled: 1 } });
  expect(body.total).toEqual({ seats: 150, booked: 2, occupancy: 2 / 150, revenueKurus: 260_000 });
  expect(body.byDay.map((day: any) => [day.date, day.booked, day.seats])).toEqual([
    ['2026-07-01', 2, 75],
    ['2026-07-02', 0, 75],
    ['2026-07-03', 0, 0],
  ]);
  expect(body.byRoute).toEqual([{ from: 'Istanbul', to: 'Ankara', ...body.total }]);
});
