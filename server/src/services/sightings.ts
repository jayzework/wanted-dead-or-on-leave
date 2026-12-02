import type { Prisma, Sighting, VerificationStatus, WantedPoster } from '@prisma/client';
import type { Tx } from '../lib/prisma.js';
import { publicUserSelect } from '../lib/http.js';
import type { AuthUser } from '../middleware/auth.js';
import { logActivity } from './activity.js';
import { awardBounty, revokeBounty } from './bounty.js';

export const sightingInclude = {
  poster: { select: { id: true, alias: true, targetName: true, photoUrl: true, status: true } },
  reporter: { select: publicUserSelect },
  reviewedBy: { select: publicUserSelect },
} satisfies Prisma.SightingInclude;

export interface ReviewSightingInput {
  /** The sighting as it was before the review, with its poster. */
  existing: Sighting & { poster: WantedPoster };
  status: VerificationStatus;
  note?: string | null;
  reviewer: AuthUser;
}

/**
 * Records an admin review and applies the side effects of the status transition:
 *
 *   -> VERIFIED (from PENDING or REJECTED): log it, award the reporter's bounty and,
 *      if this is the freshest intel, refresh the poster's last-seen info (MISSING -> LOCATED).
 *   -> REJECTED: revoke the bounty if it was VERIFIED, then log the rejection.
 *   -> PENDING:  revoke the bounty if it was VERIFIED (no activity entry).
 *
 * A same-status review only updates the review metadata (note, reviewer, time).
 * Permission checks (admin-only, no self-verification) are the caller's job.
 */
export async function reviewSighting(tx: Tx, { existing, status, note, reviewer }: ReviewSightingInput) {
  const id = existing.id;
  const s = await tx.sighting.update({
    where: { id },
    data: { status, reviewNote: note ?? null, reviewedById: reviewer.id, reviewedAt: new Date() },
    include: sightingInclude,
  });
  if (status === existing.status) return s;

  if (status === 'VERIFIED') {
    await logActivity(tx, {
      actorId: reviewer.id,
      action: 'SIGHTING_VERIFIED',
      entityType: 'SIGHTING',
      entityId: id,
      message: `${reviewer.displayName} verified ${s.reporter.displayName}’s sighting of “${s.poster.alias}”`,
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
    }
    if (status === 'REJECTED') {
      await logActivity(tx, {
        actorId: reviewer.id,
        action: 'SIGHTING_REJECTED',
        entityType: 'SIGHTING',
        entityId: id,
        message: `${reviewer.displayName} rejected ${s.reporter.displayName}’s sighting of “${s.poster.alias}”${note ? `: ${note}` : ''}`,
      });
    }
  }
  return s;
}
