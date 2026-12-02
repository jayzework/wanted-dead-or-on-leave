import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { HttpError, parse, publicUserSelect } from '../lib/http.js';
import { clearSessionCookie, currentUser, requireAuth, setSessionCookie, signSession } from '../middleware/auth.js';
import { logActivity } from '../services/activity.js';

export const authRouter = Router();

// 10 login attempts per 15 minutes per IP; successful logins don't count.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many login attempts. The sheriff says: take a breather and try again in 15 minutes.' },
});

const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Username or email is required').max(254),
  password: z.string().min(1, 'Password is required').max(200),
});

// Used to keep timing similar whether or not the user exists.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 12);

authRouter.post('/login', loginLimiter, async (req, res) => {
  const { identifier, password } = parse(loginSchema, req.body);
  const ident = identifier.toLowerCase();
  const user = await prisma.user.findFirst({
    where: { OR: [{ username: ident }, { email: ident }] },
  });
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Invalid username/email or password');
  if (!user.isActive) throw new HttpError(403, 'This account has been deactivated. Contact the sheriff.');

  const sessionUser = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      select: { ...publicUserSelect, email: true },
    });
    await logActivity(tx, {
      actorId: user.id,
      action: 'USER_LOGGED_IN',
      entityType: 'USER',
      entityId: user.id,
      message: `${user.displayName} rode into town (logged in)`,
    });
    return u;
  });

  setSessionCookie(res, signSession(user.id));
  res.json({ user: sessionUser });
});

authRouter.post('/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

authRouter.get('/me', requireAuth, async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: currentUser(req).id },
    select: { ...publicUserSelect, email: true, bio: true },
  });
  res.json({ user });
});
