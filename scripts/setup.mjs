/**
 * Runs before `npm start` and `npm run dev`. Creates server/.env with its own secret, creates or
 * updates the database, and keeps the sample timetable 30 days long. Everything already done is skipped.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const server = path.join(root, 'server');

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 22)) {
  console.error(`\n  Trivium needs Node.js 22.22 or newer. This is ${process.version}.\n  Get it from https://nodejs.org\n`);
  process.exit(1);
}

function run(what, args, { showOutput = false } = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: server,
    encoding: 'utf8',
    stdio: showOutput ? 'inherit' : 'pipe',
    env: { ...process.env, CHECKPOINT_DISABLE: '1', PRISMA_HIDE_UPDATE_MESSAGE: '1' },
  });
  if (result.status === 0) return;
  console.error(`${result.stdout ?? ''}${result.stderr ?? ''}\n  Could not ${what}.`);
  process.exit(1);
}

const envFile = path.join(server, '.env');
if (!fs.existsSync(envFile)) {
  const example = fs.readFileSync(path.join(server, '.env.example'), 'utf8');
  const settings = example.replace(/^#.*random JWT_SECRET.*\n/m, '').replace(/^JWT_SECRET=.*$/m, `JWT_SECRET="${randomBytes(48).toString('hex')}"`);
  fs.writeFileSync(envFile, settings);
  console.log('  Created server/.env with a new secret.');
}

run('prepare the database', [path.join(root, 'node_modules/prisma/build/index.js'), 'migrate', 'deploy']);
run('add the sample data', ['prisma/seed.ts'], { showOutput: true });
