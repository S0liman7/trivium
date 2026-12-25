import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { seatPrice, tripBasePrice } from '../src/domain/pricing.ts';
import { stationTime } from '../src/lib/time.ts';
import { createRailway, startServer } from './helpers.ts';
import type { Railway, TestServer } from './helpers.ts';

let server: TestServer;
let railway: Railway;

beforeAll(async () => {
  server = await startServer();
  railway = await createRailway(server);
});
afterAll(() => server?.close());

const search = async (query: string) => (await server.guest().get(`/trips?from=IST&to=ANK&${query}`)).body;

describe('Overnight trips', () => {
  test('show the correct arrival date and "+1 day"', async () => {
    await railway.trip('2026-05-01', '22:00', { arrivalAt: '2026-05-02T05:30:00+03:00' });
    const [trip] = (await search('date=2026-05-01')).outbound.trips;
    expect(trip).toMatchObject({
      departure: { date: '2026-05-01', time: '22:00' },
      arrival: { date: '2026-05-02', time: '05:30' },
      dayOffset: 1,
      durationMinutes: 450,
      departureAt: '2026-05-01T19:00:00.000Z',
      arrivalAt: '2026-05-02T02:30:00.000Z',
    });
  });

  test('are right at the end of a month and a year, and around midnight', async () => {
    await railway.trip('2026-05-31', '23:59', { arrivalAt: '2026-06-01T00:01:00+03:00' });
    await railway.trip('2026-12-31', '22:00');
    await railway.trip('2026-06-10', '19:59'); // arrives 23:59, the same day
    await railway.trip('2026-06-11', '20:00'); // arrives 00:00, the next day
    const only = async (date: string) => (await search(`date=${date}`)).outbound.trips[0];

    expect(await only('2026-05-31')).toMatchObject({ dayOffset: 1, arrival: { date: '2026-06-01', time: '00:01' } });
    expect(await only('2026-12-31')).toMatchObject({ dayOffset: 1, arrival: { date: '2027-01-01', time: '02:00' } });
    expect(await only('2026-06-10')).toMatchObject({ dayOffset: 0, arrival: { time: '23:59' } });
    expect(await only('2026-06-11')).toMatchObject({ dayOffset: 1, arrival: { date: '2026-06-12', time: '00:00' } });
  });
});

test('the calendar on the website knows today and the last day of the timetable', async () => {
  const { body } = await server.guest().get('/stations');
  expect(body).toMatchObject({ today: '2026-04-20', lastDate: '2026-12-31' });
  expect(body.stations.map((station: any) => [station.code, station.destinations])).toEqual([
    ['ANK', ['IST']],
    ['IST', ['ANK']],
  ]);
});

