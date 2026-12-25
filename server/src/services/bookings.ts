import type { Prisma } from '@prisma/client';
import type { Context } from '../context.ts';
import { seatPosition } from '../domain/seat-layout.ts';
import { bookingReference, ticketCode } from '../lib/codes.ts';
import { AppError, badRequest, conflict, notFound } from '../lib/errors.ts';
import { assertNotDeparted, SeatsNotFree, seatsNotFreeError } from './holds.ts';
import { getTrip, presentTrip, tripInclude } from './trips.ts';
import type { TripRow } from './trips.ts';

export type NewBooking = {
  /** One trip, or two for a return journey. Seats are in the same order as the passengers. */
  legs: { tripId: number; seatIds: string[] }[];
  passengers: { firstName: string; lastName: string }[];
  contact: { email: string; phone?: string | undefined };
  /** There is no real payment: the person testing chooses whether it succeeds. */
  payment: { simulate: 'approve' | 'decline' };
  requestId?: string | undefined;
};

const bookingInclude = {
  tickets: { include: { passenger: true, trip: { include: tripInclude } }, orderBy: { id: 'asc' } },
} satisfies Prisma.BookingInclude;

type BookingRow = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export type BookingView = ReturnType<typeof presentBooking>;

export function presentBooking(booking: BookingRow, now: Date) {
  const tripIds = [...new Set(booking.tickets.map((ticket) => ticket.tripId))];
  const legs = tripIds
    .map((tripId) => booking.tickets.filter((ticket) => ticket.tripId === tripId))
    .map((tickets) => ({
      trip: presentTrip(tickets[0]!.trip, now),
      tickets: tickets.map(({ code, seatId, seatClass, priceKurus, passenger }) => ({
        code,
        seatId,
        seatClass,
        position: seatPosition(seatClass, seatId.slice(-1)),
        priceKurus,
        passenger: { firstName: passenger.firstName, lastName: passenger.lastName },
      })),
    }))
    .sort((a, b) => a.trip.departureAt.localeCompare(b.trip.departureAt));
  return {
    reference: booking.reference,
    status: booking.status,
    createdAt: booking.createdAt.toISOString(),
    cancelledAt: booking.cancelledAt?.toISOString() ?? null,
    contact: { email: booking.contactEmail, phone: booking.contactPhone },
    totalKurus: booking.totalKurus,
    canCancel: booking.status === 'CONFIRMED' && legs.every((leg) => !leg.trip.departed),
    legs,
  };
}

function checkLegs(trips: TripRow[], input: NewBooking, now: Date): void {
  for (const trip of trips) assertNotDeparted(trip, now);
  for (const { seatIds } of input.legs) {
    if (seatIds.length !== input.passengers.length || new Set(seatIds).size !== seatIds.length) {
      throw badRequest('Choose one seat for each passenger.');
    }
  }
  const [outbound, inbound] = trips;
  if (outbound && inbound) {
    const goesBack = inbound.route.fromId === outbound.route.toId && inbound.route.toId === outbound.route.fromId;
    if (!goesBack) throw badRequest('The return trip must go back to where you started.');
    if (inbound.departureAt <= outbound.arrivalAt) {
      throw badRequest('The return train leaves before you arrive. Please choose a later one.');
    }
  }
}

/**
 * Turns held seats into a booking. Everything happens in one transaction: either every seat, every
 * passenger and the payment succeed, or nothing is saved.
 */
