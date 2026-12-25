import { Router } from 'express';
import { z } from 'zod';
import type { Context } from '../context.ts';
import { idParam, parse } from '../lib/http.ts';
import { currentUser } from '../services/auth.ts';
import { cancelBooking, createBooking, getBooking, listBookings } from '../services/bookings.ts';
import { holdSeat, listHolds, MAX_SEATS_PER_TRIP, releaseSeat } from '../services/holds.ts';
import { getSeatMap } from '../services/seat-map.ts';
import { ticketsPdf } from '../services/ticket-pdf.ts';

const seatId = z.string().regex(/^\d{1,2}-\d{1,2}[A-D]$/, 'Not a seat number.');
// Tickets carry the name in Latin letters, as ID cards and passports do. Ç, Ğ, İ, Ö, Ş and Ü are fine.
const personName = (message: string) =>
  z
    .string()
    .trim()
    .normalize('NFC') // some keyboards send "Ş" as an S and a separate cedilla
    .min(1, message)
    .max(60, 'Use at most 60 letters.')
    .regex(/^\p{Script=Latin}[\p{Script=Latin}\p{M} .'’-]*$/u, 'Use Latin letters, as on the ID card or passport.');

const bookingBody = z.object({
  legs: z.array(z.object({ tripId: z.int().positive(), seatIds: z.array(seatId).min(1).max(MAX_SEATS_PER_TRIP) })).min(1).max(2),
  passengers: z
    .array(z.object({ firstName: personName('Enter the first name.'), lastName: personName('Enter the last name.') }))
    .min(1)
    .max(MAX_SEATS_PER_TRIP),
  contact: z.object({
    email: z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.')),
    phone: z.string().trim().regex(/^\+?[\d ()-]{7,20}$/, 'Enter a valid phone number.').optional(),
  }),
  // Strict: a request that carries card details is refused, not quietly accepted.
  payment: z.strictObject({ simulate: z.enum(['approve', 'decline']) }),
  requestId: z.uuid().optional(),
});
const holdsQuery = z.object({
  trips: z
    .string()
    .regex(/^\d+(,\d+)*$/)
    .transform((list) => list.split(',').map(Number))
    .optional(),
});
const referenceParam = z.object({ reference: z.string().trim().toUpperCase().max(20) });
const holdParams = z.object({ id: idParam.shape.id, seatId });
const holdBody = z.object({ seatId, replaces: seatId.optional() });

/** Choosing seats and booking them. All of it needs an account. */
export function bookingRoutes(ctx: Context): Router {
  const router = Router();

  router.get('/holds', async (req, res) => {
    const user = currentUser(req);
    res.json(await listHolds(ctx, user.id, parse(holdsQuery, req.query).trips));
  });

  router.post('/trips/:id/holds', async (req, res) => {
    const user = currentUser(req);
    const { id } = parse(idParam, req.params);
    const wanted = parse(holdBody, req.body);
    const claim = await holdSeat(ctx, user.id, id, wanted.seatId, wanted.replaces);
    res.status(201).json({
      hold: { tripId: id, seatId: claim.seatId, priceKurus: claim.priceKurus, holdExpiresAt: claim.holdExpiresAt },
      seatMap: await getSeatMap(ctx, id, user.id),
    });
  });

  router.delete('/trips/:id/holds/:seatId', async (req, res) => {
    const user = currentUser(req);
    const params = parse(holdParams, req.params);
    await releaseSeat(ctx, user.id, params.id, params.seatId);
    res.json({ seatMap: await getSeatMap(ctx, params.id, user.id) });
  });

  router.get('/bookings', async (req, res) => {
    res.json({ bookings: await listBookings(ctx, currentUser(req).id) });
  });

  router.post('/bookings', async (req, res) => {
    const user = currentUser(req);
    res.status(201).json({ booking: await createBooking(ctx, user.id, parse(bookingBody, req.body)) });
  });

  router.get('/bookings/:reference', async (req, res) => {
    const user = currentUser(req);
    res.json({ booking: await getBooking(ctx, user.id, parse(referenceParam, req.params).reference) });
  });

  router.get('/bookings/:reference/tickets.pdf', async (req, res) => {
    const user = currentUser(req);
    const booking = await getBooking(ctx, user.id, parse(referenceParam, req.params).reference);
    const pdf = await ticketsPdf(booking);
    res.attachment(`Trivium-${booking.reference}.pdf`).type('application/pdf').send(pdf);
  });

  router.post('/bookings/:reference/cancel', async (req, res) => {
    const user = currentUser(req);
    res.json({ booking: await cancelBooking(ctx, user.id, parse(referenceParam, req.params).reference) });
  });

  return router;
}
