import type { SeatMap } from '../services/seat-map.ts';

export type SeatOnTrip = { tripId: number; seatId: string };

/** An error with a message that is safe and useful to show to the person using the site. */
export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: { fields?: Record<string, string>; seats?: SeatOnTrip[]; seatMaps?: SeatMap[] };

  constructor(status: number, code: string, message: string, details: AppError['details'] = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new AppError(400, 'INVALID_INPUT', message, fields ? { fields } : {});
export const unauthorized = (message = 'Please log in first.') => new AppError(401, 'LOGIN_REQUIRED', message);
export const forbidden = () => new AppError(403, 'ADMINS_ONLY', 'Only an administrator can do this.');
export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string, details?: AppError['details']) =>
  new AppError(409, code, message, details);
