import path from 'node:path';
import { createPrisma } from '../src/lib/prisma.ts';
import { seed } from '../src/seed/seed.ts';

process.loadEnvFile(path.join(import.meta.dirname, '../.env'));
const prisma = createPrisma();
const { newTrips } = await seed({ prisma, now: () => new Date() }, { accounts: process.env.NODE_ENV !== 'production' });
const [stations, trains, trips, administrators] = await Promise.all([
  prisma.station.count(),
  prisma.train.count(),
  prisma.trip.count(),
  prisma.user.count({ where: { role: 'ADMIN' } }),
]);
console.log(`  Sample data: ${stations} stations, ${trains} trains, ${trips} trips (${newTrips} new).`);
if (administrators === 0) console.log('  Nobody is an administrator yet. Register on the site, then run: npm run make-admin you@example.com');
await prisma.$disconnect();
