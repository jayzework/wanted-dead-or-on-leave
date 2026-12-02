import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import {
  forbidden,
  getId,
  notFound,
  optionalString,
  pageMeta,
  paginate,
  paginationSchema,
  parse,
  publicUserSelect,
} from '../lib/http.js';
import { isAdmin } from '../middleware/auth.js';
import { imageUpload, publicUrlFor, removeUpload } from '../middleware/upload.js';
import { logActivity } from '../services/activity.js';
import { awardBounty, awardCaptureBounties, revokeBounty } from '../services/bounty.js';

export const postersRouter = Router();

const STATUSES = ['WANTED', 'MISSING', 'LOCATED', 'CAPTURED', 'CASE_CLOSED'] as const;
const THREATS = ['MILDLY_ANNOYING', 'SUSPICIOUS', 'EXTREMELY_SUSPICIOUS', 'DANGEROUSLY_CHARMING', 'PUBLIC_MENACE'] as const;
const STATUS_LABEL: Record<(typeof STATUSES)[number], string> = {
  WANTED: 'Wanted',
  MISSING: 'Missing',
  LOCATED: 'Located',
  CAPTURED: 'Captured',
  CASE_CLOSED: 'Case Closed',
};

const optionalId = z.preprocess(
  (v) => (v === '' || v === 'null' || v === null ? null : v),
  z.coerce.number().int().positive().nullable().optional(),
);

const posterSchema = z.object({
  targetName: z.string().trim().min(1, 'Target name is required').max(80),
  alias: z.string().trim().min(1, 'Alias is required').max(80),
  description: z.string().trim().min(1, 'Description is required').max(4000),
  lastSeenLocation: z.string().trim().min(1, 'Last seen location is required').max(160),
  lastSeenAt: z.coerce.date({ errorMap: () => ({ message: 'A valid date and time is required' }) }),
  reason: z.string().trim().min(1, 'Reason is required').max(500),
  bounty: z.coerce.number().int().min(1, 'Bounty must be at least 1').max(1_000_000),
  threatLevel: z.enum(THREATS),
  status: z.enum(STATUSES).default('WANTED'),
  targetUserId: optionalId,
});

const updateSchema = posterSchema.partial().extend({
  removePhoto: z.enum(['true', 'false']).optional(),
});

const listSchema = paginationSchema.extend({
  search: optionalString(80),
  status: z.enum(STATUSES).optional(),
  threatLevel: z.enum(THREATS).optional(),
  createdBy: z.coerce.number().int().positive().optional(),
  sort: z.enum(['newest', 'oldest', 'bounty', 'lastSeen']).default('newest'),
});

const listInclude = {
  createdBy: { select: publicUserSelect },
  _count: { select: { sightings: true, investigations: true } },
} satisfies Prisma.WantedPosterInclude;