describe('Search', () => {
  test('uses the calendar day at the station, not the UTC day', async () => {
    await railway.trip('2026-07-02', '00:30'); // still 1 July in UTC
    expect((await search('date=2026-07-01')).outbound.trips).toEqual([]);
    expect((await search('date=2026-07-02')).outbound.trips).toHaveLength(1);
  });

  test('suggests the next day with a train when there is none', async () => {
    await railway.trip('2026-08-05', '06:00');
    expect((await search('date=2026-08-01')).outbound).toEqual({ date: '2026-08-01', trips: [], nextDate: '2026-08-05' });
    expect((await search('date=2027-01-15')).outbound.nextDate).toBeNull();
  });

  test('finds the way back when a return date is given', async () => {
    await railway.trip('2026-09-01', '06:00');
    await railway.trip('2026-09-03', '18:00', { back: true });
    const result = await search('date=2026-09-01&returnDate=2026-09-03&passengers=2');
    expect(result.passengers).toBe(2);
    expect(result.outbound.trips[0].from.code).toBe('IST');
    expect(result.inbound.trips[0]).toMatchObject({ from: { code: 'ANK' }, to: { code: 'IST' } });
    expect((await search('date=2026-09-01')).inbound).toBeNull();
  });

  test('counts free seats per class, and a hold that ran out no longer counts', async () => {
    const trip = await railway.trip('2026-09-10', '10:00', { basePriceKurus: 100_000 });
    const person = await server.person();
    await person.holdAndBook(trip, '1-1A');
    await person.hold(trip, '2-1A');
    const classes = async () => (await search('date=2026-09-10')).outbound.trips[0].classes;

    expect(await classes()).toEqual([
      { seatClass: 'STANDARD', priceKurus: 100_000, seats: 48, available: 47 },
      { seatClass: 'FIRST', priceKurus: 160_000, seats: 27, available: 26 },
    ]);
    server.clock.passMinutes(10);
    expect((await classes())[0].available).toBe(48);
  });

  test('does not offer a train that has already left today', async () => {
    await railway.trip('2026-04-20', '10:00');
    expect((await search('date=2026-04-20')).outbound.trips).toHaveLength(1);
    server.clock.set('2026-04-20', '10:00');
    expect((await search('date=2026-04-20')).outbound.trips).toEqual([]);
    const board = (await server.guest().get('/departures?station=IST&limit=1')).body;
    expect(board.today).toBe('2026-04-20');
    expect(board.departures[0].departure.date).toBe('2026-05-01');
  });

  test('explains what is wrong with a search', async () => {
    const guest = server.guest();
    const problem = async (query: string) => {
      const { status, body } = await guest.get(`/trips?${query}`);
      return [status, Object.keys(body.error.fields ?? {})];
    };
    expect(await problem('from=IST&to=IST&date=2026-05-01')).toEqual([400, ['to']]);
    expect(await problem('from=IST&to=ANK&date=2026-02-30')).toEqual([400, ['date']]);
    expect(await problem('from=IST&to=ANK&date=2026-05-02&returnDate=2026-05-01')).toEqual([400, ['returnDate']]);
    expect(await problem('from=IST&to=ANK&date=2026-05-01&passengers=7')).toEqual([400, ['passengers']]);
    expect(await problem('from=IST&to=XXX&date=2026-05-01')).toEqual([404, []]);
  });
});

test('one trip says all that its page shows', async () => {
  const { id: train } = Object.values((await railway.admin.post('/admin/trains', { code: 'T-9', name: 'Long train', carriages: ['STANDARD', 'FIRST', 'STANDARD'] })).body)[0] as { id: number };
  const { id: izmir } = Object.values((await railway.admin.post('/admin/stations', { code: 'IZM', name: 'İzmir', city: 'İzmir', latitude: 38.42, longitude: 27.14 })).body)[0] as { id: number };
  const route = { fromId: izmir, toId: railway.ankara.id, distanceKm: 824, durationMinutes: 750, basePriceKurus: 90_000 };
  const { id: way } = Object.values((await railway.admin.post('/admin/routes', route)).body)[0] as { id: number };
  const made = await railway.admin.post('/admin/trips', { routeId: way, trainId: train, departureAt: '2026-10-01T20:00:00+03:00' });

  const { body } = await server.guest().get(`/trips/${made.body.trip.id}`);
  expect(body.trip).toMatchObject({
    from: { code: 'IZM', latitude: 38.42, longitude: 27.14 },
    to: { code: 'ANK', latitude: null, longitude: null }, // then the page has no map
    train: { code: 'T-9', carriages: ['STANDARD', 'FIRST', 'STANDARD'] }, // from front to back
    distanceKm: 824,
    durationMinutes: 750,
    departed: false,
  });
  expect((await server.guest().get('/trips/999999')).status).toBe(404);
});

test('prices depend on the day, the hour and the class', () => {
  const price = (date: string, time: string) => tripBasePrice(100_000, stationTime(date, time));
  expect(price('2026-05-05', '10:00')).toBe(100_000); // Tuesday
  expect(price('2026-05-05', '06:00')).toBe(85_000); // quiet hours
  expect(price('2026-05-05', '20:00')).toBe(85_000);
  expect(price('2026-05-08', '10:00')).toBe(115_000); // Friday
  expect(price('2026-05-10', '00:30')).toBe(98_000); // Sunday night: both, to the nearest 5 lira
  expect(seatPrice(98_000, 'STANDARD')).toBe(98_000);
  expect(seatPrice(98_000, 'FIRST')).toBe(157_000);
});
