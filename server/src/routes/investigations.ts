import { Router } from 'express';
import { z } from 'zod';
import type { InvestigationStatus, Prisma } from '@prisma/client';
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
  publicUserSelect,
} from '../lib/http.js';
import { isAdmin } from '../middleware/auth.js';
import { logActivity } from '../services/activity.js';
import { awardBounty, revokeBounty } from '../services/bounty.js';

export const investigationsRouter = Router();

const STATUSES = ['OPEN', 'UNDER_INVESTIGATION', 'SOLVED', 'CLOSED'] as const;
const LABEL: Record<InvestigationStatus, string> = {
  OPEN: 'Open',
  UNDER_INVESTIGATION: 'Under Investigation',
  SOLVED: 'Solved',
  CLOSED: 'Closed',
};

const nullableId = z.preprocess(
  (v) => (v === '' || v === null ? null : v),
  z.coerce.number().int().positive().nullable(),
);

const createSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120),
  posterId: z.coerce.number().int().positive({ message: 'Choose a wanted individual' }),
  investigatorId: nullableId.optional(),
  description: z.string().trim().min(1, 'Description is required').max(4000),
  evidence: optionalString(8000),
  status: z.enum(STATUSES).default('OPEN'),
});
const updateSchema = createSchema.partial();

const noteSchema = z.object({
  content: z.string().trim().min(1, 'Note cannot be empty').max(4000),
  isEvidence: z.boolean().default(false),
});

const listInclude = {
  poster: { select: { id: true, alias: true, targetName: true, photoUrl: true, status: true } },
  investigator: { select: publicUserSelect },
  createdBy: { select: publicUserSelect },
  _count: { select: { notes: true } },
} satisfies Prisma.InvestigationInclude;

/** Admin, the case creator, or the assigned investigator may manage a case. */
function canManage(req: Express.Request, inv: { createdById: number; investigatorId: number | null }) {
  const me = req.user!;
  return me.role === 'ADMIN' || inv.createdById === me.id || inv.investigatorId === me.id;
}

