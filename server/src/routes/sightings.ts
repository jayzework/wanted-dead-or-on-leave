import { Router } from 'express';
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
import { canEditSighting } from '../lib/policies.js';
import { requireRole } from '../middleware/auth.js';
import { imageUpload, publicUrlFor, removeUpload } from '../middleware/upload.js';
import { logActivity } from '../services/activity.js';
import { revokeBounty } from '../services/bounty.js';
import { reviewSighting, sightingInclude } from '../services/sightings.js';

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
    prisma.sighting.findMany({
      where,
      include: sightingInclude,
      orderBy: { createdAt: 'desc' },
      ...paginate(q.page, q.pageSize),
    }),
    prisma.sighting.count({ where }),
    prisma.sighting.groupBy({ by: ['status'], _count: { _all: true } }),
  ]);
  const statusCounts = Object.fromEntries(counts.map((c) => [c.status, c._count._all]));
  res.json({ items, statusCounts, ...pageMeta(total, q.page, q.pageSize) });
});

sightingsRouter.get('/:id', async (req, res) => {
  const sighting = await prisma.sighting.findUnique({ where: { id: getId(req) }, include: sightingInclude });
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
      include: sightingInclude,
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
  if (!canEditSighting(me, existing)) {
    throw forbidden(
      existing.reporterId !== me.id
        ? 'You can only edit your own sightings'
        : 'Sightings can only be edited while pending review',
    );
  }
  const newPhoto = publicUrlFor(req.file);
  const sighting = await prisma.$transaction(async (tx) => {
    const s = await tx.sighting.update({
      where: { id },
      data: { ...data, ...(newPhoto ? { photoUrl: newPhoto } : removePhoto === 'true' ? { photoUrl: null } : {}) },
      include: sightingInclude,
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

  const sighting = await prisma.$transaction((tx) => reviewSighting(tx, { existing, status, note, reviewer: me }));
  res.json({ sighting });
});

sightingsRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const me = req.user!;
  const existing = await prisma.sighting.findUnique({ where: { id }, include: { poster: true } });
  if (!existing) throw notFound('Sighting');
  if (!canEditSighting(me, existing)) {
    throw forbidden(
      existing.reporterId !== me.id
        ? 'You can only delete your own sightings'
        : 'Reviewed sightings can only be deleted by an administrator',
    );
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
