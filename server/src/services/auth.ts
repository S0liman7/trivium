import type { Role, User } from '@prisma/client';
import bcrypt from 'bcryptjs';
import type { CookieOptions, Request, RequestHandler, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Context } from '../context.ts';
import { AppError, conflict, forbidden, unauthorized } from '../lib/errors.ts';
import { isUniqueViolation } from '../lib/prisma.ts';
import { DAY_MS } from '../lib/time.ts';

export const SESSION_COOKIE = 'trivium_session';
const SESSION_DAYS = 7;
const HASH_ROUNDS = 10;
// Compared when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not a real password', HASH_ROUNDS);

export type SignedInUser = { id: number; email: string; name: string; role: Role };

declare module 'express-serve-static-core' {
  interface Request {
    user?: SignedInUser;
  }
}

export const presentUser = ({ id, email, name, role }: SignedInUser): SignedInUser => ({ id, email, name, role });

export const hashPassword = (password: string) => bcrypt.hash(password, HASH_ROUNDS);

export async function register(ctx: Context, input: { name: string; email: string; password: string }): Promise<User> {
  const passwordHash = await hashPassword(input.password);
  try {
    return await ctx.prisma.user.create({ data: { name: input.name, email: input.email, passwordHash } });
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const message = 'There is already an account with this email. Try logging in.';
    throw conflict('EMAIL_TAKEN', message, { fields: { email: message } });
  }
}

export async function logIn(ctx: Context, input: { email: string; password: string }): Promise<User> {
  const user = await ctx.prisma.user.findUnique({ where: { email: input.email } });
  const matches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) throw new AppError(401, 'WRONG_LOGIN', 'The email or password is not correct.');
  return user;
}

/** Gives an account the admin panel. False when there is no account with this email. */
export async function makeAdministrator({ prisma }: Pick<Context, 'prisma'>, email: string): Promise<boolean> {
  const { count } = await prisma.user.updateMany({ where: { email: email.trim().toLowerCase() }, data: { role: 'ADMIN' } });
  return count > 0;
}

const cookieOptions = (ctx: Context): CookieOptions => ({
  httpOnly: true, // scripts on the page cannot read the token
  sameSite: 'lax', // other websites cannot use it to send requests
  secure: ctx.isOnline, // only sent over HTTPS
  path: '/',
});

export function createSessionToken(ctx: Context, userId: number): string {
  return jwt.sign({}, ctx.jwtSecret, { subject: String(userId), expiresIn: `${SESSION_DAYS}d`, algorithm: 'HS256' });
}

export function startSession(ctx: Context, res: Response, user: SignedInUser): void {
  res.cookie(SESSION_COOKIE, createSessionToken(ctx, user.id), { ...cookieOptions(ctx), maxAge: SESSION_DAYS * DAY_MS });
}

export function endSession(ctx: Context, res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(ctx));
}

/** Works out who is asking. Guests simply have no `req.user`. */
export function readSession(ctx: Context): RequestHandler {
  return async (req, _res, next) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === 'string') {
      try {
        const { sub } = jwt.verify(token, ctx.jwtSecret, { algorithms: ['HS256'] });
        // Read the account every time, so a deleted account or a changed role counts immediately.
        const user = await ctx.prisma.user.findUnique({ where: { id: Number(sub) } });
        if (user) req.user = presentUser(user);
      } catch (error) {
        if (!(error instanceof jwt.JsonWebTokenError)) throw error;
      }
    }
    next();
  };
}

export function currentUser(req: Request): SignedInUser {
  if (!req.user) throw unauthorized();
  return req.user;
}

export const adminsOnly: RequestHandler = (req, _res, next) => {
  if (currentUser(req).role !== 'ADMIN') throw forbidden();
  next();
};