investigationsRouter.get('/', async (req, res) => {
  const q = parse(
    paginationSchema.extend({
      status: z.enum(STATUSES).optional(),
      posterId: z.coerce.number().int().positive().optional(),
      investigatorId: z.coerce.number().int().positive().optional(),
      search: optionalString(80),
    }),
    req.query,
  );
  const where: Prisma.InvestigationWhereInput = {
    ...(q.status ? { status: q.status } : {}),
    ...(q.posterId ? { posterId: q.posterId } : {}),
    ...(q.investigatorId ? { investigatorId: q.investigatorId } : {}),
    ...(q.search
      ? {
          OR: [
            { title: { contains: q.search, mode: 'insensitive' } },
            { description: { contains: q.search, mode: 'insensitive' } },
            { poster: { alias: { contains: q.search, mode: 'insensitive' } } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.investigation.findMany({
      where,
      include: listInclude,
      orderBy: { updatedAt: 'desc' },
      ...paginate(q.page, q.pageSize),
    }),
    prisma.investigation.count({ where }),
  ]);
  res.json({ items, ...pageMeta(total, q.page, q.pageSize) });
});

investigationsRouter.get('/:id', async (req, res) => {
  const investigation = await prisma.investigation.findUnique({
    where: { id: getId(req) },
    include: {
      ...listInclude,
      notes: { include: { author: { select: publicUserSelect } }, orderBy: { createdAt: 'asc' } },
    },
  });
  if (!investigation) throw notFound('Investigation');
  res.json({ investigation, canManage: canManage(req, investigation) });
});

async function assertInvestigator(id: number | null | undefined) {
  if (!id) return;
  const u = await prisma.user.findUnique({ where: { id } });
  if (!u || !u.isActive) throw badRequest('Assigned investigator must be an active user');
}

investigationsRouter.post('/', async (req, res) => {
  const data = parse(createSchema, req.body);
  const me = req.user!;
  const poster = await prisma.wantedPoster.findUnique({ where: { id: data.posterId } });
  if (!poster) throw badRequest('That wanted individual does not exist');
  await assertInvestigator(data.investigatorId);
  if (data.status === 'SOLVED') throw badRequest('A new case cannot start out solved');

  const investigation = await prisma.$transaction(async (tx) => {
    const inv = await tx.investigation.create({
      data: { ...data, investigatorId: data.investigatorId ?? null, createdById: me.id },
      include: listInclude,
    });
    await logActivity(tx, {
      actorId: me.id,
      action: 'INVESTIGATION_OPENED',
      entityType: 'INVESTIGATION',
      entityId: inv.id,
      message: `${me.displayName} opened case file “${inv.title}” on “${poster.alias}”${inv.investigator ? `, assigned to ${inv.investigator.displayName}` : ''}`,
    });
    return inv;
  });
  res.status(201).json({ investigation });
});

investigationsRouter.patch('/:id', async (req, res) => {
  const id = getId(req);
  const data = parse(updateSchema, req.body);
  const me = req.user!;
  const existing = await prisma.investigation.findUnique({ where: { id } });
  if (!existing) throw notFound('Investigation');
  if (!canManage(req, existing)) {
    throw forbidden('Only the assigned investigator, the case creator or an administrator can update this case');
  }
  const reassigning = data.investigatorId !== undefined && data.investigatorId !== existing.investigatorId;
  if (reassigning && !(isAdmin(req) || existing.createdById === me.id)) {
    throw forbidden('Only the case creator or an administrator can reassign the investigator');
  }
  if (reassigning) await assertInvestigator(data.investigatorId);
  if (data.posterId && data.posterId !== existing.posterId) {
    if (!(await prisma.wantedPoster.findUnique({ where: { id: data.posterId } }))) {
      throw badRequest('That wanted individual does not exist');
    }
  }

  const statusChanged = data.status && data.status !== existing.status;
  const solving = statusChanged && data.status === 'SOLVED';
  const unsolving = statusChanged && existing.status === 'SOLVED';

  const investigation = await prisma.$transaction(async (tx) => {
    // Whoever solves an unassigned case becomes its investigator.
    const investigatorId =
      solving && !(data.investigatorId ?? existing.investigatorId) ? me.id : data.investigatorId;
    const inv = await tx.investigation.update({
      where: { id },
      data: {
        ...data,
        ...(investigatorId !== undefined ? { investigatorId } : {}),
        ...(solving ? { solvedAt: new Date() } : {}),
        ...(unsolving ? { solvedAt: null } : {}),
      },
      include: listInclude,
    });
    await logActivity(tx, {
      actorId: me.id,
      action: statusChanged ? 'INVESTIGATION_STATUS_CHANGED' : 'INVESTIGATION_UPDATED',
      entityType: 'INVESTIGATION',
      entityId: id,
      message: statusChanged
        ? `${me.displayName} moved case “${inv.title}” from ${LABEL[existing.status]} to ${LABEL[data.status!]}`
        : `${me.displayName} updated case file “${inv.title}”`,
    });
    // Re-opening or closing a solved case revokes the solve bounty, so a case only ever
    // pays whoever solved it most recently.
    if (unsolving) {
      await revokeBounty(tx, {
        reason: 'INVESTIGATION_SOLVED',
        referenceId: id,
        why: `case “${inv.title}” is no longer solved`,
      });
    }
    if (solving && inv.investigatorId) {
      await awardBounty(tx, {
        userId: inv.investigatorId,
        reason: 'INVESTIGATION_SOLVED',
        referenceId: id,
        description: `cracked the case “${inv.title}”`,
      });
    }
    return inv;
  });
  res.json({ investigation });
});

investigationsRouter.delete('/:id', async (req, res) => {
  const id = getId(req);
  const me = req.user!;
  const existing = await prisma.investigation.findUnique({ where: { id } });
  if (!existing) throw notFound('Investigation');
  if (!(isAdmin(req) || existing.createdById === me.id)) {
    throw forbidden('Only the case creator or an administrator can delete this case');
  }
  await prisma.$transaction(async (tx) => {
    await tx.investigation.delete({ where: { id } });
    await logActivity(tx, {
      actorId: me.id,
      action: 'INVESTIGATION_DELETED',
      entityType: 'INVESTIGATION',
      entityId: id,
      message: `${me.displayName} shredded the case file “${existing.title}”`,
    });
  });
  res.status(204).end();
});

// ---- Notes: any deputy can contribute to an investigation ----

investigationsRouter.post('/:id/notes', async (req, res) => {
  const id = getId(req);
  const data = parse(noteSchema, req.body);
  const me = req.user!;
  const inv = await prisma.investigation.findUnique({ where: { id } });
  if (!inv) throw notFound('Investigation');
  if (inv.status === 'CLOSED') throw badRequest('This case is closed; no further notes can be added');

  const note = await prisma.$transaction(async (tx) => {
    const n = await tx.investigationNote.create({
      data: { ...data, investigationId: id, authorId: me.id },
      include: { author: { select: publicUserSelect } },
    });
    await tx.investigation.update({ where: { id }, data: { updatedAt: new Date() } });
    await logActivity(tx, {
      actorId: me.id,
      action: 'NOTE_ADDED',
      entityType: 'INVESTIGATION',
      entityId: id,
      message: `${me.displayName} added ${data.isEvidence ? 'evidence' : 'a note'} to case “${inv.title}”`,
    });
    return n;
  });
  res.status(201).json({ note });
});

investigationsRouter.delete('/:id/notes/:noteId', async (req, res) => {
  const id = getId(req);
  const noteId = getId(req, 'noteId');
  const note = await prisma.investigationNote.findFirst({ where: { id: noteId, investigationId: id } });
  if (!note) throw notFound('Note');
  if (note.authorId !== req.user!.id && !isAdmin(req)) throw forbidden('You can only delete your own notes');
  await prisma.investigationNote.delete({ where: { id: noteId } });
  res.status(204).end();
});
