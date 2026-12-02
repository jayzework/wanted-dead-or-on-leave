import type { BountyReason } from '@prisma/client';
import type { Tx } from '../lib/prisma.js';
import { logActivity } from './activity.js';
import { evaluateAchievements } from './achievements.js';

export const POINTS: Record<BountyReason, number> = {
  POSTER_CREATED: 10,
  SIGHTING_VERIFIED: 20,
  CAPTURE_INFO: 50,
  INVESTIGATION_SOLVED: 100,
};

/**
 * Award points for an achievement exactly once. The DB unique constraint on
 * (userId, reason, referenceId) is the source of truth: ON CONFLICT DO NOTHING
 * means concurrent or repeated calls can never double-pay.
 * Returns true if points were actually awarded.
 */
export async function awardBounty(
  tx: Tx,
  args: { userId: number; reason: BountyReason; referenceId: number; description: string },
): Promise<boolean> {
  const points = POINTS[args.reason];
  const { count } = await tx.bountyTransaction.createMany({
    data: [{ ...args, points, description: args.description.slice(0, 200) }],
    skipDuplicates: true,
  });
  if (count === 0) return false;

  const user = await tx.user.findUnique({ where: { id: args.userId }, select: { displayName: true } });
  await logActivity(tx, {
    actorId: args.userId,
    action: 'BOUNTY_AWARDED',
    entityType: 'BOUNTY',
    entityId: args.referenceId,
    message: `${user?.displayName ?? 'Someone'} earned ${points} bounty points — ${args.description}`,
    metadata: { reason: args.reason, points },
  });
  await evaluateAchievements(tx, args.userId);
  return true;
}

/** Reverse an award (e.g. a verified sighting is later rejected, or a poster is deleted). */
export async function revokeBounty(
  tx: Tx,
  args: { userId?: number; reason: BountyReason; referenceId: number; why: string },
) {
  const victims = await tx.bountyTransaction.findMany({
    where: { reason: args.reason, referenceId: args.referenceId, ...(args.userId ? { userId: args.userId } : {}) },
    include: { user: { select: { displayName: true } } },
  });
  if (!victims.length) return;
  await tx.bountyTransaction.deleteMany({ where: { id: { in: victims.map((v) => v.id) } } });
  for (const v of victims) {
    await logActivity(tx, {
      actorId: v.userId,
      action: 'BOUNTY_REVOKED',
      entityType: 'BOUNTY',
      entityId: args.referenceId,
      message: `${v.user.displayName} lost ${v.points} bounty points — ${args.why}`,
      metadata: { reason: args.reason, points: -v.points },
    });
  }
}

/**
 * When a poster is marked CAPTURED, everyone whose verified sighting helped
 * gets the capture bounty (once per user per poster).
 */
export async function awardCaptureBounties(tx: Tx, posterId: number, alias: string) {
  const sightings = await tx.sighting.findMany({
    where: { posterId, status: 'VERIFIED' },
    select: { reporterId: true },
    distinct: ['reporterId'],
  });
  for (const s of sightings) {
    await awardBounty(tx, {
      userId: s.reporterId,
      reason: 'CAPTURE_INFO',
      referenceId: posterId,
      description: `information leading to the capture of “${alias}”`,
    });
  }
}

/**
 * Before a poster is deleted (cascading to its sightings and investigations),
 * reverse every bounty earned through it so no orphaned points remain:
 * SIGHTING_VERIFIED per sighting, INVESTIGATION_SOLVED per investigation and
 * CAPTURE_INFO for the poster itself. POSTER_CREATED is handled by the caller.
 */
export async function revokeForPoster(tx: Tx, posterId: number, alias: string) {
  const sightings = await tx.sighting.findMany({ where: { posterId }, select: { id: true } });
  const investigations = await tx.investigation.findMany({ where: { posterId }, select: { id: true } });
  const why = `poster “${alias}” was torn down`;
  for (const s of sightings) {
    await revokeBounty(tx, { reason: 'SIGHTING_VERIFIED', referenceId: s.id, why });
  }
  for (const i of investigations) {
    await revokeBounty(tx, { reason: 'INVESTIGATION_SOLVED', referenceId: i.id, why });
  }
  await revokeBounty(tx, { reason: 'CAPTURE_INFO', referenceId: posterId, why });
}
