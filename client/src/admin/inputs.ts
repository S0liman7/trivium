import type { Moment } from '../lib/api';

/** "950", "950.50" or "1.250,50" -> kuruş. Three digits after a point or comma are thousands. Null when it is no price. */
export function readPrice(text: string): number | null {
  const typed = text.replace(/[\s₺]/g, '');
  const [, whole = '', decimals = ''] = /^(\d+|\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{1,2}))?$/.exec(typed) ?? [];
  return whole ? Number(whole.replace(/[.,]/g, '')) * 100 + Number(decimals.padEnd(2, '0')) : null;
}

/** The way it can be typed again: 95050 kuruş -> "950.50" */
export const showPrice = (kurus: number) => (kurus % 100 === 0 ? String(kurus / 100) : (kurus / 100).toFixed(2));

/** "40.99, 29.04", as web maps write a place. */
export function readPosition(text: string): { latitude: number; longitude: number } | null {
  const [, north, east] = /^\s*(-?\d+(?:\.\d+)?)(?:\s*,\s*|\s+)(-?\d+(?:\.\d+)?)\s*$/.exec(text) ?? [];
  const [latitude, longitude] = [Number(north), Number(east)];
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}

// A date-and-time field holds station time: "2026-12-26T08:00". Türkiye has used UTC+3 all year round since 2016.
export const toField = ({ date, time }: Moment) => `${date}T${time}`;
export const toMoment = (field: string) => `${field}:00+03:00`;
export const addMinutes = (field: string, minutes: number) =>
  field && new Date(Date.parse(`${field}Z`) + minutes * 60_000).toISOString().slice(0, 16);

export const minutesBetween = (from: string, to: string) => (Date.parse(`${to}Z`) - Date.parse(`${from}Z`)) / 60_000;

/** Minutes since a day began at the station. Below 0 on the day before. */
export const stationMinutes = (moment: Moment, day: string) => (Date.parse(`${toField(moment)}Z`) - Date.parse(day)) / 60_000;
