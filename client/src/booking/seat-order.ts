import type { SeatOnMap } from '../lib/api';

/** Which passenger sits where: the first seat belongs to the first passenger. Null is no seat yet. */
export type SeatOrder = (string | null)[];

/**
 * Matches the order the passengers chose with the seats that are really on hold. A seat that is on
 * hold but has no passenger yet (chosen in another tab, or before a refresh) goes to the next
 * passenger without one. What is left over is `extra`.
 */
export function arrangeSeats(chosen: SeatOrder, onHold: readonly string[], passengers: number): { seats: SeatOrder; extra: string[] } {
  const seats = Array.from({ length: passengers }, (_, i) => {
    const seat = chosen[i];
    return seat && onHold.includes(seat) ? seat : null;
  });
  const extra: string[] = [];
  for (const seat of onHold) {
    if (seats.includes(seat)) continue;
    const gap = seats.indexOf(null);
    if (gap >= 0) seats[gap] = seat;
    else extra.push(seat);
  }
  return { seats, extra };
}

/** A seat being chosen or given up right now, before the server has answered. */
export type Change = { add?: string | undefined; remove?: string | undefined };

/** The seats on hold once every change has gone through, in the order they were clicked. */
export function seatsAfter(onHold: readonly string[], changes: readonly Change[]): string[] {
  const seats = new Set(onHold);
  for (const { add, remove } of changes) {
    if (remove) seats.delete(remove);
    if (add) seats.add(add);
  }
  return [...seats];
}

/** The seats of a carriage, row by row from the front, with where the aisle runs. */
export function carriageRows(seats: readonly SeatOnMap[]): { rows: SeatOnMap[][]; aisleBefore: number } {
  const byRow = new Map<number, SeatOnMap[]>();
  for (const seat of seats) byRow.set(seat.row, [...(byRow.get(seat.row) ?? []), seat]);
  const rows = [...byRow.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, row]) => row.sort((a, b) => a.letter.localeCompare(b.letter)));
  // 2+2 seats are window, aisle | aisle, window. 1+2 seats are window | aisle, window.
  const aisleBefore = (rows[0] ?? []).findLastIndex((seat) => seat.position === 'AISLE');
  return { rows, aisleBefore };
}

type Step = [rows: number, letters: number];
/** Upright: the front of the train is at the top and seat A on the left. */
const UPRIGHT: Record<string, Step> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
/** Lying: the front is on the right and seat A at the top. */
const LYING: Record<string, Step> = { ArrowRight: [-1, 0], ArrowLeft: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** Where a key press leads from a seat. Null when the key means nothing here; the edges stop it. */
export function seatInDirection(rows: SeatOnMap[][], from: string, key: string, ctrl: boolean, lying: boolean): SeatOnMap | null {
  const row = rows.findIndex((seats) => seats.some((seat) => seat.id === from));
  const line = rows[row];
  if (!line) return null;
  const place = line.findIndex((seat) => seat.id === from);
  if (key === 'Home') return (ctrl ? rows[0]! : line)[0]!;
  if (key === 'End') return (ctrl ? rows.at(-1)! : line).at(-1)!;
  const step = (lying ? LYING : UPRIGHT)[key];
  if (!step) return null;
  const nextRow = rows[Math.min(rows.length - 1, Math.max(0, row + step[0]))]!;
  return nextRow[Math.min(nextRow.length - 1, Math.max(0, place + step[1]))]!;
}
