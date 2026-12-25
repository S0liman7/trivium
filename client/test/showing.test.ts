import { describe, expect, it } from 'vitest';
import { cardsBetween } from '../src/board/flap-cards';
import { addDays, count, duration, money, seatList, showDate, showDateAndYear, showMoment } from '../src/lib/format';
import { secondsUntil, showTimer } from '../src/lib/useSecondsLeft';

describe('split flaps', () => {
  it('turns digits forward through every number, also past 9', () => {
    expect(cardsBetween('8', '1')).toEqual(['8', '9', '0', '1']);
    expect(cardsBetween('3', '4')).toEqual(['3', '4']);
  });

  it('starts an empty flap three digits earlier', () => {
    expect(cardsBetween('', '1')).toEqual(['', '9', '0', '1']);
  });

  it('shows a few other words on the way, never the first or the last one again', () => {
    const cities = ['ANKARA', 'ESKİŞEHİR', 'KONYA', 'İZMİR', 'ISTANBUL'];
    const cards = cardsBetween('ANKARA', 'KONYA', cities, 160);
    expect([cards[0], cards.at(-1), cards.length]).toEqual(['ANKARA', 'KONYA', 5]);
    expect(new Set(cards).size).toBe(5);
  });

  it('stays still when nothing changes', () => {
    expect(cardsBetween('7', '7')).toEqual(['7']);
    expect(cardsBetween('', '')).toEqual(['']);
  });
});

describe('the time left on a hold', () => {
  const expiresAt = '2026-12-25T10:10:00.000Z';
  const serverTime = '2026-12-25T10:00:00.000Z';

  it('counts with the clock of the server, however wrong the clock of the phone is', () => {
    expect(secondsUntil(expiresAt, serverTime, 5000, 5000)).toBe(600);
    expect(secondsUntil(expiresAt, serverTime, 5000, 5000 + 90_000)).toBe(510);
  });

  it('stops at zero', () => {
    expect(secondsUntil(expiresAt, serverTime, 0, 3_600_000)).toBe(0);
  });

  it('is shown in minutes and seconds', () => {
    expect([600, 599, 60, 9, 0].map(showTimer)).toEqual(['10:00', '09:59', '01:00', '00:09', '00:00']);
  });
});

describe('what people read', () => {
  it('writes prices, travel times and amounts', () => {
    expect([money(95_000), money(186_050), money(0)]).toEqual(['₺950', '₺1,860.50', '₺0']);
    expect([duration(240), duration(450), duration(45), duration(0)]).toEqual(['4 h', '7 h 30 min', '45 min', '0 min']);
    expect([count(1, 'seat'), count(2, 'seat')]).toEqual(['1 seat', '2 seats']);
  });

  it('names seats in a sentence', () => {
    expect(seatList(['2-4A'])).toBe('seat 2-4A');
    expect(seatList(['2-4A', '2-4B', '3-1C'], 'Seat')).toBe('Seats 2-4A, 2-4B and 3-1C');
  });

  it('shows station dates the same everywhere in the world', () => {
    expect([showDate('2026-12-31'), showDateAndYear('2027-01-01')]).toEqual(['Thu 31 Dec', 'Fri 1 Jan 2027']);
    expect(showMoment('2026-12-31T21:30:00.000Z')).toBe('1 Jan 2027, 00:30'); // station time is three hours ahead of UTC
  });

  it('counts days across months, leap years and clock changes', () => {
    expect([addDays('2026-12-31', 1), addDays('2028-02-28', 1), addDays('2027-03-28', 1), addDays('2027-01-01', -1)]).toEqual(['2027-01-01', '2028-02-29', '2027-03-29', '2026-12-31']);
  });
});
