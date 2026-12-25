import { describe, expect, it } from 'vitest';
import { arrangeSeats, carriageRows, seatInDirection, seatsAfter } from '../src/booking/seat-order';
import type { SeatOnMap } from '../src/lib/api';

/** The seats of a carriage, shuffled, because the order of the API should not matter. */
function carriage(number: number, rows: number, letters: Record<string, SeatOnMap['position']>): SeatOnMap[] {
  const seats = Array.from({ length: rows }, (_, i) => i + 1).flatMap((row) =>
    Object.entries(letters).map(([letter, position]) => ({ id: `${number}-${row}${letter}`, row, letter, position, state: 'available' as const })),
  );
  return seats.sort((a, b) => a.id.localeCompare(b.id)).reverse();
}
const standard = carriageRows(carriage(2, 12, { A: 'WINDOW', B: 'AISLE', C: 'AISLE', D: 'WINDOW' }));
const first = carriageRows(carriage(1, 9, { A: 'WINDOW', B: 'AISLE', C: 'WINDOW' }));

describe('which passenger sits where', () => {
  it('keeps the order the passengers chose, not the order of the server', () => {
    expect(arrangeSeats(['2-4B', '2-4A'], ['2-4A', '2-4B'], 2)).toEqual({ seats: ['2-4B', '2-4A'], extra: [] });
  });

  it('gives a seat without a passenger to the first one who has none', () => {
    expect(arrangeSeats([null, '2-4A', null], ['2-1A', '2-4A'], 3)).toEqual({ seats: ['2-1A', '2-4A', null], extra: [] });
  });

  it('takes away a seat that is no longer on hold', () => {
    expect(arrangeSeats(['2-4A', '2-4B'], ['2-4B'], 2)).toEqual({ seats: [null, '2-4B'], extra: [] });
  });

  it('reports the seats that are left over when fewer people travel', () => {
    expect(arrangeSeats(['2-4A', '2-4B', '2-4C'], ['2-4A', '2-4B', '2-4C'], 1)).toEqual({ seats: ['2-4A'], extra: ['2-4B', '2-4C'] });
  });
});

describe('clicks the server has not answered yet', () => {
  it('count in the order they were made', () => {
    const [choose, giveUp] = [{ add: '2-4A' }, { remove: '2-4A' }];
    expect(seatsAfter([], [choose, giveUp])).toEqual([]);
    expect(seatsAfter([], [choose, giveUp, choose])).toEqual(['2-4A']);
    expect(seatsAfter(['2-4A'], [giveUp, choose, giveUp])).toEqual([]);
  });

  it('move one passenger from seat to seat and leave the others alone', () => {
    expect(seatsAfter(['2-1A', '2-9D'], [{ add: '2-1B', remove: '2-1A' }, { add: '2-1C', remove: '2-1B' }])).toEqual(['2-9D', '2-1C']);
  });
});

describe('the plan of a carriage', () => {
  it('puts row 10 behind row 9 and the letters in order', () => {
    expect(standard.rows.map((row) => row[0]!.row)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(standard.rows[0]!.map((seat) => seat.id)).toEqual(['2-1A', '2-1B', '2-1C', '2-1D']);
  });

  it('knows where the aisle runs in both classes', () => {
    expect(standard.aisleBefore).toBe(2); // A B | C D
    expect(first.aisleBefore).toBe(1); // A | B C
  });
});

describe('moving between seats with the keyboard', () => {
  const go = (from: string, key: string, { ctrl = false, lying = false } = {}) => seatInDirection(standard.rows, from, key, ctrl, lying)?.id;

  it('follows the picture when the carriage stands upright', () => {
    expect([go('2-4B', 'ArrowUp'), go('2-4B', 'ArrowDown'), go('2-4B', 'ArrowLeft'), go('2-4B', 'ArrowRight')]).toEqual(['2-3B', '2-5B', '2-4A', '2-4C']);
  });

  it('follows the picture when the carriage lies down, with the front on the right', () => {
    const lying = { lying: true };
    expect([go('2-4B', 'ArrowRight', lying), go('2-4B', 'ArrowLeft', lying), go('2-4B', 'ArrowUp', lying), go('2-4B', 'ArrowDown', lying)]).toEqual(['2-3B', '2-5B', '2-4A', '2-4C']);
  });

  it('stops at the walls', () => {
    expect([go('2-1A', 'ArrowUp'), go('2-1A', 'ArrowLeft'), go('2-12D', 'ArrowDown'), go('2-12D', 'ArrowRight')]).toEqual(['2-1A', '2-1A', '2-12D', '2-12D']);
  });

  it('jumps to the ends of the row and of the carriage', () => {
    expect([go('2-4B', 'Home'), go('2-4B', 'End'), go('2-4B', 'Home', { ctrl: true }), go('2-4B', 'End', { ctrl: true })]).toEqual(['2-4A', '2-4D', '2-1A', '2-12D']);
  });

  it('leaves other keys alone', () => {
    expect([go('2-4B', 'Tab'), go('2-4B', 'a'), go('9-9Z', 'ArrowUp')]).toEqual([undefined, undefined, undefined]);
  });
});
