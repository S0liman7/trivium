import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { startServer } from './helpers.ts';
import type { TestServer } from './helpers.ts';

let server: TestServer;
let folder: string;

type Page = { status: number; headers: http.IncomingHttpHeaders; body: Buffer };

/** Asks for exactly this path. `fetch` would tidy up an address such as /../secret first. */
const ask = (url: string, headers: http.OutgoingHttpHeaders = {}) =>
  new Promise<Page>((resolve, reject) => {
    const { port } = new URL(server.baseUrl);
    const request = http.get({ host: '127.0.0.1', port, path: url, headers }, (response) => {
      const parts: Buffer[] = [];
      response.on('data', (part: Buffer) => parts.push(part));
      response.on('end', () => resolve({ status: response.statusCode!, headers: response.headers, body: Buffer.concat(parts) }));
    });
    request.on('error', reject);
  });

beforeAll(async () => {
  folder = mkdtempSync(path.join(tmpdir(), 'trivium-site-'));
  const site = path.join(folder, 'dist');
  for (const name of ['assets', 'models']) mkdirSync(path.join(site, name), { recursive: true });
  writeFileSync(path.join(site, 'index.html'), '<!doctype html><title>Trivium</title>');
  writeFileSync(path.join(site, 'assets/index-AbC123.js'), 'console.log("train");'.repeat(200));
  writeFileSync(path.join(site, 'models/seat.glb'), Buffer.alloc(20_000, 7));
  writeFileSync(path.join(folder, 'secret.db'), 'everybody’s email address');
  server = await startServer({ site });
});

afterAll(async () => {
  await server.close();
  rmSync(folder, { recursive: true, force: true });
});

test('every page of the app opens by its own address', async () => {
  for (const url of ['/', '/search?from=IST&to=ANK', '/trips/12', '/bookings/TR-AB12CD34', '/admin/trips']) {
    const page = await ask(url);
    expect([url, page.status, page.headers['content-type']]).toEqual([url, 200, 'text/html; charset=utf-8']);
    expect(page.body.toString()).toContain('<title>Trivium</title>');
    expect(page.headers['cache-control']).toBe('public, max-age=0'); // asked for again after every update
    expect(page.headers['content-security-policy']).toContain("frame-ancestors 'none'");
  }
});

test('scripts are kept by the browser, and a file that is gone is not answered with a page', async () => {
  const script = await ask('/assets/index-AbC123.js');
  expect(script.status).toBe(200);
  expect(script.headers['cache-control']).toBe('public, max-age=31536000, immutable');
  for (const url of ['/assets/index-Old999.js', '/models/none.glb']) {
    const gone = await ask(url);
    expect([url, gone.status, gone.headers['content-type']]).toEqual([url, 404, 'application/json; charset=utf-8']);
  }
});

test('scripts and 3D models travel compressed', async () => {
  for (const url of ['/assets/index-AbC123.js', '/models/seat.glb']) {
    const small = await ask(url, { 'Accept-Encoding': 'gzip, br' });
    expect([url, small.headers['content-encoding']]).toEqual([url, 'br']);
    expect(small.body.length).toBeLessThan((await ask(url)).body.length / 4);
  }
});

test('the API keeps its own answers', async () => {
  const guest = server.guest();
  expect((await guest.get('/health')).body).toMatchObject({ app: 'trivium' });
  expect(await guest.get('/nothing')).toMatchObject({ status: 404, body: { error: { code: 'NOT_FOUND' } } });
});

test('nothing outside the website can be fetched', async () => {
  const ways = ['/../secret.db', '/%2e%2e/secret.db', '/..%2fsecret.db', '/..%5csecret.db', '/assets/../../secret.db', '/assets/..%2f..%2fsecret.db', '/assets/%2e%2e/%2e%2e/secret.db', '//../secret.db', '/%00/../secret.db'];
  for (const url of ways) {
    const answer = await ask(url);
    expect([url, answer.status >= 400, answer.body.toString().includes('everybody')]).toEqual([url, true, false]);
  }
});
