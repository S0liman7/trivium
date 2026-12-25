import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Context } from '../context.ts';
import { AppError } from '../lib/errors.ts';
import { parse } from '../lib/http.ts';
import { MINUTE_MS } from '../lib/time.ts';
import { endSession, logIn, presentUser, register, startSession } from '../services/auth.ts';

const email = z.string().trim().toLowerCase().max(200).pipe(z.email('Enter a valid email address.'));
const registerBody = z.object({
  name: z.string().trim().min(2, 'Enter your name.').max(80),
  email,
  password: z
    .string()
    .min(8, 'Use at least 8 characters.')
    // bcrypt ignores everything after 72 bytes, so do not pretend a longer password is safer.
    .refine((value) => Buffer.byteLength(value) <= 72, 'Use at most 72 characters.'),
});
const loginBody = z.object({ email, password: z.string().min(1, 'Enter your password.').max(200) });

export function authRoutes(ctx: Context): Router {
  const router = Router();

  const slowDownGuessing = rateLimit({
    windowMs: 10 * MINUTE_MS,
    limit: 20,
    skipSuccessfulRequests: true,
    standardHeaders: true,
    legacyHeaders: false,
    handler: () => {
      throw new AppError(429, 'TOO_MANY_TRIES', 'Too many failed tries. Please wait 10 minutes and try again.');
    },
  });

  router.post('/register', slowDownGuessing, async (req, res) => {
    const user = await register(ctx, parse(registerBody, req.body));
    startSession(ctx, res, user);
    res.status(201).json({ user: presentUser(user) });
  });

  router.post('/login', slowDownGuessing, async (req, res) => {
    const user = await logIn(ctx, parse(loginBody, req.body));
    startSession(ctx, res, user);
    res.json({ user: presentUser(user) });
  });

  router.post('/logout', (_req, res) => {
    endSession(ctx, res);
    res.status(204).end();
  });

  // A guest is a normal answer here, not an error.
  router.get('/session', (req, res) => {
    res.json({ user: req.user ?? null });
  });

  return router;
}
