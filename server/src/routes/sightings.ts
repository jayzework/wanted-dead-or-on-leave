import { Router } from 'express';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { prisma, type Tx } from '../lib/prisma.js';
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
  publicUserSelect,
} from '../lib/http.js';
import { isAdmin, requireRole } from '../middleware/auth.js';
import { imageUpload, publicUrlFor, removeUpload } from '../middleware/upload.js';
import { logActivity } from '../services/activity.js';
import { awardBounty, revokeBounty } from '../services/bounty.js';

export const sightingsRouter = Router();

const notInFuture = (d: Date) => d.getTime() <= Date.now() + 5 * 60 * 1000;

const createSchema = z.object({
  posterId: z.coerce.number().int().positive(),
  location: z.string().trim().min(1, 'Location is required').max(160),
  seenAt: z.coerce
    .date({ errorMap: () => ({ message: 'A valid date and time is required' }) })
    .refine(notInFuture, 'Sightings cannot be in the future (no fortune tellers allowed)'),
  description: z.string().trim().min(1, 'Description is required').max(2000),
});

const updateSchema = createSchema.omit({ posterId: true }).partial().extend({
  removePhoto: z.enum(['true', 'false']).optional(),
});

const reviewSchema = z.object({
  status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']),
  note: optionalString(280),
});

const include = {
  poster: { select: { id: true, alias: true, targetName: true, photoUrl: true, status: true } },
  reporter: { select: publicUserSelect },
  reviewedBy: { select: publicUserSelect },
} satisfies Prisma.SightingInclude;

