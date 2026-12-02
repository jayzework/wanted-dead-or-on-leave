import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { idParam, paginationSchema, parse, publicUserSelect } from '../lib/http.js';
import { compact, paged } from '../lib/prismaHelpers.js';
import { ENTITY_TYPES } from '../services/activity.js';

export const activityRouter = Router();

activityRouter.get('/', async (req, res) => {
  const q = parse(
    paginationSchema.extend({
      pageSize: z.coerce.number().int().min(1).max(100).default(25),
      actorId: idParam.optional(),
      entityType: z.enum(ENTITY_TYPES).optional(),
      hideLogins: z.enum(['true', 'false']).default('true'),
    }),
    req.query,
  );
  const where: Prisma.ActivityLogWhereInput = compact({
    actorId: q.actorId,
    entityType: q.entityType,
    action: q.hideLogins === 'true' ? { not: 'USER_LOGGED_IN' } : undefined,
  });
  res.json(
    await paged(
      q,
      (window) =>
        prisma.activityLog.findMany({
          where,
          include: { actor: { select: publicUserSelect } },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          ...window,
        }),
      () => prisma.activityLog.count({ where }),
    ),
  );
});
