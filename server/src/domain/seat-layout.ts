import type { SeatClass, SeatPosition } from '@prisma/client';

/**
 * The seats in each kind of carriage. They match the Seat_* nodes in carriage-first.glb and
 * carriage-standard.glb one for one; test/models.test.ts checks that.
 */
const LAYOUTS: Record<SeatClass, { rows: number; seats: [letter: string, position: SeatPosition][] }> = {
  FIRST: {
    rows: 9,
    seats: [
      ['A', 'WINDOW'],
      ['B', 'AISLE'],
      ['C', 'WINDOW'],
    ],
  },
  STANDARD: {
    rows: 12,
    seats: [
      ['A', 'WINDOW'],
      ['B', 'AISLE'],
      ['C', 'AISLE'],
      ['D', 'WINDOW'],
    ],
  },
};

export type SeatInLayout = { row: number; letter: string; position: SeatPosition };

export function seatsInCarriage(seatClass: SeatClass): SeatInLayout[] {
  const { rows, seats } = LAYOUTS[seatClass];
  return Array.from({ length: rows }, (_, i) =>
    seats.map(([letter, position]) => ({ row: i + 1, letter, position })),
  ).flat();
}

export function seatCount(seatClass: SeatClass): number {
  return LAYOUTS[seatClass].rows * LAYOUTS[seatClass].seats.length;
}

export function seatPosition(seatClass: SeatClass, letter: string): SeatPosition {
  return LAYOUTS[seatClass].seats.find(([name]) => name === letter)?.[1] ?? 'AISLE';
}

/** Carriage 2, row 4, letter A -> "2-4A". */
export function seatId(carriage: number, row: number, letter: string): string {
  return `${carriage}-${row}${letter}`;
}
