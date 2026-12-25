import type { ErrorRequestHandler, RequestHandler } from 'express';
import { z } from 'zod';
import { AppError, badRequest } from './errors.ts';
import { isBusy, isMissing, isStillInUse, isUniqueViolation } from './prisma.ts';

/** Checks what the browser sent. Fields the schema does not list are dropped. */
export function parse<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || 'form'] ??= issue.message;
  throw badRequest('Please check the highlighted fields.', fields);
}

export const idParam = z.object({ id: z.coerce.number().int().positive() });

export const unknownEndpoint: RequestHandler = (req) => {
  throw new AppError(404, 'NOT_FOUND', `There is nothing at ${req.method} ${req.originalUrl}.`);
};

function toAppError(error: unknown): AppError | null {
  if (error instanceof AppError) return error;
  if (isUniqueViolation(error)) return new AppError(409, 'ALREADY_EXISTS', 'This already exists.');
  if (isStillInUse(error)) return new AppError(409, 'STILL_IN_USE', 'This is still in use, so it cannot be changed or removed.');
  if (isMissing(error)) return new AppError(404, 'NOT_FOUND', 'This does not exist any more.');
  if (isBusy(error)) return new AppError(503, 'BUSY', 'We are very busy right now. Nothing was saved; please try again.');
  // Express's own errors, such as JSON that cannot be read.
  if (error instanceof Error && 'status' in error && typeof error.status === 'number' && error.status < 500) {
    return new AppError(error.status, 'INVALID_INPUT', 'The request could not be read.');
  }
  return null;
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const known = toAppError(error);
  if (!known) console.error(error);
  const { status, code, message, details } =
    known ?? new AppError(500, 'SERVER_ERROR', 'Something went wrong on our side. Please try again.');
  res.status(status).json({ error: { code, message, ...details } });
};
