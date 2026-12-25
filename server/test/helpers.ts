import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Role, SeatClass } from '@prisma/client';
import { createApp } from '../src/app.ts';
import type { Context } from '../src/context.ts';
import { createPrisma } from '../src/lib/prisma.ts';
import { MINUTE_MS, stationTime } from '../src/lib/time.ts';
import { createSessionToken, SESSION_COOKIE } from '../src/services/auth.ts';
import type { SeatMap, SeatState } from '../src/services/seat-map.ts';

const MIGRATIONS = path.join(import.meta.dirname, '../prisma/migrations');

/** An empty database with the real tables, built from the real migrations. */
export function createDatabase() {
  const folder = mkdtempSync(path.join(tmpdir(), 'trivium-test-'));
  const file = path.join(folder, 'test.db').replaceAll('\\', '/');
  const db = new DatabaseSync(file);
  for (const name of readdirSync(MIGRATIONS, { withFileTypes: true })) {
    if (name.isDirectory()) db.exec(readFileSync(path.join(MIGRATIONS, name.name, 'migration.sql'), 'utf8'));
  }
  db.close();
  return { url: `file:${file}?connection_limit=1`, remove: () => rmSync(folder, { recursive: true, force: true, maxRetries: 5 }) };
}

/** Time stands still in the tests until a test moves it. */
export function createClock(date = '2026-04-20', time = '09:00') {
  let current = stationTime(date, time);
  return {
    now: () => new Date(current),
    passMinutes: (minutes: number) => {
      current = new Date(current.getTime() + minutes * MINUTE_MS);
    },
    set: (newDate: string, newTime = '00:00') => {
      current = stationTime(newDate, newTime);
    },
  };
}

export type Answer = { status: number; body: any; headers: Headers };

/** Talks to the API the way a browser does: over HTTP, with its own login cookie. */
export class Browser {
  cookie = '';
  readonly baseUrl: string;
  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async send(method: string, url: string, body?: unknown): Promise<Answer> {
    const response = await fetch(`${this.baseUrl}/api${url}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), Cookie: this.cookie },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    for (const cookie of response.headers.getSetCookie()) this.cookie = cookie.split(';')[0]!;
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
  }

  get = (url: string) => this.send('GET', url);
  post = (url: string, body: unknown = {}) => this.send('POST', url, body);
  patch = (url: string, body: unknown) => this.send('PATCH', url, body);
  delete = (url: string) => this.send('DELETE', url);

  /** Something that is not JSON, such as a PDF. */
  async download(url: string): Promise<{ status: number; headers: Headers; bytes: Buffer }> {
    const response = await fetch(`${this.baseUrl}/api${url}`, { headers: { Cookie: this.cookie } });
    return { status: response.status, headers: response.headers, bytes: Buffer.from(await response.arrayBuffer()) };
  }

  hold = (tripId: number, seatId: string, replaces?: string) => this.post(`/trips/${tripId}/holds`, { seatId, replaces });

  /** Books seats that are already on hold. One passenger per seat. */
  book = (legs: { tripId: number; seatIds: string[] }[], extra: Record<string, unknown> = {}) =>
    this.post('/bookings', {
      legs,
      passengers: legs[0]!.seatIds.map((_, i) => ({ firstName: `Passenger${'ABCDEF'[i]}`, lastName: 'Test' })),
      contact: { email: 'someone@example.com' },
      payment: { simulate: 'approve' },
      ...extra,
    });

  /** The whole thing: choose one seat, then pay for it. */
  async holdAndBook(tripId: number, seatId: string): Promise<Answer> {
    const hold = await this.hold(tripId, seatId);
    return hold.status === 201 ? this.book([{ tripId, seatIds: [seatId] }]) : hold;
  }

  async seatState(tripId: number, seatId: string): Promise<SeatState | undefined> {
    return seatIn((await this.get(`/trips/${tripId}/seats`)).body, seatId)?.state;
  }
}

export const seatIn = (map: SeatMap, seatId: string) =>
  map.carriages.flatMap((carriage) => carriage.seats).find((seat) => seat.id === seatId);

type ServerOptions = { database?: ReturnType<typeof createDatabase>; clock?: ReturnType<typeof createClock>; site?: string; isOnline?: boolean };

/** A running copy of the API. Pass `database` to start a second server on the same database, or `site` to add a website. */
export async function startServer(options: ServerOptions = {}) {
  const database = options.database ?? createDatabase();
  const clock = options.clock ?? createClock();
  const prisma = createPrisma(database.url);
  const ctx: Context = { prisma, now: clock.now, jwtSecret: 'only-for-the-automated-tests-0123456789', isOnline: options.isOnline ?? false };
  const server = createApp(ctx, options.site ? { site: options.site } : {}).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let people = 0;

  return {
    baseUrl,
    ctx,
    prisma,
    clock,
    database,
    guest: () => new Browser(baseUrl),

    /** Someone with an account who is already logged in. Logging in itself is tested in auth.test.ts. */
    async person(role: Role = 'PASSENGER'): Promise<Browser> {
      people += 1;
      const email = `person${people}-${baseUrl.slice(-5)}@example.com`;
      const user = await prisma.user.create({ data: { name: `Person ${people}`, email, passwordHash: '-', role } });
      const browser = new Browser(baseUrl);
      browser.cookie = `${SESSION_COOKIE}=${createSessionToken(ctx, user.id)}`;
      return browser;
    },

    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await prisma.$disconnect();
      if (!options.database) database.remove();
    },
  };
}

export type TestServer = Awaited<ReturnType<typeof startServer>>;

/** Istanbul and Ankara, one train of each class, and a way to add trips. Through the admin API. */
export async function createRailway(server: TestServer, classes: SeatClass[] = ['FIRST', 'STANDARD']) {
  const admin = await server.person('ADMIN');
  const make = async (url: string, body: unknown): Promise<any> => {
    const answer = await admin.post(url, body);
    if (answer.status !== 201) throw new Error(`${url}: ${JSON.stringify(answer.body)}`);
    return Object.values(answer.body)[0];
  };
  const istanbul = await make('/admin/stations', { code: 'IST', name: 'Istanbul', city: 'Istanbul' });
  const ankara = await make('/admin/stations', { code: 'ANK', name: 'Ankara', city: 'Ankara' });
  const route = { distanceKm: 533, durationMinutes: 240, basePriceKurus: 100_000 };
  const there = await make('/admin/routes', { ...route, fromId: istanbul.id, toId: ankara.id });
  const back = await make('/admin/routes', { ...route, fromId: ankara.id, toId: istanbul.id });
  const train = await make('/admin/trains', { code: 'T-1', name: 'Test train', carriages: classes });

  return {
    admin,
    istanbul,
    ankara,
    there,
    back,
    train,
    /** Adds a trip and returns its id. */
    async trip(date: string, time: string, options: { back?: boolean; trainId?: number; arrivalAt?: string; basePriceKurus?: number } = {}) {
      const { back: goesBack, trainId, ...rest } = options;
      const trip = await make('/admin/trips', {
        routeId: goesBack ? back.id : there.id,
        trainId: trainId ?? train.id,
        departureAt: `${date}T${time}:00+03:00`,
        ...rest,
      });
      return trip.id as number;
    },
  };
}

export type Railway = Awaited<ReturnType<typeof createRailway>>;
