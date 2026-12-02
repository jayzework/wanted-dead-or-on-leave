import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import {
  badRequest,
  forbidden,
  getId,
  notFound,
  optionalString,
  pageMeta,
  paginate,
  paginationSchema,
  parse,
} from '../lib/http.js';
import { isAdmin, requireRole, setSessionCookie, signSession } from '../middleware/auth.js';
import { imageUpload, publicUrlFor, removeUpload } from '../middleware/upload.js';
import { logActivity } from '../services/activity.js';
import { statsForUsers } from '../services/stats.js';

export const usersRouter = Router();

const userSelect = {
  id: true,
  username: true,
  email: true,
  displayName: true,
  avatarUrl: true,
  bio: true,
  role: true,
  isActive: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(200)
  .regex(/[A-Za-z]/, 'Password needs a letter')
  .regex(/[0-9]/, 'Password needs a number');

const username = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(32)
  .regex(/^[a-z0-9_.-]+$/, 'Only letters, numbers, dot, dash and underscore');

const createSchema = z.object({
  username,
  email: z.string().trim().toLowerCase().email().max(254),
  displayName: z.string().trim().min(1).max(80),
  password,
  role: z.enum(['ADMIN', 'MEMBER']).default('MEMBER'),
  bio: optionalString(280),
});

const adminUpdateSchema = z.object({
  username: username.optional(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
  role: z.enum(['ADMIN', 'MEMBER']).optional(),
  isActive: z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean()).optional(),
  bio: optionalString(280),
  password: z.preprocess((v) => (v === '' ? undefined : v), password.optional()),
});

const selfUpdateSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  email: z.string().trim().toLowerCase().email().max(254).optional(),
  bio: optionalString(280),
});

const passwordSchema = z.object({ currentPassword: z.string().min(1), newPassword: password });

// ---------- Self-service (any authenticated user) ----------

usersRouter.patch('/me', imageUpload('avatar'), async (req, res) => {
  const data = parse(selfUpdateSchema, req.body);
  const before = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  const avatarUrl = publicUrlFor(req.file);
  const user = await prisma.user.update({
    where: { id: req.user!.id },
    data: { ...data, ...(avatarUrl ? { avatarUrl } : {}) },
    select: userSelect,
  });
  if (avatarUrl) await removeUpload(before.avatarUrl);
  res.json({ user });
});

usersRouter.post('/me/password', async (req, res) => {
  const { currentPassword, newPassword } = parse(passwordSchema, req.body);
  const me = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
  if (!(await bcrypt.compare(currentPassword, me.passwordHash))) throw badRequest('Current password is incorrect');
  // Bumping tokenVersion signs out every other session; this one gets a fresh cookie.
  const { tokenVersion } = await prisma.user.update({
    where: { id: me.id },
    data: { passwordHash: await bcrypt.hash(newPassword, 12), tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  setSessionCookie(res, signSession(me.id, tokenVersion));
  res.json({ ok: true });
});

// ---------- Directory (light list for pickers; any user) ----------

usersRouter.get('/directory', async (_req, res) => {
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: { id: true, username: true, displayName: true, avatarUrl: true, role: true },
    orderBy: { displayName: 'asc' },
  });
  res.json({ users });
});

// ---------- Profile & activity (self, or admin for anyone) ----------

usersRouter.get('/:id', async (req, res) => {
  const id = getId(req);
  if (id !== req.user!.id && !isAdmin(req)) throw forbidden('You can only view your own profile');
  const user = await prisma.user.findUnique({ where: { id }, select: userSelect });
  if (!user) throw notFound('User');

  const [[stats], achievements, transactions, allStats] = await Promise.all([
    statsForUsers(prisma, [id]),
    prisma.userAchievement.findMany({
      where: { userId: id },
      include: { achievement: true },
      orderBy: { awardedAt: 'desc' },
    }),
    prisma.bountyTransaction.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 50 }),
    statsForUsers(prisma, (await prisma.user.findMany({ select: { id: true } })).map((u) => u.id)),
  ]);
  const rank = allStats.sort((a, b) => b.points - a.points).findIndex((s) => s.userId === id) + 1;
  res.json({ user, stats: { ...stats, rank }, achievements, transactions });
});

