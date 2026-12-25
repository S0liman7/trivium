import type { PrismaClient } from '@prisma/client';

/** What the services need from outside. Tests pass their own database and clock. */
export type Context = {
  prisma: PrismaClient;
  now: () => Date;
  jwtSecret: string;
  /** On the internet, behind the HTTPS server of a web host. Off on this computer. */
  isOnline: boolean;
};
