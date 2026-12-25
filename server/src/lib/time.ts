/**
 * The database stores exact moments (UTC). Passengers think in station time, so dates and clock
 * times are always worked out for Türkiye, whatever time zone the server or the phone is in.
 * Türkiye has used UTC+3 all year round since 2016.
 */
const OFFSET = '+03:00';
const OFFSET_MS = 3 * 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

/** "2026-05-01" and "22:00" at the station -> the exact moment. */
export function stationTime(date: string, time = '00:00'): Date {
  return new Date(`${date}T${time}:00${OFFSET}`);
}

/** The exact moment -> what the station clock and calendar show. */
export function toStation(moment: Date): { date: string; time: string } {
  const shifted = new Date(moment.getTime() + OFFSET_MS).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** The first and last moment of a calendar day at the station. `end` is not part of the day. */
export function stationDay(date: string): { start: Date; end: Date } {
  const start = stationTime(date);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** How many calendar days later the train arrives: 1 is shown as "+1 day". */
export function dayOffset(departure: Date, arrival: Date): number {
  return (Date.parse(toStation(arrival).date) - Date.parse(toStation(departure).date)) / DAY_MS;
}

export function minutesBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / MINUTE_MS);
}
