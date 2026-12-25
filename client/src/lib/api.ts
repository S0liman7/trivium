/** The shapes the API answers with. */
export type SeatClass = 'FIRST' | 'STANDARD';
export type SeatPosition = 'WINDOW' | 'AISLE';
/** Where it is on the map is null for a station that nobody has placed yet. */
export type Place = { code: string; name: string; city: string; latitude: number | null; longitude: number | null };
/** `destinations` are the stations with a direct train from here. */
export type Station = Place & { destinations: string[] };
export type Timetable = { today: string; lastDate: string; stations: Station[] };
/** Station time, wherever the reader is: "2026-12-26" and "06:00". */
export type Moment = { date: string; time: string };
export type Trip = {
  id: number;
  from: Place;
  to: Place;
  /** `carriages` are their classes, from the front of the train to the back. */
  train: { code: string; name: string; carriages: SeatClass[] };
  departureAt: string;
  arrivalAt: string;
  departure: Moment;
  arrival: Moment;
  dayOffset: number;
  durationMinutes: number;
  distanceKm: number;
  departed: boolean;
};
export type Departures = { today: string; departures: Trip[] };
export type ClassOffer = { seatClass: SeatClass; priceKurus: number; seats: number; available: number };
export type Offer = Trip & { classes: ClassOffer[] };
export type TripsOnDay = { date: string; trips: Offer[]; nextDate: string | null };
export type SearchAnswer = { passengers: number; outbound: TripsOnDay; inbound: TripsOnDay | null };

export type SeatState = 'available' | 'selected' | 'held' | 'booked';
export type SeatOnMap = { id: string; row: number; letter: string; position: SeatPosition; state: SeatState };
export type CarriageOnMap = { number: number; seatClass: SeatClass; priceKurus: number; seats: SeatOnMap[] };
export type SeatMap = { tripId: number; trip: Trip; serverTime: string; carriages: CarriageOnMap[] };

export type HeldSeat = { seatId: string; seatClass: SeatClass; priceKurus: number; holdExpiresAt: string };
export type Holds = {
  serverTime: string;
  legs: { trip: Trip; seats: HeldSeat[]; totalKurus: number }[];
  totalKurus: number;
};

export type User = { id: number; email: string; name: string; role: 'PASSENGER' | 'ADMIN' };
export type Person = { firstName: string; lastName: string };
export type Ticket = {
  code: string;
  seatId: string;
  seatClass: SeatClass;
  position: SeatPosition;
  priceKurus: number;
  passenger: Person;
};
export type Booking = {
  reference: string;
  status: 'CONFIRMED' | 'CANCELLED';
  createdAt: string;
  cancelledAt: string | null;
  contact: { email: string; phone: string | null };
  totalKurus: number;
  canCancel: boolean;
  legs: { trip: Trip; tickets: Ticket[] }[];
};

type ErrorDetails = { fields?: Record<string, string>; seats?: { tripId: number; seatId: string }[]; seatMaps?: SeatMap[] };

/** What went wrong, with a message that can be shown as it is. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;
  readonly seats: { tripId: number; seatId: string }[];
  readonly seatMaps: SeatMap[];

  constructor(status: number, code: string, message: string, details: ErrorDetails = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = details.fields ?? {};
    this.seats = details.seats ?? [];
    this.seatMaps = details.seatMaps ?? [];
  }

  /** The server never gave a proper answer, so trying again may work. */
  get isConnectionProblem(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

const unreachable = () => new ApiError(0, 'UNREACHABLE', 'Trivium can’t be reached right now. Check your connection and try again.');

export async function send<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  let answer: unknown;
  try {
    response = await fetch(`/api${url}`, {
      method,
      signal: signal ?? null,
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
    const text = await response.text();
    answer = text ? JSON.parse(text) : null;
  } catch {
    // No connection, or an answer that did not come from the API.
    throw unreachable();
  }
  if (response.ok) return answer as T;
  const error = (answer as { error?: { code: string; message: string } & ErrorDetails } | null)?.error;
  throw error ? new ApiError(response.status, error.code, error.message, error) : unreachable();
}

export const get = <T>(url: string, signal?: AbortSignal) => send<T>('GET', url, undefined, signal);
export const post = <T>(url: string, body: unknown = {}) => send<T>('POST', url, body);
export const patch = <T>(url: string, body: unknown) => send<T>('PATCH', url, body);
export const remove = (url: string) => send<null>('DELETE', url);

/** For code that catches everything: keeps API errors, and gives anything else a readable message. */
export function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  console.error(error);
  return new ApiError(0, 'UNEXPECTED', 'Something went wrong on this page. Please try again.');
}
