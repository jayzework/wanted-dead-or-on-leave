import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { forbidden, pageMeta, paginate, paginationSchema, parse } from '../lib/http.js';
import { isAdmin } from '../middleware/auth.js';
import { assignTitles, MONTH_RE, monthRange, statsForUsers } from '../services/stats.js';
import { POINTS } from '../services/bounty.js';

export const leaderboardRouter = Router();

leaderboardRouter.get('/leaderboard', async (req, res) => {
  const q = parse(
    z.object({
      period: z.enum(['all', 'month']).default('all'),
      month: z.string().regex(MONTH_RE, 'month must be YYYY-MM with a month from 01 to 12').optional(),
    }),
    req.query,
  );
  const users = await prisma.user.findMany({
    where: { isActive: true },
    select: {
      id: true,
      username: true,
      displayName: true,
      avatarUrl: true,
      role: true,
      achievements: { select: { achievement: { select: { code: true, name: true, icon: true } } } },
    },
  });
  const range = q.period === 'month' ? monthRange(q.month) : undefined;
  const stats = await statsForUsers(prisma, users.map((u) => u.id), range);
  stats.sort(
    (a, b) =>
      b.points - a.points ||
      b.solvedInvestigations - a.solvedInvestigations ||
      b.verifiedSightings - a.verifiedSightings ||
      a.userId - b.userId,
  );
  const byId = new Map(users.map((u) => [u.id, u]));
  const titles = assignTitles(stats);

  // Standard competition ranking: ties share a rank.
  let lastPoints = -1;
  let lastRank = 0;
  const rows = stats.map((s, i) => {
    const rank = s.points === lastPoints ? lastRank : i + 1;
    lastPoints = s.points;
    lastRank = rank;
    const u = byId.get(s.userId)!;
    return {
      rank,
      ...s,
      title: titles.get(s.userId)!,
      user: { id: u.id, username: u.username, displayName: u.displayName, avatarUrl: u.avatarUrl, role: u.role },
      achievements: u.achievements.map((a) => a.achievement),
    };
  });
  res.json({ period: q.period, month: range?.label ?? null, rows, rules: POINTS });
});

leaderboardRouter.get('/bounty/transactions', async (req, res) => {
  const q = parse(paginationSchema.extend({ userId: z.coerce.number().int().positive().optional() }), req.query);
  const userId = q.userId ?? req.user!.id;
  if (userId !== req.user!.id && !isAdmin(req)) throw forbidden('You can only view your own bounty history');
  const where = { userId };
  const [items, total] = await Promise.all([
    prisma.bountyTransaction.findMany({ where, orderBy: { createdAt: 'desc' }, ...paginate(q.page, q.pageSize) }),
    prisma.bountyTransaction.count({ where }),
  ]);
  res.json({ items, ...pageMeta(total, q.page, q.pageSize) });
});

leaderboardRouter.get('/achievements', async (_req, res) => {
  const items = await prisma.achievement.findMany({
    include: { _count: { select: { users: true } } },
    orderBy: { id: 'asc' },
  });
  res.json({ items });
});
