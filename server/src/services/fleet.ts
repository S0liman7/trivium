import type { SeatClass } from '@prisma/client';
import type { Context } from '../context.ts';
import { seatId, seatsInCarriage } from '../domain/seat-layout.ts';
import { conflict, notFound } from '../lib/errors.ts';
import { isStillInUse } from '../lib/prisma.ts';
import type { Db } from '../lib/prisma.ts';

/** Adds a carriage with all its seats. */
export async function addCarriage(db: Db, trainId: number, number: number, seatClass: SeatClass) {
  const carriage = await db.carriage.create({ data: { trainId, number, seatClass } });
  await db.seat.createMany({
    data: seatsInCarriage(seatClass).map(({ row, letter, position }) => ({
      trainId,
      carriageId: carriage.id,
      id: seatId(number, row, letter),
      row,
      letter,
      position,
    })),
  });
  return carriage;
}

async function findCarriage(ctx: Context, carriageId: number) {
  const carriage = await ctx.prisma.carriage.findUnique({
    where: { id: carriageId },
    include: { train: { include: { _count: { select: { carriages: true } } } } },
  });
  if (!carriage) throw notFound('This carriage does not exist.');
  return carriage;
}

/**
 * Takes a carriage's seats away, unless someone holds or booked one on a trip that has not left.
 * Trips that already left do not stand in the way: their tickets keep the seat number.
 */
async function changeSeats<T>(ctx: Context, carriageId: number, change: (db: Db) => Promise<T>): Promise<T> {
  try {
    return await ctx.prisma.$transaction(async (tx) => {
      const now = ctx.now();
      await tx.seatClaim.deleteMany({
        where: {
          seat: { carriageId },
          OR: [{ trip: { departureAt: { lte: now } } }, { state: 'HELD', holdExpiresAt: { lte: now } }],
        },
      });
      await tx.seat.deleteMany({ where: { carriageId } });
      return change(tx);
    });
  } catch (error) {
    if (!isStillInUse(error)) throw error;
    throw conflict('STILL_IN_USE', 'Seats in this carriage are held or booked on coming trips, so it cannot be changed.');
  }
}

export async function changeCarriageClass(ctx: Context, carriageId: number, seatClass: SeatClass) {
  const { trainId, number, ...carriage } = await findCarriage(ctx, carriageId);
  if (carriage.seatClass === seatClass) return;
  await changeSeats(ctx, carriageId, async (tx) => {
    await tx.carriage.delete({ where: { id: carriageId } });
    await addCarriage(tx, trainId, number, seatClass);
  });
}

/** Only the last carriage can go, so carriages stay numbered 1, 2, 3 from the engine. */
export async function removeCarriage(ctx: Context, carriageId: number) {
  const { number, train } = await findCarriage(ctx, carriageId);
  if (number !== train._count.carriages) {
    throw conflict('NOT_LAST_CARRIAGE', 'Only the last carriage of a train can be removed.');
  }
  if (number === 1) throw conflict('NOT_LAST_CARRIAGE', 'A train needs at least one carriage.');
  await changeSeats(ctx, carriageId, (tx) => tx.carriage.delete({ where: { id: carriageId } }));
}
