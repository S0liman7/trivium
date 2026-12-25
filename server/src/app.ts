import cookieParser from 'cookie-parser';
import express from 'express';
import type { Express } from 'express';
import type { Context } from './context.ts';
import { errorHandler, unknownEndpoint } from './lib/http.ts';
import { adminRoutes } from './routes/admin.ts';
import { authRoutes } from './routes/auth.ts';
import { bookingRoutes } from './routes/bookings.ts';
import { publicRoutes } from './routes/public.ts';
import { readSession } from './services/auth.ts';
import { makeSmaller, siteRoutes } from './site.ts';

/** The API and, when `site` names the folder of the finished website, that website too. */
export function createApp(ctx: Context, { site }: { site?: string } = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  // Another web server may pass the requests on: Vite on this computer, or the one of a web host. Believe
  // it when it says who they came from. Otherwise all visitors would share one limit for wrong logins.
  app.set('trust proxy', ctx.isOnline ? ['loopback', 'linklocal', 'uniquelocal'] : 'loopback');
  app.use(makeSmaller);
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store'); // seats change every second
    next();
  });
  api.get('/health', async (_req, res) => {
    const [stations, trains, trips] = await Promise.all([
      ctx.prisma.station.count(),
      ctx.prisma.train.count(),
      ctx.prisma.trip.count(),
    ]);
    res.json({ app: 'trivium', ok: true, stations, trains, trips });
  });
  api.use(readSession(ctx));
  api.use('/auth', authRoutes(ctx));
  api.use('/admin', adminRoutes(ctx));
  api.use(publicRoutes(ctx));
  api.use(bookingRoutes(ctx));
  api.use(unknownEndpoint);

  app.use('/api', api);
  if (site) app.use(siteRoutes(site), unknownEndpoint);
  app.use(errorHandler);
  return app;
}
