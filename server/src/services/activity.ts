import type { Prisma } from '@prisma/client';
import type { Tx } from '../lib/prisma.js';
import { ACTIVITY_MESSAGE_MAX_LEN } from '../constants.js';

export type ActivityAction =
  | 'USER_LOGGED_IN'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DEACTIVATED'
  | 'USER_REACTIVATED'
  | 'POSTER_CREATED'
  | 'POSTER_UPDATED'
  | 'POSTER_STATUS_CHANGED'
  | 'POSTER_CAPTURED'
  | 'POSTER_DELETED'
  | 'SIGHTING_REPORTED'
  | 'SIGHTING_UPDATED'
  | 'SIGHTING_VERIFIED'
  | 'SIGHTING_REJECTED'
  | 'SIGHTING_DELETED'
  | 'INVESTIGATION_OPENED'
  | 'INVESTIGATION_UPDATED'
  | 'INVESTIGATION_STATUS_CHANGED'
  | 'INVESTIGATION_DELETED'
  | 'NOTE_ADDED'
  | 'BOUNTY_AWARDED'
  | 'BOUNTY_REVOKED'
  | 'ACHIEVEMENT_UNLOCKED';

export interface ActivityInput {
  actorId: number | null;
  action: ActivityAction;
  entityType: 'USER' | 'POSTER' | 'SIGHTING' | 'INVESTIGATION' | 'NOTE' | 'BOUNTY' | 'ACHIEVEMENT';
  entityId?: number | null;
  message: string;
  metadata?: Prisma.InputJsonValue;
}

export async function logActivity(tx: Tx, a: ActivityInput) {
  await tx.activityLog.create({
    data: {
      actorId: a.actorId,
      action: a.action,
      entityType: a.entityType,
      entityId: a.entityId ?? null,
      message: a.message.slice(0, ACTIVITY_MESSAGE_MAX_LEN),
      metadata: a.metadata,
    },
  });
}