sightingsRouter.get('/', async (req, res) => {
  const q = parse(
    paginationSchema.extend({
      status: z.enum(['PENDING', 'VERIFIED', 'REJECTED']).optional(),
      posterId: z.coerce.number().int().positive().optional(),
      reporterId: z.coerce.number().int().positive().optional(),
      search: optionalString(80),
    }),
    req.query,
  );
  const where: Prisma.SightingWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.posterId ? { posterId: q.posterId } : {}),
    ...(q.reporterId ? { reporterId: q.reporterId } : {}),
    ...(q.search
      ? {
          OR: [
            { location: { contains: q.search, mode: 'insensitive' } },
            { description: { contains: q.search, mode: 'insensitive' } },
            { poster: { alias: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [items, total, counts] = await Promise.all([
    prisma.sighting.findMany({ where, include, orderBy: { createdAt: 'desc' }, ...paginate(q.page, q.pageSize) }),
    prisma.sighting.count({ where }),
    prisma.sighting.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const statusCounts = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
  res.json({ items, statusCounts, ...pageMeta(total, q.page, q.pageSize) });
});

sightingsRouter.get('/:id', async (req, res) => {
  const sighting = await prisma.sighting.findUnique({ where: { id: getId(req) }, include });
  if (!sighting) throw notFound('Sighting');
  res.json({ sighting });
});

sightingsRouter.post('/', imageUpload('photo'), async (req, res) => {
  const data = parse(createSchema, req.body);
  const me = req.user!;
  const poster = await prisma.wantedPoster.findUnique({ where: { id: data.posterId } });
  if (!poster) throw notFound('Wanted poster');
  if (poster.status === 'CASE_CLOSED') throw badRequest('That case is closed — no new sightings accepted');

  const sighting = await prisma.$transaction(async (tx) => {
    const s = await tx.sighting.create({
      data: { ...data, photoUrl: publicUrlFor(req.file), reporterId: me.id },
      include,
    });
    await logActivity(tx, {
      actorId: me.id,
      action: 'SIGHTING_REPORTED',
      entityType: 'SIGHTING',
      entityId: s.id,
      message: `${me.displayName} reported a sighting of “${poster.alias}” at ${s.location}`,
    });
    return s;
  });
  res.status(201).json({ sighting });
});

sightingsRouter.patch('/:id', imageUpload('photo'), async (req, res) => {
  const id = getId(req);
  const { removePhoto, ...data } = parse(updateSchema, req.body);
  const me = req.user!;
  const existing = await prisma.sighting.findUnique({ where: { id } });
  if (!existing) throw notFound('Sighting');
  if (!isAdmin(req)) {
    if (existing.reporterId !== me.id) throw forbidden('You can only edit your own sightings');
    if (existing.status !== 'PENDING') throw forbidden('Sightings can only be edited while pending review');
  }
  const newPhoto = publicUrlFor(req.file);
  const sighting = await prisma.$transaction(async (tx) => {
    const s = await tx.sighting.update({
      where: { id },
      data: { ...data, ...(newPhoto ? { photoUrl: newPhoto } : removePhoto === 'true' ? { photoUrl: null } : {}) },
      include,
    });
    await logActivity(tx, {
      actorId: me.id,
      action: 'SIGHTING_UPDATED',
      entityType: 'SIGHTING',
      entityId: id,
      message: `${me.displayName} amended a sighting report of “${s.poster.alias}”`,
    });
    return s;
  });
  if (newPhoto || removePhoto === 'true') await removeUpload(existing.photoUrl);
  res.json({ sighting });
});

/**
 * Undo what verifying a sighting did, once it is no longer VERIFIED (call after the status change):
 * - the reporter's capture bounty, unless they still have another verified sighting of the poster;
 * - the poster's last-seen details, if this sighting supplied them: they fall back to the freshest
 *   of the remaining verified sightings and the creator-reported details;
 * - the MISSING -> LOCATED transition, if no verified sightings remain and the poster is still LOCATED.
 */
async function undoVerificationEffects(
  tx: Tx,
  sighting: { posterId: number; reporterId: number; seenAt: Date; location: string },
  alias: string,
) {
  const { posterId, reporterId } = sighting;
  const reporterStillVerified = await tx.sighting.count({ where: { posterId, reporterId, status: 'VERIFIED' } });
  if (!reporterStillVerified) {
    await revokeBounty(tx, {
      userId: reporterId,
      reason: 'CAPTURE_INFO',
      referenceId: posterId,
      why: `no verified sighting of “${alias}” remains to support the capture`,
    });
  }

  const poster = await tx.wantedPoster.findUniqueOrThrow({ where: { id: posterId } });
  const latest = await tx.sighting.findFirst({
    where: { posterId, status: 'VERIFIED' },
    orderBy: [{ seenAt: 'desc' }, { id: 'desc' }],
    select: { seenAt: true, location: true },
  });
  const data: Prisma.WantedPosterUpdateInput = {};
  if (poster.lastSeenAt.getTime() === sighting.seenAt.getTime() && poster.lastSeenLocation === sighting.location) {
    let next = latest ? { at: latest.seenAt, location: latest.location } : null;
    if (poster.reportedLastSeenAt && poster.reportedLastSeenLocation && (!next || poster.reportedLastSeenAt >= next.at)) {
      next = { at: poster.reportedLastSeenAt, location: poster.reportedLastSeenLocation };
    }
    if (next) {
      data.lastSeenAt = next.at;
      data.lastSeenLocation = next.location;
    }
  }
  if (!latest && poster.status === 'LOCATED') data.status = 'MISSING';
  if (Object.keys(data).length) await tx.wantedPoster.update({ where: { id: posterId }, data });
}

/** Admin verification workflow. Verified sightings pay 20 points and refresh the poster's last-seen info. */
sightingsRouter.post('/:id/review', requireRole('ADMIN'), async (req, res) => {
  const id = getId(req);
  const { status, note } = parse(reviewSchema, req.body);
  const me = req.user!;
  const existing = await prisma.sighting.findUnique({ where: { id }, include: { poster: true } });
  if (!existing) throw notFound('Sighting');
  if (existing.reporterId === me.id && status === 'VERIFIED') {
    throw forbidden('Nice try, partner — you cannot verify your own sighting');
  }

  const sighting = await prisma.$transaction(async (tx) => {
    const s = await tx.sighting.update({
      where: { id },
      data: { status, reviewNote: note ?? null, reviewedById: me.id, reviewedAt: new Date() },
      include,
    });
    if (status === existing.status) return s;

    if (status === 'VERIFIED') {
      await logActivity(tx, {
        actorId: me.id,
        action: 'SIGHTING_VERIFIED',
        entityType: 'SIGHTING',
        entityId: id,
        message: `${me.displayName} verified ${s.reporter.displayName}’s sighting of “${s.poster.alias}”`,
      });
      await awardBounty(tx, {
        userId: existing.reporterId,
        reason: 'SIGHTING_VERIFIED',
        referenceId: id,
        description: `verified sighting of “${existing.poster.alias}”`,
      });
      // Freshest verified intel becomes the poster's "last seen".
      if (existing.seenAt > existing.poster.lastSeenAt) {
        await tx.wantedPoster.update({
          where: { id: existing.posterId },
          data: {
            lastSeenAt: existing.seenAt,
            lastSeenLocation: existing.location,
            ...(existing.poster.status === 'MISSING' ? { status: 'LOCATED' } : {}),
          },
        });
      }
    } else {
      if (existing.status === 'VERIFIED') {
        await revokeBounty(tx, {
          userId: existing.reporterId,
          reason: 'SIGHTING_VERIFIED',
          referenceId: id,
          why: `sighting of “${existing.poster.alias}” was un-verified`,
        });
        await undoVerificationEffects(tx, existing, existing.poster.alias);
      }
      if (status === 'REJECTED') {
        await logActivity(tx, {
          actorId: me.id,
          action: 'SIGHTING_REJECTED',
          entityType: 'SIGHTING',
          entityId: id,
          message: `${me.displayName} rejected ${s.reporter.displayName}’s sighting of “${s.poster.alias}”${note ? `: ${note}` : ''}`,
        });
      }
    }
    return s;
  });
  res.json({ sighting });
});

sightingsRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const me = req.user!;
  const existing = await prisma.sighting.findUnique({ where: { id }, include: { poster: true } });
  if (!existing) throw notFound('Sighting');
  if (!isAdmin(req)) {
    if (existing.reporterId !== me.id) throw forbidden('You can only delete your own sightings');
    if (existing.status !== 'PENDING') throw forbidden('Reviewed sightings can only be deleted by an administrator');
  }
  await prisma.$transaction(async (tx) => {
    if (existing.status === 'VERIFIED') {
      await revokeBounty(tx, {
        userId: existing.reporterId,
        reason: 'SIGHTING_VERIFIED',
        referenceId: id,
        why: `verified sighting of “${existing.poster.alias}” was deleted`,
      });
    }
    await tx.sighting.delete({ where: { id } });
    await logActivity(tx, {
      actorId: me.id,
      action: 'SIGHTING_DELETED',
      entityType: 'SIGHTING',
      entityId: id,
      message: `${me.displayName} deleted a sighting of “${existing.poster.alias}”`,
    });
  });
  await removeUpload(existing.photoUrl);
  res.status(204).end();
});
