import { Prisma, PrismaClient } from '@prisma/client';

export function createPrisma(url?: string): PrismaClient {
  return new PrismaClient({
    ...(url ? { datasourceUrl: url } : {}),
    // Under load, wait in line for the database instead of giving up after Prisma's default 2 s.
    transactionOptions: { maxWait: 15_000, timeout: 15_000 },
  });
}

/** Either the normal client or the one inside a transaction. */
export type Db = PrismaClient | Prisma.TransactionClient;

const hasCode = (error: unknown, ...codes: string[]) =>
  error instanceof Prisma.PrismaClientKnownRequestError && codes.includes(error.code);

export const isUniqueViolation = (error: unknown) => hasCode(error, 'P2002');
export const isStillInUse = (error: unknown) => hasCode(error, 'P2003', 'P2014');
export const isMissing = (error: unknown) => hasCode(error, 'P2025');
/** The database was busy for too long; nothing was saved and trying again is safe. */
export const isBusy = (error: unknown) => hasCode(error, 'P1008', 'P2024', 'P2028', 'P2034');
