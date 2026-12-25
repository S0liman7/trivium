import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createRailway, seatIn, startServer } from './helpers.ts';
import type { Railway, TestServer } from './helpers.ts';
import { removeExpiredHolds } from '../src/services/holds.ts';

let server: TestServer;
let railway: Railway;

beforeAll(async () => {
  server = await startServer();
  railway = await createRailway(server);
});
afterAll(() => server?.close());

describe('A trip is one train on one date', () => {
  test('the same seat can be booked on two different dates', async () => {
    const may1 = await railway.trip('2026-05-01', '06:00');
    const may2 = await railway.trip('2026-05-02', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];

    expect((await ayse.holdAndBook(may1, '2-4A')).status).toBe(201);
    expect(await mehmet.seatState(may2, '2-4A')).toBe('available');
    expect((await mehmet.holdAndBook(may2, '2-4A')).status).toBe(201);
    expect((await mehmet.holdAndBook(may1, '2-4A')).status).toBe(409);
  });
});

describe('Choosing a seat holds it for 10 minutes', () => {
  test('others see it as held, and I see it as selected', async () => {
    const trip = await railway.trip('2026-05-03', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    const { status, body } = await ayse.hold(trip, '2-4A');

    expect(status).toBe(201);
    expect(new Date(body.hold.holdExpiresAt).getTime() - server.clock.now().getTime()).toBe(10 * 60_000);
    expect(seatIn(body.seatMap, '2-4A')?.state).toBe('selected');
    expect(await mehmet.seatState(trip, '2-4A')).toBe('held');
    expect(await server.guest().seatState(trip, '2-4A')).toBe('held');
    expect((await mehmet.hold(trip, '2-4A')).body.error.code).toBe('SEAT_TAKEN');
  });

  test('after 10 minutes the seat is free again and someone else can take it', async () => {
    const trip = await railway.trip('2026-05-04', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-4A');

    server.clock.passMinutes(9.9);
    expect((await mehmet.hold(trip, '2-4A')).status).toBe(409);
    server.clock.passMinutes(0.1);
    expect(await ayse.seatState(trip, '2-4A')).toBe('available');
    expect((await mehmet.holdAndBook(trip, '2-4A')).status).toBe(201);
  });

  test('a seat cannot be booked with a hold that has run out', async () => {
    const trip = await railway.trip('2026-05-05', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-4A');
    server.clock.passMinutes(10);

    const late = await ayse.book([{ tripId: trip, seatIds: ['2-4A'] }]);
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('HOLD_EXPIRED');
    expect(late.body.error.message).toBe(
      'Your 10-minute hold has run out. Seat 2-4A is free again, so you can choose it once more.',
    );

    await mehmet.hold(trip, '2-4A');
    const tooLate = await ayse.book([{ tripId: trip, seatIds: ['2-4A'] }]);
    expect(tooLate.body.error.code).toBe('SEAT_TAKEN');
    expect(seatIn(tooLate.body.error.seatMaps[0], '2-4A')?.state).toBe('held');
  });

  test('choosing the same seat again does not stretch the 10 minutes', async () => {
    const trip = await railway.trip('2026-05-06', '06:00');
    const ayse = await server.person();
    const before = await ayse.hold(trip, '2-4A');
    server.clock.passMinutes(5);
    const again = await ayse.hold(trip, '2-4A');

    expect(again.status).toBe(201);
    expect(again.body.hold.holdExpiresAt).toBe(before.body.hold.holdExpiresAt);
  });

  test('letting go of a seat frees it at once, but only my own', async () => {
    const trip = await railway.trip('2026-05-07', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-4A');

    await mehmet.delete(`/trips/${trip}/holds/2-4A`);
    expect(await ayse.seatState(trip, '2-4A')).toBe('selected');
    await ayse.delete(`/trips/${trip}/holds/2-4A`);
    expect(await mehmet.seatState(trip, '2-4A')).toBe('available');
  });

  test('the clean-up removes holds that ran out, and nothing else', async () => {
    const trip = await railway.trip('2026-05-25', '06:00');
    const ayse = await server.person();
    await ayse.holdAndBook(trip, '2-1A');
    await ayse.hold(trip, '2-1B');
    server.clock.passMinutes(5);
    await ayse.hold(trip, '2-1C');
    server.clock.passMinutes(5);
    await removeExpiredHolds(server.ctx);
    const left = await server.prisma.seatClaim.findMany({ where: { tripId: trip }, orderBy: { seatId: 'asc' } });
    expect(left.map((claim) => [claim.seatId, claim.state])).toEqual([
      ['2-1A', 'BOOKED'],
      ['2-1C', 'HELD'],
    ]);
  });

  test('one person can hold up to 6 seats on a trip', async () => {
    const trip = await railway.trip('2026-05-08', '06:00');
    const ayse = await server.person();
    for (const seat of ['2-1A', '2-1B', '2-1C', '2-1D', '2-2A', '2-2B']) expect((await ayse.hold(trip, seat)).status).toBe(201);
    expect((await ayse.hold(trip, '2-2C')).body.error.code).toBe('TOO_MANY_SEATS');
    expect((await ayse.hold(trip, '2-1A')).status).toBe(201);
  });

  test('changing to another seat frees the old one in the same step, even at the limit of 6', async () => {
    const trip = await railway.trip('2026-05-26', '06:00');
    const ayse = await server.person();
    for (const seat of ['2-1A', '2-1B', '2-1C', '2-1D', '2-2A', '2-2B']) await ayse.hold(trip, seat);

    const moved = await ayse.hold(trip, '2-5A', '2-1A');
    expect(moved.status).toBe(201);
    expect(seatIn(moved.body.seatMap, '2-5A')?.state).toBe('selected');
    expect(seatIn(moved.body.seatMap, '2-1A')?.state).toBe('available');
  });

  test('whoever cannot get the new seat keeps the old one', async () => {
    const trip = await railway.trip('2026-05-27', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-4A');
    await mehmet.hold(trip, '2-4B');

    const lost = await ayse.hold(trip, '2-4B', '2-4A');
    expect(lost.body.error.code).toBe('SEAT_TAKEN');
    expect(seatIn(lost.body.error.seatMaps[0], '2-4A')?.state).toBe('selected');
    // Nor can anyone use this to throw another passenger out of a seat.
    await ayse.hold(trip, '2-4C', '2-4B');
    expect(await mehmet.seatState(trip, '2-4B')).toBe('selected');
  });

  test('only seats that exist on the train, and trains that have not left', async () => {
    const trip = await railway.trip('2026-05-09', '06:00');
    const ayse = await server.person();
    expect((await ayse.hold(trip, '1-4D')).status).toBe(404); // first class has no seat D
    expect((await ayse.hold(trip, '9-1A')).status).toBe(404);
    expect((await ayse.hold(trip, 'nonsense')).status).toBe(400);
    expect((await ayse.hold(999_999, '2-4A')).status).toBe(404);

    const soon = await railway.trip('2026-04-20', '11:00');
    await ayse.hold(soon, '2-4A');
    server.clock.set('2026-04-20', '11:00');
    expect((await ayse.hold(soon, '2-4B')).body.error.code).toBe('TRIP_DEPARTED');
    expect((await ayse.book([{ tripId: soon, seatIds: ['2-4A'] }])).body.error.code).toBe('TRIP_DEPARTED');
  });
});

describe('Cancelling', () => {
  test('frees only that booking, keeps it in history, and the seat can be booked again immediately', async () => {
    const trip = await railway.trip('2026-05-10', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    const mine = (await ayse.holdAndBook(trip, '2-4A')).body.booking;
    const other = (await ayse.holdAndBook(trip, '2-4B')).body.booking;

    const cancelled = await ayse.post(`/bookings/${mine.reference}/cancel`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.status).toBe('CANCELLED');
    expect(await ayse.seatState(trip, '2-4B')).toBe('booked');

    expect((await mehmet.holdAndBook(trip, '2-4A')).status).toBe(201);

    const history = (await ayse.get('/bookings')).body.bookings;
    expect(history.map((row: any) => [row.reference, row.status])).toEqual([
      [other.reference, 'CONFIRMED'],
      [mine.reference, 'CANCELLED'],
    ]);
    expect(history[1].legs[0].tickets[0].seatId).toBe('2-4A');
  });

  test('cancelling twice does not take the seat from the next passenger', async () => {
    const trip = await railway.trip('2026-05-11', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    const { reference } = (await ayse.holdAndBook(trip, '2-4A')).body.booking;
    await ayse.post(`/bookings/${reference}/cancel`);
    await mehmet.holdAndBook(trip, '2-4A');

    expect((await ayse.post(`/bookings/${reference}/cancel`)).status).toBe(200);
    expect(await ayse.seatState(trip, '2-4A')).toBe('booked');
  });

  test('is not possible after the train has left', async () => {
    const trip = await railway.trip('2026-04-21', '06:00');
    const ayse = await server.person();
    const { reference, canCancel } = (await ayse.holdAndBook(trip, '2-4A')).body.booking;
    expect(canCancel).toBe(true);
    server.clock.set('2026-04-21', '06:00');

    const answer = await ayse.post(`/bookings/${reference}/cancel`);
    expect(answer.status).toBe(409);
    expect(answer.body.error.code).toBe('TRIP_DEPARTED');
    expect((await ayse.get(`/bookings/${reference}`)).body.booking).toMatchObject({ status: 'CONFIRMED', canCancel: false });
  });

  test('nobody can see or cancel someone else’s booking', async () => {
    const trip = await railway.trip('2026-05-12', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    const { reference } = (await ayse.holdAndBook(trip, '2-4A')).body.booking;

    expect((await mehmet.get(`/bookings/${reference}`)).status).toBe(404);
    expect((await mehmet.post(`/bookings/${reference}/cancel`)).status).toBe(404);
    expect((await mehmet.get('/bookings')).body.bookings).toEqual([]);
    expect(await ayse.seatState(trip, '2-4A')).toBe('booked');
  });
});

describe('All or nothing', () => {
  test('if one of three seats is lost, none are booked and the other two stay on hold', async () => {
    const trip = await railway.trip('2026-05-13', '06:00');
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-1A');
    server.clock.passMinutes(8);
    await ayse.hold(trip, '2-1B');
    await ayse.hold(trip, '2-1C');
    server.clock.passMinutes(3); // only the first hold has run out
    await mehmet.hold(trip, '2-1A');

    const answer = await ayse.book([{ tripId: trip, seatIds: ['2-1A', '2-1B', '2-1C'] }]);
    expect(answer.status).toBe(409);
    expect(answer.body.error.seats).toEqual([{ tripId: trip, seatId: '2-1A' }]);
    expect(await ayse.seatState(trip, '2-1B')).toBe('selected');
    expect((await ayse.get('/bookings')).body.bookings).toEqual([]);
    expect(await server.prisma.ticket.count({ where: { tripId: trip } })).toBe(0);
    expect(await server.prisma.passenger.count({ where: { booking: { tickets: { none: {} } } } })).toBe(0);
  });

  test('a return journey is one booking, with both trips or neither', async () => {
    const out = await railway.trip('2026-05-14', '06:00');
    const back = await railway.trip('2026-05-16', '18:00', { back: true });
    const ayse = await server.person();
    const legs = [
      { tripId: out, seatIds: ['2-4A', '2-4B'] },
      { tripId: back, seatIds: ['1-2A', '1-2B'] },
    ];
    for (const { tripId, seatIds } of legs) for (const seat of seatIds.slice(0, 1)) await ayse.hold(tripId, seat);
    expect((await ayse.book(legs)).status).toBe(409); // second passenger's seats were never chosen
    expect(await ayse.seatState(out, '2-4A')).toBe('selected');

    await ayse.hold(out, '2-4B');
    await ayse.hold(back, '1-2B');
    const { booking } = (await ayse.book(legs)).body;
    expect(booking.legs.map((leg: any) => leg.tickets.map((t: any) => `${t.passenger.firstName} ${t.seatId}`))).toEqual([
      ['PassengerA 2-4A', 'PassengerB 2-4B'],
      ['PassengerA 1-2A', 'PassengerB 1-2B'],
    ]);
    expect(new Set(booking.legs.flatMap((leg: any) => leg.tickets.map((t: any) => t.code))).size).toBe(4);

    await ayse.post(`/bookings/${booking.reference}/cancel`);
    expect(await ayse.seatState(out, '2-4A')).toBe('available');
    expect(await ayse.seatState(back, '1-2B')).toBe('available');
  });

  test('a return trip must go back, after the first train has arrived', async () => {
    const out = await railway.trip('2026-05-17', '06:00'); // arrives 10:00
    const alsoOut = await railway.trip('2026-05-18', '06:00');
    const { id: secondTrain } = (await railway.admin.post('/admin/trains', { code: 'T-2', name: 'Second' })).body.train;
    const tooEarly = await railway.trip('2026-05-17', '09:00', { back: true, trainId: secondTrain });
    const ayse = await server.person();
    const book = (tripId: number) => ayse.book([{ tripId: out, seatIds: ['2-4A'] }, { tripId, seatIds: ['2-4A'] }]);

    expect((await book(alsoOut)).body.error.message).toContain('must go back');
    expect((await book(tooEarly)).body.error.message).toContain('leaves before you arrive');
  });

  test('every passenger needs exactly one seat', async () => {
    const trip = await railway.trip('2026-05-19', '06:00');
    const ayse = await server.person();
    await ayse.hold(trip, '2-4A');
    const twoPeople = [{ firstName: 'A', lastName: 'B' }, { firstName: 'C', lastName: 'D' }];
    expect((await ayse.book([{ tripId: trip, seatIds: ['2-4A'] }], { passengers: twoPeople })).status).toBe(400);
    expect((await ayse.book([{ tripId: trip, seatIds: ['2-4A', '2-4A'] }], { passengers: twoPeople })).status).toBe(400);
    expect(await ayse.seatState(trip, '2-4A')).toBe('selected');
  });
});

describe('Passenger names', () => {
  test('can have Turkish and other Latin letters, but must be readable on the ticket', async () => {
    const trip = await railway.trip('2026-05-28', '06:00');
    const ayse = await server.person();
    await ayse.hold(trip, '2-4A');
    const book = (firstName: string, lastName: string) =>
      ayse.book([{ tripId: trip, seatIds: ['2-4A'] }], { passengers: [{ firstName, lastName }] });

    const refused = await book('عمر', 'Yılmaz');
    expect(refused.status).toBe(400);
    expect(refused.body.error.fields['passengers.0.firstName']).toBe('Use Latin letters, as on the ID card or passport.');
    expect((await book('123', 'Yılmaz')).status).toBe(400);
    expect((await book(' ', 'Yılmaz')).body.error.fields['passengers.0.firstName']).toBe('Enter the first name.');

    // The first name arrives with its accents as separate signs, and is stored as normal letters.
    const { booking } = (await book(' Şule İrem '.normalize('NFD'), "O’Neil-Çağlayan")).body;
    expect(booking.legs[0].tickets[0].passenger).toEqual({ firstName: 'Şule İrem', lastName: "O’Neil-Çağlayan" });
  });
});

describe('Prices and payment', () => {
  test('the server calculates the price and ignores one sent by the browser', async () => {
    const trip = await railway.trip('2026-05-20', '10:00', { basePriceKurus: 95_000 });
    const ayse = await server.person();
    await ayse.post(`/trips/${trip}/holds`, { seatId: '1-1A', priceKurus: 1 });
    await ayse.hold(trip, '2-4A');
    const holds = (await ayse.get(`/holds?trips=${trip}`)).body;
    expect(holds.totalKurus).toBe(152_000 + 95_000); // first class is 1.6 times standard

    const { booking } = (await ayse.book([{ tripId: trip, seatIds: ['1-1A', '2-4A'] }], { totalKurus: 1, price: 1 })).body;
    expect(booking.totalKurus).toBe(247_000);
    expect(booking.legs[0].tickets.map((ticket: any) => ticket.priceKurus)).toEqual([152_000, 95_000]);
  });

  test('a price change during checkout does not change what I was promised', async () => {
    const trip = await railway.trip('2026-05-21', '10:00', { basePriceKurus: 95_000 });
    const [ayse, mehmet] = [await server.person(), await server.person()];
    await ayse.hold(trip, '2-4A');
    await railway.admin.patch(`/admin/trips/${trip}`, { basePriceKurus: 120_000 });

    expect((await ayse.book([{ tripId: trip, seatIds: ['2-4A'] }])).body.booking.totalKurus).toBe(95_000);
    expect((await mehmet.holdAndBook(trip, '2-4B')).body.booking.totalKurus).toBe(120_000);
  });

  test('a declined payment books nothing and keeps the seats on hold', async () => {
    const trip = await railway.trip('2026-05-22', '10:00');
    const ayse = await server.person();
    await ayse.hold(trip, '2-4A');
    const legs = [{ tripId: trip, seatIds: ['2-4A'] }];

    const declined = await ayse.book(legs, { payment: { simulate: 'decline' } });
    expect(declined.status).toBe(402);
    expect((await ayse.get('/bookings')).body.bookings).toEqual([]);
    expect(await ayse.seatState(trip, '2-4A')).toBe('selected');
    expect((await ayse.book(legs)).status).toBe(201);
  });

  test('card details are refused', async () => {
    const trip = await railway.trip('2026-05-23', '10:00');
    const ayse = await server.person();
    await ayse.hold(trip, '2-4A');
    const payment = { simulate: 'approve', cardNumber: '4111111111111111' };
    expect((await ayse.book([{ tripId: trip, seatIds: ['2-4A'] }], { payment })).status).toBe(400);
  });
});

describe('Guests', () => {
  test('can look at trips and seats, but need an account to choose or book one', async () => {
    const trip = await railway.trip('2026-05-24', '10:00');
    const guest = server.guest();
    expect((await guest.get('/trips?from=IST&to=ANK&date=2026-05-24')).body.outbound.trips).toHaveLength(1);
    expect((await guest.get(`/trips/${trip}/seats`)).status).toBe(200);

    for (const answer of [
      await guest.hold(trip, '2-4A'),
      await guest.book([{ tripId: trip, seatIds: ['2-4A'] }]),
      await guest.get('/bookings'),
      await guest.get('/holds'),
    ]) {
      expect(answer.status).toBe(401);
      expect(answer.body.error.code).toBe('LOGIN_REQUIRED');
    }
  });
});
