import type { SeatClass, SeatPosition } from './api';

const lira = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, trailingZeroDisplay: 'stripIfInteger' });
/** 95000 kuruş -> "₺950" */
export const money = (kurus: number) => `₺${lira.format(kurus / 100)}`;

// Station dates have no time zone of their own, so they are read and written as UTC.
const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const year = new Intl.DateTimeFormat('en-GB', { year: 'numeric', timeZone: 'UTC' });
/** "2026-12-26" -> "Sat 26 Dec" */
export const showDate = (date: string) => day.format(new Date(date));
export const showDateAndYear = (date: string) => `${showDate(date)} ${year.format(new Date(date))}`;

const stationMoment = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Istanbul' });
/** An exact moment, shown in station time: "25 Dec 2026, 14:05" */
export const showMoment = (iso: string) => stationMoment.format(new Date(iso));

const isoDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul' }); // writes 2026-12-26
/** Today at the stations, wherever the reader is. */
export const stationToday = () => isoDay.format(new Date());

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`].filter(Boolean).join(' ') || '0 min';
}

/** 0.134 -> "13%". One seat of thousands does not read as none, and one free seat does not read as full. */
export function percent(share: number): string {
  if (share > 0 && share < 0.001) return '<0.1%';
  if (share > 0 && share < 0.0995) return `${(share * 100).toFixed(1)}%`;
  return `${share < 1 ? Math.min(99, Math.round(share * 100)) : 100}%`;
}

export const count = (amount: number, thing: string) => `${amount} ${thing}${amount === 1 ? '' : 's'}`;

export const CLASS_NAME: Record<SeatClass, string> = { FIRST: 'First class', STANDARD: 'Standard class' };
export const CLASS_SHORT: Record<SeatClass, string> = { FIRST: 'First', STANDARD: 'Standard' };
export const POSITION_NAME: Record<SeatPosition, string> = { WINDOW: 'Window', AISLE: 'Aisle' };

/** "1-4A", "1-4B" -> "seats 1-4A and 1-4B". Pass 'Seat' at the start of a sentence. */
export function seatList(ids: string[], word: 'seat' | 'Seat' = 'seat'): string {
  const last = ids.at(-1) ?? '';
  return ids.length < 2 ? `${word} ${last}` : `${word}s ${ids.slice(0, -1).join(', ')} and ${last}`;
}
