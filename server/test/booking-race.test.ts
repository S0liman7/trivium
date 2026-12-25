import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createRailway, seatIn, startServer } from './helpers.ts';
import type { Railway, TestServer } from './helpers.ts';

/**
 * Two servers share one database file, each with its own connection. People are spread over both,
 * so these tests only pass if the database itself decides who wins, not the order inside one program.
 */
let first: TestServer;
let second: TestServer;
let railway: Railway;

beforeAll(async () => {
  first = await startServer();
  second = await startServer({ database: first.database, clock: first.clock });
  railway = await createRailway(first);
});
afterAll(async () => {
  await second?.close();
  await first?.close();
});

describe('Two people book the same seat at the same moment', () => {
  test('only one succeeds, 25 times in a row', async () => {
    const trip = await railway.trip('2026-05-01', '06:00');
    const [ayse, mehmet] = [await first.person(), await second.person()];
    const seats = Array.from({ length: 25 }, (_, i) => `2-${Math.floor(i / 4) + 1}${'ABCD'[i % 4]}`);

    for (const seat of seats) {
      const answers = await Promise.all([ayse.holdAndBook(trip, seat), mehmet.holdAndBook(trip, seat)]);
      expect(answers.map((answer) => answer.status).sort(), seat).toEqual([201, 409]);
      const loser = answers.find((answer) => answer.status === 409)!;
      expect(loser.body.error.code).toBe('SEAT_TAKEN');
    }
    expect(await first.prisma.seatClaim.count({ where: { tripId: trip, state: 'BOOKED' } })).toBe(25);
    expect(await first.prisma.ticket.count({ where: { tripId: trip } })).toBe(25);
  });

  test('the person who loses sees a clear message and the updated seat map', async () => {
    const trip = await railway.trip('2026-05-02', '06:00');
    const people = [await first.person(), await second.person()];
    const answers = await Promise.all(people.map((person) => person.holdAndBook(trip, '2-4A')));

    const { error } = answers.find((answer) => answer.status === 409)!.body;
    expect(error.message).toBe('Seat 2-4A was just taken by someone else. Please choose another seat.');
    expect(error.seats).toEqual([{ tripId: trip, seatId: '2-4A' }]);
    expect(error.seatMaps).toHaveLength(1);
    expect(['held', 'booked']).toContain(seatIn(error.seatMaps[0], '2-4A')?.state);
    expect(seatIn(error.seatMaps[0], '2-4B')?.state).toBe('available');
  });

  test('twenty people want one seat: one gets it, nineteen are told it is taken', async () => {
    const trip = await railway.trip('2026-05-03', '06:00');
    const people = await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? first : second).person()));
    const answers = await Promise.all(people.map((person) => person.holdAndBook(trip, '1-1A')));

    expect(answers.filter((answer) => answer.status === 201)).toHaveLength(1);
    expect(answers.filter((answer) => answer.body.error?.code === 'SEAT_TAKEN')).toHaveLength(19);
    expect(await first.prisma.booking.count({ where: { tickets: { some: { tripId: trip } } } })).toBe(1);
  });

  test('the database refuses a second claim on a seat, even if the code were wrong', async () => {
    const trip = await railway.trip('2026-05-04', '06:00');
    const users = await first.prisma.user.findMany({ take: 2 });
    const claim = (userId: number) => ({
      data: {
        tripId: trip,
        trainId: railway.train.id,
        seatId: '2-4A',
        seatClass: 'STANDARD' as const,
        userId,
        state: 'BOOKED' as const,
        priceKurus: 1,
      },
    });
    await first.prisma.seatClaim.create(claim(users[0]!.id));
    await expect(second.prisma.seatClaim.create(claim(users[1]!.id))).rejects.toMatchObject({ code: 'P2002' });
  });
});

test('pressing Pay twice makes one booking', async () => {
  const trip = await railway.trip('2026-05-05', '06:00');
  const person = await first.person();
  await person.hold(trip, '2-4A');
  const requestId = crypto.randomUUID();
  const answers = await Promise.all([1, 2, 3].map(() => person.book([{ tripId: trip, seatIds: ['2-4A'] }], { requestId })));

  expect(answers.map((answer) => answer.status)).toEqual([201, 201, 201]);
  expect(new Set(answers.map((answer) => answer.body.booking.reference)).size).toBe(1);
  expect((await person.get('/bookings')).body.bookings).toHaveLength(1);
});