usersRouter.get('/:id/activity', async (req, res) => {
  const id = getId(req);
  if (id !== req.user!.id && !isAdmin(req)) throw forbidden('You can only view your own activity');
  const { page, pageSize } = parse(paginationSchema, req.query);
  const where = { actorId: id };
  const [items, total] = await Promise.all([
    prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(page, pageSize) }),
    prisma.activityLog.count({ where }),
  ]);
  res.json({ items, ...pageMeta(total, page, pageSize) });
});

// ---------- Admin user management ----------

usersRouter.get('/', requireRole('ADMIN'), async (req, res) => {
  const q = parse(
    paginationSchema.extend({
      search: z.string().trim().max(80).optional(),
      role: z.enum(['ADMIN', 'MEMBER']).optional(),
      active: z.enum(['true', 'false']).optional(),
    }),
    req.query,
  );
  const where: Prisma.UserWhereInput = {
    ...(q.role ? { role: q.role } : {}),
    ...(q.active ? { isActive: q.active === 'true' } : {}),
    ...(q.search
      ? {
          OR: [
            { username: { contains: q.search, mode: 'insensitive' } },
            { displayName: { contains: q.search, mode: 'insensitive' } },
            { email: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, select: userSelect, orderBy: { createdAt: 'asc' }, ...paginate(q.page, q.pageSize) }),
    prisma.user.count({ where }),
  ]);
  const stats = await statsForUsers(prisma, items.map((u) => u.id));
  const byId = new Map(stats.map((s) => [s.userId, s]));
  res.json({ items: items.map((u) => ({ ...u, points: byId.get(u.id)?.points ?? 0 })), ...pageMeta(total, q.page, q.pageSize) });
});

usersRouter.post('/', requireRole('ADMIN'), async (req, res) => {
  const data = parse(createSchema, req.body);
  const user = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        username: data.username,
        email: data.email,
        displayName: data.displayName,
        role: data.role,
        bio: data.bio,
        passwordHash: await bcrypt.hash(data.password, 12),
      },
      select: userSelect,
    });
    await logActivity(tx, {
      actorId: req.user!.id,
      action: 'USER_CREATED',
      entityType: 'USER',
      entityId: u.id,
      message: `${req.user!.displayName} deputized a new recruit: ${u.displayName}`,
    });
    return u;
  });
  res.status(201).json({ user });
});

usersRouter.patch('/:id', requireRole('ADMIN'), async (req, res) => {
  const id = getId(req);
  const data = parse(adminUpdateSchema, req.body);
  const target = await prisma.user.findUnique({ where: { id } });
  if (!target) throw notFound('User');

  // Guard rails: an admin can't lock themselves out, and the last active admin can't be removed.
  if (id === req.user!.id && (data.isActive === false || data.role === 'MEMBER')) {
    throw badRequest('You cannot deactivate or demote your own account');
  }
  if (target.role === 'ADMIN' && (data.isActive === false || data.role === 'MEMBER')) {
    const admins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
    if (admins <= 1) throw badRequest('At least one active administrator is required');
  }

  const { password: newPassword, ...rest } = data;
  // A password reset or deactivation revokes all of the target's existing sessions.
  const revokeSessions = Boolean(newPassword) || data.isActive === false;
  const { tokenVersion, ...user } = await prisma.$transaction(async (tx) => {
    const u = await tx.user.update({
      where: { id },
      data: {
        ...rest,
        ...(newPassword ? { passwordHash: await bcrypt.hash(newPassword, 12) } : {}),
        ...(revokeSessions ? { tokenVersion: { increment: 1 } } : {}),
      },
      select: { ...userSelect, tokenVersion: true },
    });
    const action =
      data.isActive === false && target.isActive
        ? 'USER_DEACTIVATED'
        : data.isActive === true && !target.isActive
          ? 'USER_REACTIVATED'
          : 'USER_UPDATED';
    const verb = { USER_DEACTIVATED: 'deactivated', USER_REACTIVATED: 'reactivated', USER_UPDATED: 'updated' }[action];
    await logActivity(tx, {
      actorId: req.user!.id,
      action,
      entityType: 'USER',
      entityId: id,
      message: `${req.user!.displayName} ${verb} the account of ${u.displayName}${data.role && data.role !== target.role ? ` (role → ${data.role})` : ''}`,
    });
    return u;
  });
  // An admin resetting their own password stays signed in on this device.
  if (revokeSessions && id === req.user!.id) setSessionCookie(res, signSession(id, tokenVersion));
  res.json({ user });
});
