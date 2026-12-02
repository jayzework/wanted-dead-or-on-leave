import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { pageMeta, paginate, paginationSchema, parse, publicUserSelect } from '../lib/http.js';
import { ACTIVITY_PAGE_SIZE } from '../constants.js';

export const activityRouter = Router();

activityRouter.get('/', async (req, res) => {
  const q = parse(
    paginationSchema.extend({
      pageSize: paginationSchema.shape.pageSize.removeDefault().default(ACTIVITY_PAGE_SIZE),
      actorId: z.coerce.number().int().positive().optional(),
      entityType: z.enum(['USER', 'POSTER', 'SIGHTING', 'INVESTIGATION', 'NOTE', 'BOUNTY', 'ACHIEVEMENT']).optional(),
      hideLogins: z.enum(['true', 'false']).default('true'),
    }),
    req.query,
  );
  const where: Prisma.ActivityLogWhereInput = {
    ...(q.actorId ? { actorId: q.actorId } : {}),
    ...(q.entityType ? { entityType: q.entityType } : {}),
    ...(q.hideLogins === 'true' ? { action: { not: 'USER_LOGGED_IN' } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      include: { actor: { select: publicUserSelect } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...paginate(q.page, q.pageSize),
    }),
    prisma.activityLog.count({ where }),
  ]);
  res.json({ items, ...pageMeta(total, q.page, q.pageSize) });
});