postersRouter.get('/', async (req, res) => {
  const q = parse(listSchema, req.query);
  const where: Prisma.WantedPosterWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.threatLevel ? { threatLevel: q.threatLevel } : {}),
    ...(q.createdBy ? { createdById: q.createdBy } : {}),
    ...(q.search
      ? {
          OR: [
            { targetName: { contains: q.search, mode: 'insensitive' } },
            { alias: { contains: q.search, mode: 'insensitive' } },
            { reason: { contains: q.search, mode: 'insensitive' } },
            { lastSeenLocation: { contains: q.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const orderBy: Prisma.WantedPosterOrderByWithRelationInput[] = {
    newest: [{ createdAt: 'desc' as const }],
    oldest: [{ createdAt: 'asc' as const }],
    bounty: [{ bounty: 'desc' as const }, { createdAt: 'desc' as const }],
    lastSeen: [{ lastSeenAt: 'desc' as const }],
  }[q.sort];
  const [items, total] = await Promise.all([
    prisma.wantedPoster.findMany({ where, include: listInclude, orderBy, ...paginate(q.page, q.pageSize) }),
    prisma.wantedPoster.count({ where }),
  ]);
  res.json({ items, ...pageMeta(total, q.page, q.pageSize) });
});

/** Lightweight list for dropdowns. */
postersRouter.get('/options', async (_req, res) => {
  const items = await prisma.wantedPoster.findMany({
    select: { id: true, targetName: true, alias: true, status: true },
    orderBy: { alias: 'asc' },
  });
  res.json({ items });
});

postersRouter.get('/:id', async (req, res) => {
  const id = getId(req);
  const poster = await prisma.wantedPoster.findUnique({
    where: { id },
    include: {
      ...listInclude,
      targetUser: { select: publicUserSelect },
      sightings: {
        include: { reporter: { select: publicUserSelect } },
        orderBy: { seenAt: 'desc' },
        take: 20,
      },
      investigations: {
        include: { investigator: { select: publicUserSelect } },
        orderBy: { updatedAt: 'desc' },
      },
    },
  });
  if (!poster) throw notFound('Wanted poster');
  res.json({ poster });
});

postersRouter.post('/', imageUpload('photo'), async (req, res) => {
  const data = parse(posterSchema, req.body);
  const me = req.user!;
  const poster = await prisma.$transaction(async (tx) => {
    const p = await tx.wantedPoster.create({
      data: {
        ...data,
        targetUserId: data.targetUserId ?? null,
        photoUrl: publicUrlFor(req.file),
        createdById: me.id,
        capturedAt: data.status === 'CAPTURED' ? new Date() : null,
        reportedLastSeenAt: data.lastSeenAt,
        reportedLastSeenLocation: data.lastSeenLocation,
      },
      include: listInclude,
    });
    await logActivity(tx, {
      actorId: me.id,
      action: 'POSTER_CREATED',
      entityType: 'POSTER',
      entityId: p.id,
      message: `${me.displayName} nailed up a WANTED poster for “${p.alias}” (${p.targetName}) — ${p.bounty} pts bounty`,
    });
    await awardBounty(tx, {
      userId: me.id,
      reason: 'POSTER_CREATED',
      referenceId: p.id,
      description: `created the wanted poster “${p.alias}”`,
    });
    return p;
  });
  res.status(201).json({ poster });
});

postersRouter.patch('/:id', imageUpload('photo'), async (req, res) => {
  const id = getId(req);
  const { removePhoto, ...data } = parse(updateSchema, req.body);
  const me = req.user!;
  const existing = await prisma.wantedPoster.findUnique({ where: { id } });
  if (!existing) throw notFound('Wanted poster');
  if (existing.createdById !== me.id && !isAdmin(req)) {
    throw forbidden('Only the poster’s creator or an administrator can edit it');
  }

  const newPhoto = publicUrlFor(req.file);
  const statusChanged = data.status && data.status !== existing.status;
  const uncapturing = statusChanged && existing.status === 'CAPTURED';
  // A manual change to the last-seen details becomes the new creator-reported baseline.
  const lastSeenEdited =
    (data.lastSeenAt !== undefined && data.lastSeenAt.getTime() !== existing.lastSeenAt.getTime()) ||
    (data.lastSeenLocation !== undefined && data.lastSeenLocation !== existing.lastSeenLocation);

  const poster = await prisma.$transaction(async (tx) => {
    const p = await tx.wantedPoster.update({
      where: { id },
      data: {
        ...data,
        ...(newPhoto ? { photoUrl: newPhoto } : removePhoto === 'true' ? { photoUrl: null } : {}),
        ...(statusChanged && data.status === 'CAPTURED' ? { capturedAt: new Date() } : {}),
        ...(uncapturing ? { capturedAt: null } : {}),
        ...(lastSeenEdited
          ? {
              reportedLastSeenAt: data.lastSeenAt ?? existing.lastSeenAt,
              reportedLastSeenLocation: data.lastSeenLocation ?? existing.lastSeenLocation,
            }
          : {}),
      },
      include: listInclude,
    });
    if (statusChanged) {
      const captured = data.status === 'CAPTURED';
      await logActivity(tx, {
        actorId: me.id,
        action: captured ? 'POSTER_CAPTURED' : 'POSTER_STATUS_CHANGED',
        entityType: 'POSTER',
        entityId: id,
        message: captured
          ? `🚨 “${p.alias}” has been CAPTURED! Marked by ${me.displayName}`
          : `${me.displayName} changed “${p.alias}” from ${STATUS_LABEL[existing.status]} to ${STATUS_LABEL[data.status!]}`,
      });
      if (captured) await awardCaptureBounties(tx, id, p.alias);
      // Leaving CAPTURED undoes the capture, so its bounties are revoked (and paid again on re-capture).
      if (uncapturing) {
        await revokeBounty(tx, {
          reason: 'CAPTURE_INFO',
          referenceId: id,
          why: `“${p.alias}” is no longer marked as captured`,
        });
      }
    } else {
      await logActivity(tx, {
        actorId: me.id,
        action: 'POSTER_UPDATED',
        entityType: 'POSTER',
        entityId: id,
        message: `${me.displayName} updated the wanted poster for “${p.alias}”`,
      });
    }
    return p;
  });

  if (newPhoto || removePhoto === 'true') await removeUpload(existing.photoUrl);
  res.json({ poster });
});

postersRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const me = req.user!;
  const existing = await prisma.wantedPoster.findUnique({ where: { id } });
  if (!existing) throw notFound('Wanted poster');
  if (existing.createdById !== me.id && !isAdmin(req)) {
    throw forbidden('Only the poster’s creator or an administrator can delete it');
  }
  const sightingPhotos = await prisma.sighting.findMany({
    where: { posterId: id, photoUrl: { not: null } },
    select: { photoUrl: true },
  });

  await prisma.$transaction(async (tx) => {
    // Creation points are reversed so posters can't be farmed by create/delete.
    await revokeBounty(tx, {
      userId: existing.createdById,
      reason: 'POSTER_CREATED',
      referenceId: id,
      why: `poster “${existing.alias}” was torn down`,
    });
    await tx.wantedPoster.delete({ where: { id } }); // cascades to sightings & investigations
    await logActivity(tx, {
      actorId: me.id,
      action: 'POSTER_DELETED',
      entityType: 'POSTER',
      entityId: id,
      message: `${me.displayName} tore down the wanted poster for “${existing.alias}”`,
    });
  });

  await removeUpload(existing.photoUrl);
  for (const s of sightingPhotos) await removeUpload(s.photoUrl);
  res.status(204).end();
});
