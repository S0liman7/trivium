import { Router } from 'express';
import { z } from 'zod';
import type { Context } from '../context.ts';
import { idParam, parse } from '../lib/http.ts';
import { toStation } from '../lib/time.ts';
import { MAX_SEATS_PER_TRIP } from '../services/holds.ts';
import { getSeatMap } from '../services/seat-map.ts';
import { getTrip, lastTimetableDate, listStations, nextDepartures, searchTrips, withAvailability } from '../services/trips.ts';

const stationCode = z.string().trim().toUpperCase().min(2).max(5);
const searchQuery = z.object({
  from: stationCode,
  to: stationCode,
  date: z.iso.date('Choose a date.'),
  returnDate: z.iso.date('Choose a date.').optional(),
  passengers: z.coerce.number().int().min(1).max(MAX_SEATS_PER_TRIP).default(1),
});
const departuresQuery = z.object({
  station: stationCode.optional(),
  limit: z.coerce.number().int().min(1).max(20).default(8),
});

/** Everything a guest can see without an account. */
export function publicRoutes(ctx: Context): Router {
  const router = Router();

  router.get('/stations', async (_req, res) => {
    const [stations, lastDate] = await Promise.all([listStations(ctx), lastTimetableDate(ctx)]);
    res.json({ today: toStation(ctx.now()).date, lastDate, stations });
  });

  router.get('/departures', async (req, res) => {
    const { station, limit } = parse(departuresQuery, req.query);
    res.json({ today: toStation(ctx.now()).date, departures: await nextDepartures(ctx, station, limit) });
  });

  router.get('/trips', async (req, res) => {
    const { passengers, ...search } = parse(searchQuery, req.query);
    res.json({ passengers, ...(await searchTrips(ctx, search)) });
  });

  router.get('/trips/:id', async (req, res) => {
    const trip = await getTrip(ctx.prisma, parse(idParam, req.params).id);
    const [offer] = await withAvailability(ctx.prisma, [trip], ctx.now());
    res.json({ trip: offer });
  });

  router.get('/trips/:id/seats', async (req, res) => {
    res.json(await getSeatMap(ctx, parse(idParam, req.params).id, req.user?.id));
  });

  return router;
}
