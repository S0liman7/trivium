import { describe, expect, it } from 'vitest';
import { addMinutes, readPosition, readPrice, showPrice, stationMinutes, toMoment } from '../src/admin/inputs';
import { ticksFor } from '../src/admin/scale';
import { percent } from '../src/lib/format';

describe('what an administrator types', () => {
  it('reads a price in kuruş, however the thousands and the decimals are written', () => {
    const typed = { '950': 95_000, ' ₺950 ': 95_000, '950.5': 95_050, '950,50': 95_050, '1250': 125_000, '1,250': 125_000, '1.250': 125_000, '1.250,50': 125_050, '1,250.50': 125_050, '0': 0, '19.99': 1999 };
    for (const [text, kurus] of Object.entries(typed)) expect(readPrice(text), text).toBe(kurus);
    for (const text of ['', 'free', '-5', '9.5.0', '12.3456', '1,25,0', '950 TL?']) expect(readPrice(text), text).toBeNull();
  });

  it('shows a price the way it can be typed again', () => {
    expect([95_000, 95_050, 125_000].map(showPrice)).toEqual(['950', '950.50', '1250']);
    for (const kurus of [0, 1, 99, 95_050, 10_000_000]) expect(readPrice(showPrice(kurus))).toBe(kurus);
  });

  it('reads a place as web maps write it: latitude first', () => {
    expect(readPosition('40.9912, 29.0378')).toEqual({ latitude: 40.9912, longitude: 29.0378 });
    expect(readPosition(' -33.92 18.42 ')).toEqual({ latitude: -33.92, longitude: 18.42 });
    for (const text of ['', '40.99', '40.99, east', '91, 29', '40, 181', '1, 2, 3']) expect(readPosition(text), text).toBeNull();
  });

  it('moves a time by minutes, over midnight, the end of a month and the end of the year', () => {
    expect(addMinutes('2026-12-26T08:00', 240)).toBe('2026-12-26T12:00');
    expect(addMinutes('2026-12-31T22:00', 450)).toBe('2027-01-01T05:30');
    expect(addMinutes('2026-03-01T00:10', -20)).toBe('2026-02-28T23:50');
    expect(addMinutes('', 60)).toBe('');
  });

  it('sends a time as station time, wherever the administrator is', () => {
    expect(new Date(toMoment('2026-12-26T08:00')).toISOString()).toBe('2026-12-26T05:00:00.000Z');
  });
});

it('counts the minutes since a day began, also for the day before and after', () => {
  expect(stationMinutes({ date: '2026-12-26', time: '06:30' }, '2026-12-26')).toBe(390);
  expect(stationMinutes({ date: '2026-12-25', time: '22:00' }, '2026-12-26')).toBe(-120);
  expect(stationMinutes({ date: '2026-12-27', time: '05:30' }, '2026-12-26')).toBe(1770);
});

describe('numbers on the overview', () => {
  it('has round steps on an axis, and always room for the largest value', () => {
    expect(ticksFor(26_400)).toEqual([0, 10_000, 20_000, 30_000]);
    expect(ticksFor(810)).toEqual([0, 500, 1000]);
    expect(ticksFor(15)).toEqual([0, 5, 10, 15]);
    for (const largest of [1, 7, 99, 101, 950, 12_345, 987_654]) {
      const ticks = ticksFor(largest);
      expect(ticks.at(-1), `${largest}`).toBeGreaterThanOrEqual(largest);
      expect(ticks.length, `${largest}`).toBeLessThanOrEqual(4);
    }
  });

  it('never calls a train empty or full that is not', () => {
    expect([0, 1 / 71_820, 0.004, 0.0999, 0.134, 170 / 171, 0.999, 1].map(percent)).toEqual(['0%', '<0.1%', '0.4%', '10%', '13%', '99%', '99%', '100%']);
  });
});
