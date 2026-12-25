import type { Context } from '../context.ts';
import { seatCount } from '../domain/seat-layout.ts';
import { addDays, stationDay, toStation } from '../lib/time.ts';

type Totals = { seats: number; booked: number; revenueKurus: number };

const share = ({ seats, booked, revenueKurus }: Totals) => ({
  seats,
  booked,
  occupancy: seats === 0 ? 0 : booked / seats,
  revenueKurus,
});

function sumBy<Row extends Totals, Key>(rows: Row[], key: (row: Row) => Key): Map<Key, Totals> {
  const groups = new Map<Key, Totals>();
  for (const row of rows) {
    const group = groups.get(key(row)) ?? { seats: 0, booked: 0, revenueKurus: 0 };
    group.seats += row.seats;
    group.booked += row.booked;
    group.revenueKurus += row.revenueKurus;
    groups.set(key(row), group);
  }
  return groups;
}

/**
 * How full the trains are and what they earn, for trips leaving in the given days.
 * Only confirmed bookings count: a cancelled ticket fills no seat and brings in no money.
 */
export async function getDashboard(ctx: Context, from: string | undefined, days: number) {
  const firstDay = from ?? toStation(ctx.now()).date;
  const lastDay = addDays(firstDay, days - 1);
  const departureAt = { gte: stationDay(firstDay).start, lt: stationDay(lastDay).end };

  const [trips, sold, bookings] = await Promise.all([
    ctx.prisma.trip.findMany({
      where: { departureAt },
      include: { route: { include: { from: true, to: true } }, train: { include: { carriages: true } } },
      orderBy: { departureAt: 'asc' },
    }),
    ctx.prisma.ticket.groupBy({
      by: ['tripId'],
      where: { trip: { departureAt }, booking: { status: 'CONFIRMED' } },
      _count: true,
      _sum: { priceKurus: true },
    }),
    ctx.prisma.booking.groupBy({
      by: ['status'],
      where: { tickets: { some: { trip: { departureAt } } } },
      _count: true,
    }),
  ]);

  const soldByTrip = new Map(sold.map((row) => [row.tripId, row]));
  const rows = trips.map((trip) => ({
    date: toStation(trip.departureAt).date,
    routeId: trip.routeId,
    seats: trip.train.carriages.reduce((sum, carriage) => sum + seatCount(carriage.seatClass), 0),
    booked: soldByTrip.get(trip.id)?._count ?? 0,
    revenueKurus: soldByTrip.get(trip.id)?._sum.priceKurus ?? 0,
  }));
  const byDate = sumBy(rows, (row) => row.date);
  const routes = new Map(trips.map(({ routeId, route }) => [routeId, { from: route.from.city, to: route.to.city }]));
  const bookingCount = (status: string) => bookings.find((row) => row.status === status)?._count ?? 0;

  return {
    from: firstDay,
    to: lastDay,
    trips: trips.length,
    bookings: { confirmed: bookingCount('CONFIRMED'), cancelled: bookingCount('CANCELLED') },
    total: share(sumBy(rows, () => 'all').get('all') ?? { seats: 0, booked: 0, revenueKurus: 0 }),
    byDay: Array.from({ length: days }, (_, i) => addDays(firstDay, i)).map((date) => ({
      date,
      ...share(byDate.get(date) ?? { seats: 0, booked: 0, revenueKurus: 0 }),
    })),
    byRoute: [...sumBy(rows, (row) => row.routeId)]
      .map(([routeId, totals]) => ({ ...routes.get(routeId)!, ...share(totals) }))
      .sort((a, b) => b.revenueKurus - a.revenueKurus || a.from.localeCompare(b.from, 'tr') || a.to.localeCompare(b.to, 'tr')),
  };
}
