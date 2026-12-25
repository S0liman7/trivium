import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import jwt from 'jsonwebtoken';
import { SESSION_COOKIE } from '../src/services/auth.ts';
import { startServer } from './helpers.ts';
import type { TestServer } from './helpers.ts';

let server: TestServer;
beforeAll(async () => {
  server = await startServer();
});
afterAll(() => server?.close());

const account = { name: 'Ayşe Kaya', email: 'ayse@example.com', password: 'correct horse' };

test('register, log out and log in again', async () => {
  const browser = server.guest();
  const registered = await browser.post('/auth/register', { ...account, email: '  AYSE@Example.com ', role: 'ADMIN' });
  expect(registered.status).toBe(201);
  expect(registered.body.user).toMatchObject({ name: 'Ayşe Kaya', email: 'ayse@example.com', role: 'PASSENGER' });
  expect((await browser.get('/auth/session')).body.user.email).toBe('ayse@example.com');

  await browser.post('/auth/logout');
  expect((await browser.get('/auth/session')).body).toEqual({ user: null });
  expect((await browser.get('/bookings')).status).toBe(401);

  expect((await browser.post('/auth/login', account)).status).toBe(200);
  expect((await browser.get('/bookings')).status).toBe(200);
});

test('only a hash of the password is stored, and no answer contains it', async () => {
  const user = await server.prisma.user.findUniqueOrThrow({ where: { email: account.email } });
  expect(user.passwordHash).toMatch(/^\$2[aby]\$10\$/);
  expect(JSON.stringify(user)).not.toContain(account.password);
  const answer = await server.guest().post('/auth/login', account);
  expect(JSON.stringify(answer.body)).not.toContain('passwordHash');
  const cookie = answer.headers.getSetCookie()[0];
  expect(cookie).toContain('HttpOnly');
  expect(cookie).toContain('SameSite=Lax');
});

test('a wrong password and an unknown email get the same answer', async () => {
  const wrong = await server.guest().post('/auth/login', { ...account, password: 'not this one' });
  const unknown = await server.guest().post('/auth/login', { ...account, email: 'nobody@example.com' });
  expect(wrong.status).toBe(401);
  expect(unknown.body).toEqual(wrong.body);
});

test('registration explains what is wrong', async () => {
  const taken = await server.guest().post('/auth/register', account);
  expect(taken.status).toBe(409);
  expect(taken.body.error.code).toBe('EMAIL_TAKEN');
  const bad = await server.guest().post('/auth/register', { name: '', email: 'nope', password: 'short' });
  expect(bad.status).toBe(400);
  expect(Object.keys(bad.body.error.fields).sort()).toEqual(['email', 'name', 'password']);
});

describe('A login cookie is refused when it', () => {
  const withToken = async (token: string) => {
    const browser = server.guest();
    browser.cookie = `${SESSION_COOKIE}=${token}`;
    return (await browser.get('/bookings')).status;
  };
  test('was signed with another secret, is unsigned, has expired, or belongs to a deleted account', async () => {
    const { id } = await server.prisma.user.findUniqueOrThrow({ where: { email: account.email } });
    const subject = String(id);
    const secret = server.ctx.jwtSecret;
    expect(await withToken(jwt.sign({}, secret, { subject }))).toBe(200);
    expect(await withToken(jwt.sign({}, 'another secret', { subject }))).toBe(401);
    expect(await withToken(jwt.sign({}, '', { subject, algorithm: 'none' }))).toBe(401);
    expect(await withToken(jwt.sign({}, secret, { subject, expiresIn: -1 }))).toBe(401);
    expect(await withToken(jwt.sign({}, secret, { subject: '999999' }))).toBe(401);
    expect(await withToken('garbage')).toBe(401);
  });
});

test('guessing passwords is slowed down after 20 failed tries', async () => {
  const other = await startServer();
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 21; i += 1) {
      statuses.push((await other.guest().post('/auth/login', { email: 'x@example.com', password: 'guess' })).status);
    }
    expect(statuses.slice(0, 20).every((status) => status === 401)).toBe(true);
    expect(statuses[20]).toBe(429);
  } finally {
    await other.close();
  }
});

test('on the internet every visitor has an own limit, and the login only travels over HTTPS', async () => {
  const online = await startServer({ isOnline: true });
  // The web host's own server passes the requests on and says for whom.
  const send = (visitor: string, page: string, body: object) =>
    fetch(`${online.baseUrl}/api/auth/${page}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `${visitor}, 10.0.0.5` },
      body: JSON.stringify(body),
    });
  const guess = { email: 'x@example.com', password: 'guess' };
  try {
    for (let i = 0; i < 20; i += 1) await send('203.0.113.7', 'login', guess);
    expect((await send('203.0.113.7', 'login', guess)).status).toBe(429);
    expect((await send('203.0.113.8', 'login', guess)).status).toBe(401);
    expect((await send('203.0.113.8', 'register', account)).headers.getSetCookie()[0]).toContain('; Secure');
  } finally {
    await online.close();
  }
});

test('unknown addresses and unreadable requests get a clear answer', async () => {
  expect((await server.guest().get('/nothing-here')).status).toBe(404);
  const broken = await fetch(`${server.guest().baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{not json',
  });
  expect(broken.status).toBe(400);
});
