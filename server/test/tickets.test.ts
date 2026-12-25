import { afterAll, beforeAll, expect, test } from 'vitest';
import { createRailway, startServer } from './helpers.ts';
import type { Browser, Railway, TestServer } from './helpers.ts';

let server: TestServer;
let railway: Railway;
let ayse: Browser;
let reference: string;

/** A return journey for two people, so four tickets. */
beforeAll(async () => {
  server = await startServer();
  railway = await createRailway(server);
  ayse = await server.person();
  const legs = [
    { tripId: await railway.trip('2026-05-01', '22:00', { arrivalAt: '2026-05-02T05:30:00+03:00' }), seatIds: ['2-4A', '2-4B'] },
    { tripId: await railway.trip('2026-05-03', '18:00', { back: true }), seatIds: ['1-9A', '2-12D'] },
  ];
  for (const { tripId, seatIds } of legs) for (const seat of seatIds) await ayse.hold(tripId, seat);
  const passengers = [
    { firstName: 'Şule İrem', lastName: 'Çağlayangöğüsoğlu-Yıldırımkaraosmanoğlu' },
    { firstName: 'Ğ', lastName: 'Ü' },
  ];
  reference = (await ayse.book(legs, { passengers })).body.booking.reference;
});
afterAll(() => server?.close());

test('the PDF has one page for each passenger on each trip', async () => {
  const pdf = await ayse.download(`/bookings/${reference}/tickets.pdf`);
  expect(pdf.status).toBe(200);
  expect(pdf.headers.get('content-type')).toBe('application/pdf');
  expect(pdf.headers.get('content-disposition')).toBe(`attachment; filename=Trivium-${reference}.pdf`);
  expect(pdf.bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.bytes.toString('latin1').match(/\/Type \/Page\b(?!s)/g)).toHaveLength(4);
});

test('each ticket says whether its seat is at the window', async () => {
  const { legs } = (await ayse.get(`/bookings/${reference}`)).body.booking;
  expect(legs.map((leg: any) => leg.tickets.map((ticket: any) => [ticket.seatId, ticket.position]))).toEqual([
    [['2-4A', 'WINDOW'], ['2-4B', 'AISLE']],
    [['1-9A', 'WINDOW'], ['2-12D', 'WINDOW']],
  ]);
});

test('only the person who booked can download it', async () => {
  const mehmet = await server.person();
  expect((await mehmet.download(`/bookings/${reference}/tickets.pdf`)).status).toBe(404);
  expect((await server.guest().download(`/bookings/${reference}/tickets.pdf`)).status).toBe(401);
});

test('a cancelled booking has no tickets to download', async () => {
  await ayse.post(`/bookings/${reference}/cancel`);
  const answer = await ayse.get(`/bookings/${reference}/tickets.pdf`);
  expect(answer.status).toBe(409);
  expect(answer.body.error.code).toBe('BOOKING_CANCELLED');
});
