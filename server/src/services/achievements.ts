import type { Tx } from '../lib/prisma.js';
import { logActivity } from './activity.js';
import { statsForUsers, type UserStats } from './stats.js';
import { ACHIEVEMENT_THRESHOLDS as T } from '../constants.js';

export interface AchievementDef {
  code: string;
  name: string;
  description: string;
  icon: string;
  earned: (s: UserStats) => boolean;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    code: 'DEPUTIZED',
    name: 'Deputized',
    description: 'Earned your very first bounty points.',
    icon: '🔰',
    earned: (s) => s.points > 0,
  },
  {
    code: 'MOST_WANTED_CREATOR',
    name: 'Most Wanted Creator',
    description: `Pinned ${T.MOST_WANTED_CREATOR_POSTERS} or more wanted posters to the board.`,
    icon: '📜',
    earned: (s) => s.postersCreated >= T.MOST_WANTED_CREATOR_POSTERS,
  },
  {
    code: 'PROFESSIONAL_SNITCH',
    name: 'Professional Snitch',
    description: `Had ${T.PROFESSIONAL_SNITCH_SIGHTINGS} or more sightings verified by the sheriff.`,
    icon: '👀',
    earned: (s) => s.verifiedSightings >= T.PROFESSIONAL_SNITCH_SIGHTINGS,
  },
  {
    code: 'BOUNTY_HUNTER',
    name: 'Bounty Hunter',
    description: 'Provided information that led to a capture.',
    icon: '🎯',
    earned: (s) => s.captures >= 1,
  },
  {
    code: 'MASTER_DETECTIVE',
    name: 'Master Detective',
    description: 'Cracked an investigation wide open.',
    icon: '🔎',
    earned: (s) => s.solvedInvestigations >= 1,
  },
  {
    code: 'SHERIFF_SUPREME',
    name: 'Sheriff Supreme',
    description: `Amassed ${T.SHERIFF_SUPREME_POINTS} or more bounty points.`,
    icon: '⭐',
    earned: (s) => s.points >= T.SHERIFF_SUPREME_POINTS,
  },
];

/**
 * Grants any achievements the user now qualifies for. Achievements are
 * permanent once unlocked (they are not revoked if points are later reversed).
 */
export async function evaluateAchievements(tx: Tx, userId: number) {
  const [stats] = await statsForUsers(tx, [userId]);
  if (!stats) return;
  const qualifies = ACHIEVEMENTS.filter((a) => a.earned(stats)).map((a) => a.code);
  if (!qualifies.length) return;

  const catalog = await tx.achievement.findMany({ where: { code: { in: qualifies } } });
  const existing = await tx.userAchievement.findMany({
    where: { userId, achievementId: { in: catalog.map((c) => c.id) } },
    select: { achievementId: true },
  });
  const have = new Set(existing.map((e) => e.achievementId));
  const fresh = catalog.filter((c) => !have.has(c.id));
  if (!fresh.length) return;

  await tx.userAchievement.createMany({
    data: fresh.map((c) => ({ userId, achievementId: c.id })),
    skipDuplicates: true,
  });
  const user = await tx.user.findUnique({ where: { id: userId }, select: { displayName: true } });
  for (const c of fresh) {
    await logActivity(tx, {
      actorId: userId,
      action: 'ACHIEVEMENT_UNLOCKED',
      entityType: 'ACHIEVEMENT',
      entityId: c.id,
      message: `${user?.displayName ?? 'Someone'} unlocked the “${c.name}” achievement ${c.icon}`,
    });
  }
}
