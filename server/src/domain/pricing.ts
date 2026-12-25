import type { SeatClass } from '@prisma/client';
import { stationTime, toStation } from '../lib/time.ts';

/**
 * Every price in Trivium comes from this file. The browser only ever shows prices the server
 * sent; it never sends one back.
 */
const CLASS_PERCENT: Record<SeatClass, number> = { STANDARD: 100, FIRST: 160 };
const QUIET_HOURS_PERCENT = 85; // leaves before 07:00, or at 20:00 or later
const BUSY_DAY_PERCENT = 115; // Fridays and Sundays

const FIVE_LIRA = 500; // kuruş

/**
 * Applies the percentages and rounds to the nearest 5 lira. Whole numbers are multiplied first and
 * divided once at the end; with factors like 0.85 a price can land just under the half and round down.
 */
function priceAt(kurus: number, ...percents: number[]): number {
  const product = percents.reduce((result, percent) => result * percent, kurus);
  return Math.round(product / (100 ** percents.length * FIVE_LIRA)) * FIVE_LIRA;
}

/** The standard-class price of a trip, from the route's price and the day and time it leaves. */
export function tripBasePrice(routeBaseKurus: number, departureAt: Date): number {
  const { date, time } = toStation(departureAt);
  const weekday = stationTime(date, '12:00').getUTCDay(); // 0 is Sunday
  const quiet = time < '07:00' || time >= '20:00';
  const busy = weekday === 5 || weekday === 0;
  return priceAt(routeBaseKurus, quiet ? QUIET_HOURS_PERCENT : 100, busy ? BUSY_DAY_PERCENT : 100);
}

/** What one seat costs on a trip. */
export function seatPrice(tripBaseKurus: number, seatClass: SeatClass): number {
  return priceAt(tripBaseKurus, CLASS_PERCENT[seatClass]);
}
