import { existsSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { createApp } from './app.ts';
import type { Context } from './context.ts';
import { createPrisma } from './lib/prisma.ts';
import { removeExpiredHolds } from './services/holds.ts';

// --site: `npm start`, this program also hands out the finished website. Without it, Vite does that.
// --host: other devices on the network may open it too, such as a phone.
const { site, host } = parseArgs({ options: { site: { type: 'boolean' }, host: { type: 'boolean' } } }).values;
const siteFolder = path.join(import.meta.dirname, '../../client/dist');
const portFromOutside = process.env.PORT; // set by most web hosts; the one in .env is for the API alone

const envFile = path.join(import.meta.dirname, '../.env');
try {
  process.loadEnvFile(envFile);
} catch {
  // No file: the settings may come from real environment variables. Checked below.
}

const { JWT_SECRET = '', DATABASE_URL, NODE_ENV } = process.env;
if (!DATABASE_URL || JWT_SECRET.length < 32) {
  console.error('  Settings are missing. Run "npm run setup" in the project folder first; it creates server/.env.');
  process.exit(1);
}

if (site && !existsSync(path.join(siteFolder, 'index.html'))) {
  console.error('  The website has not been built yet. Run "npm start" in the project folder; it builds it first.');
  process.exit(1);
}

const ctx: Context = {
  prisma: createPrisma(),
  now: () => new Date(),
  jwtSecret: JWT_SECRET,
  isOnline: NODE_ENV === 'production',
};

const port = Number(site ? (portFromOutside ?? 5180) : (process.env.PORT ?? 4180));
// Only this computer can reach it, unless --host says otherwise.
const address = host ? undefined : site ? 'localhost' : '127.0.0.1';
const app = createApp(ctx, site ? { site: siteFolder } : {});
const server = app.listen({ port, host: address }, (error?: Error) => {
  if (!error) return console.log(site ? `  Trivium runs on http://localhost:${port}` : `  API ready on http://localhost:${port}/api/health`);
  const inUse = 'code' in error && error.code === 'EADDRINUSE';
  console.error(inUse ? `  Port ${port} is in use. Is Trivium already running in another window?` : error);
  process.exit(1);
});

const cleaning = setInterval(() => {
  removeExpiredHolds(ctx).catch((error: unknown) => console.error('Could not remove expired holds:', error));
}, 30_000);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    clearInterval(cleaning);
    server.close();
    void ctx.prisma.$disconnect().finally(() => process.exit(0));
  });
}