export async function createBooking(ctx: Context, userId: number, input: NewBooking): Promise<BookingView> {
  const findRepeat = () =>
    input.requestId
      ? ctx.prisma.booking.findUnique({
          where: { userId_requestId: { userId, requestId: input.requestId } },
          include: bookingInclude,
        })
      : null;
  const repeat = await findRepeat();
  if (repeat) return presentBooking(repeat, ctx.now());

  const trips = await Promise.all(input.legs.map((leg) => getTrip(ctx.prisma, leg.tripId)));
  checkLegs(trips, input, ctx.now());

  try {
    const booking = await ctx.prisma.$transaction(async (tx) => {
      const now = ctx.now();
      // A write comes first here too, so SQLite locks the database for this transaction.
      const { id } = await tx.booking.create({
        data: {
          reference: bookingReference(),
          userId,
          contactEmail: input.contact.email,
          contactPhone: input.contact.phone ?? null,
          totalKurus: 0,
          requestId: input.requestId ?? null,
          createdAt: now,
        },
      });

      // Only seats this person is holding, and whose hold has not run out, can be booked.
      for (const { tripId, seatIds } of input.legs) {
        const { count } = await tx.seatClaim.updateMany({
          where: { tripId, seatId: { in: seatIds }, userId, state: 'HELD', holdExpiresAt: { gt: now } },
          data: { state: 'BOOKED', bookingId: id, holdExpiresAt: null },
        });
        if (count !== seatIds.length) throw new SeatsNotFree();
      }

      // The price is the one the server stored when the seat was chosen.
      const claims = await tx.seatClaim.findMany({ where: { bookingId: id } });
      for (const [index, person] of input.passengers.entries()) {
        const passenger = await tx.passenger.create({ data: { bookingId: id, ...person } });
        for (const { tripId, seatIds } of input.legs) {
          const claim = claims.find((row) => row.tripId === tripId && row.seatId === seatIds[index])!;
          await tx.ticket.create({
            data: {
              code: ticketCode(),
              bookingId: id,
              passengerId: passenger.id,
              tripId,
              seatId: claim.seatId,
              seatClass: claim.seatClass,
              priceKurus: claim.priceKurus,
            },
          });
        }
      }

      // Last step, so nobody pays for a seat they did not get. Throwing here undoes all of it.
      if (input.payment.simulate === 'decline') {
        throw new AppError(402, 'PAYMENT_DECLINED', 'The payment was declined. Your seats are still on hold, so you can try again.');
      }
      return tx.booking.update({
        where: { id },
        data: { totalKurus: claims.reduce((sum, claim) => sum + claim.priceKurus, 0) },
        include: bookingInclude,
      });
    });
    return presentBooking(booking, ctx.now());
  } catch (error) {
    if (error instanceof AppError) throw error;
    // Pay was pressed twice and the other request finished first: show the booking it made.
    const twin = await findRepeat();
    if (twin) return presentBooking(twin, ctx.now());
    if (error instanceof SeatsNotFree) {
      const wanted = input.legs.flatMap(({ tripId, seatIds }) => seatIds.map((seatId) => ({ tripId, seatId })));
      throw await seatsNotFreeError(ctx, userId, wanted);
    }
    throw error;
  }
}

export async function listBookings(ctx: Context, userId: number): Promise<BookingView[]> {
  const rows = await ctx.prisma.booking.findMany({
    where: { userId },
    include: bookingInclude,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return rows.map((row) => presentBooking(row, ctx.now()));
}

async function findOwnBooking(ctx: Context, userId: number, reference: string): Promise<BookingRow> {
  // Someone else's booking gets the same answer as one that does not exist.
  const booking = await ctx.prisma.booking.findFirst({ where: { reference, userId }, include: bookingInclude });
  if (!booking) throw notFound('We could not find this booking.');
  return booking;
}

export async function getBooking(ctx: Context, userId: number, reference: string): Promise<BookingView> {
  return presentBooking(await findOwnBooking(ctx, userId, reference), ctx.now());
}

/** Frees this booking's seats and keeps the booking itself as history. Cancelling twice is harmless. */
export async function cancelBooking(ctx: Context, userId: number, reference: string): Promise<BookingView> {
  const booking = await findOwnBooking(ctx, userId, reference);
  if (booking.status === 'CONFIRMED') {
    if (!presentBooking(booking, ctx.now()).canCancel) {
      throw conflict('TRIP_DEPARTED', 'This booking cannot be cancelled any more because the train has left.');
    }
    await ctx.prisma.$transaction(async (tx) => {
      await tx.booking.updateMany({
        where: { id: booking.id, status: 'CONFIRMED' },
        data: { status: 'CANCELLED', cancelledAt: ctx.now() },
      });
      await tx.seatClaim.deleteMany({ where: { bookingId: booking.id } });
    });
  }
  return getBooking(ctx, userId, reference);
}
