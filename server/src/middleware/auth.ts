import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { Role } from '@prisma/client';
import { config } from '../config.js';
import { prisma } from '../lib/prisma.js';
import { HttpError } from '../lib/http.js';

export interface AuthUser {
  id: number;
  username: string;
  displayName: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

/**
 * Sessions are stateless JWTs, but each carries the user's `tokenVersion` (`tv`).
 * Bumping `User.tokenVersion` (logout, password change, admin password reset or
 * deactivation) invalidates every token issued before the bump.
 */
export function signSession(userId: number, tokenVersion: number): string {
  return jwt.sign({ sub: String(userId), tv: tokenVersion }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/** Verifies a session JWT's signature and expiry; returns null for anything invalid. */
function decodeSession(token: string): { userId: number; tokenVersion: number } | null {
  try {
    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    const userId = Number(payload.sub);
    const tokenVersion = payload.tv;
    if (!Number.isInteger(userId) || !Number.isInteger(tokenVersion)) return null;
    return { userId, tokenVersion };
  } catch {
    return null;
  }
}

/**
 * Revokes every session of the user who owns `token`, if the token is still current.
 * Used by logout so that a copied cookie stops working once its owner signs out.
 */
export async function revokeSessionToken(token: string | undefined): Promise<void> {
  const session = token ? decodeSession(token) : null;
  if (!session) return;
  await prisma.user.updateMany({
    where: { id: session.userId, tokenVersion: session.tokenVersion },
    data: { tokenVersion: { increment: 1 } },
  });
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProd,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(config.cookieName, { path: '/' });
}

/**
 * Verifies the session JWT and re-loads the user on every request, so that
 * deactivated users, role changes and revoked sessions (tokenVersion) take effect
 * immediately. Only the httpOnly session cookie is accepted.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token: string | undefined = req.cookies?.[config.cookieName];
  if (!token) return next(new HttpError(401, 'Not authenticated'));

  const session = decodeSession(token);
  if (!session) return next(new HttpError(401, 'Session expired or invalid'));

  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, username: true, displayName: true, role: true, isActive: true, tokenVersion: true },
  });
  if (!user || !user.isActive) return next(new HttpError(401, 'Account is not active'));
  if (user.tokenVersion !== session.tokenVersion) return next(new HttpError(401, 'Session expired or invalid'));

  req.user = { id: user.id, username: user.username, displayName: user.displayName, role: user.role };
  next();
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Not authenticated'));
    if (!roles.includes(req.user.role)) return next(new HttpError(403, 'Administrator access required'));
    next();
  };
}

export const isAdmin = (req: Request) => req.user?.role === 'ADMIN';
