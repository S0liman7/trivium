import type { SeatClass, Timetable } from '../lib/api';

/** What a passenger searches for. It lives in the address bar, so Back, refresh and sharing work. */
export type Search = { from: string; to: string; date: string; returnDate: string | null; passengers: number };

/** The first option of each is what applies when nothing is chosen. */
const SEAT_CLASSES = ['any', 'STANDARD', 'FIRST'] as const;
const TIMES = ['any', 'morning', 'afternoon', 'evening'] as const;
const SORTS = ['departure', 'price', 'duration'] as const;
export type Filters = {
  seatClass: SeatClass | 'any';
  time: (typeof TIMES)[number];
  sort: (typeof SORTS)[number];
};
export const NO_FILTERS: Filters = { seatClass: 'any', time: 'any', sort: 'departure' };

export const MAX_PASSENGERS = 6;

/** A day that exists, written as 2026-12-27. The 31st of February does not. */
function isDay(text: string): boolean {
  const time = Date.parse(text);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

export const readDay = (text: string | null): string | null => (text && isDay(text) ? text : null);

export function readPassengers(params: URLSearchParams): number {
  const amount = Number(params.get('passengers') ?? 1);
  return Number.isInteger(amount) ? Math.min(MAX_PASSENGERS, Math.max(1, amount)) : 1;
}

export function readId(params: URLSearchParams, name: string): number | null {
  const id = Number(params.get(name));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Null when the address does not hold a complete search. */
export function readSearch(params: URLSearchParams): Search | null {
  const [from, to, date, returnDate] = ['from', 'to', 'date', 'return'].map((name) => params.get(name));
  if (!from || !to || !date || !isDay(date) || (returnDate && !isDay(returnDate))) return null;
  return { from, to, date, returnDate: returnDate || null, passengers: readPassengers(params) };
}

/** What the form shows before anybody has searched: from Istanbul, today. */
export function firstSearch({ stations, today }: Timetable): Search {
  const from = stations.find((station) => station.code === 'IST' && station.destinations.length > 0) ?? stations.find((station) => station.destinations.length > 0);
  return { from: from?.code ?? '', to: from?.destinations[0] ?? '', date: today, returnDate: null, passengers: 1 };
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T =>
  allowed.find((option) => option === value) ?? allowed[0]!;

export function readFilters(params: URLSearchParams): Filters {
  return {
    seatClass: oneOf(params.get('class'), SEAT_CLASSES),
    time: oneOf(params.get('time'), TIMES),
    sort: oneOf(params.get('sort'), SORTS),
  };
}

/** The address of a results page. `out` is the train that is already chosen for the way there. */
export function resultsAddress(search: Search, filters: Filters = NO_FILTERS, out: number | null = null): string {
  const { from, to, date, returnDate, passengers } = search;
  const params = new URLSearchParams({ from, to, date });
  if (returnDate !== null) params.set('return', returnDate);
  params.set('passengers', String(passengers));
  if (filters.seatClass !== 'any') params.set('class', filters.seatClass);
  if (filters.time !== 'any') params.set('time', filters.time);
  if (filters.sort !== 'departure') params.set('sort', filters.sort);
  if (out !== null) params.set('out', String(out));
  return `/search?${params}`;
}

/** The address of the page about one trip. */
export const tripAddress = (tripId: number, passengers = 1) => `/trips/${tripId}?passengers=${passengers}`;

/** The address of the seat map: one trip, or two for a return journey. */
export function seatsAddress(tripIds: number[], passengers: number, seatClass: Filters['seatClass'] = 'any'): string {
  const params = new URLSearchParams({ out: String(tripIds[0]) });
  if (tripIds[1]) params.set('back', String(tripIds[1]));
  params.set('passengers', String(passengers));
  if (seatClass !== 'any') params.set('class', seatClass);
  return `/book/seats?${params}`;
}
