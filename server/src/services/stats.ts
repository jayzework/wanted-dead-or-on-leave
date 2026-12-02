import type { BountyReason } from '@prisma/client';
import type { Tx } from '../lib/prisma.js';

export interface UserStats {
  userId: number;
  points: number;
  postersCreated: number;
  verifiedSightings: number;
  captures: number;
  solvedInvestigations: number;
}

/**
 * All leaderboard statistics are derived from the bounty ledger, so totals and
 * counts can never drift apart. Optionally restricted to a time window.
 */
export async function statsForUsers(
  tx: Tx,
  userIds?: number[],
  range?: { from: Date; to: Date },
): Promise<UserStats[]> {
  const rows = await tx.bountyTransaction.groupBy({
    by: ['userId', 'reason'],
    where: {
      ...(userIds ? { userId: { in: userIds } } : {}),
      ...(range ? { createdAt: { gte: range.from, lt: range.to } } : {}),
    },
    _sum: { points: true },
    _count: { _all: true },
  });

  const map = new Map<number, UserStats>();
  const ensure = (id: number) => {
    let s = map.get(id);
    if (!s) {
      s = { userId: id, points: 0, postersCreated: 0, verifiedSightings: 0, captures: 0, solvedInvestigations: 0 };
      map.set(id, s);
    }
    return s;
  };
  for (const id of userIds ?? []) ensure(id);

  const field: Record<BountyReason, keyof Omit<UserStats, 'userId' | 'points'>> = {
    POSTER_CREATED: 'postersCreated',
    SIGHTING_VERIFIED: 'verifiedSightings',
    CAPTURE_INFO: 'captures',
    INVESTIGATION_SOLVED: 'solvedInvestigations',
  };
  for (const r of rows) {
    const s = ensure(r.userId);
    s.points += r._sum.points ?? 0;
    s[field[r.reason]] += r._count._all;
  }
  return [...map.values()];
}

/** A calendar month as `YYYY-MM`, with the month restricted to 01-12. */
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Date range for a `YYYY-MM` month (defaults to the current month).
 * Throws a RangeError for anything that is not a real month, rather than
 * letting `Date` silently overflow (e.g. 2026-13 -> January 2027).
 */
export function monthRange(month?: string): { from: Date; to: Date; label: string } {
  const now = new Date();
  let y = now.getFullYear();
  let m = now.getMonth();
  if (month !== undefined) {
    if (!MONTH_RE.test(month)) throw new RangeError(`Invalid month: ${month}`);
    y = Number(month.slice(0, 4));
    m = Number(month.slice(5, 7)) - 1;
  }
  const from = new Date(y, m, 1);
  const to = new Date(y, m + 1, 1);
  return { from, to, label: `${y}-${String(m + 1).padStart(2, '0')}` };
}

/**
 * Fun titles for leaderboard rows. Each headline title goes to exactly one
 * person: the highest-ranked user who leads that category. Rows must be in rank order.
 */
export function assignTitles(ranked: UserStats[]): Map<number, string> {
  const titles = new Map<number, string>();
  const active = ranked.filter((s) => s.points > 0);
  if (active[0]) titles.set(active[0].userId, 'Sheriff Supreme');

  const headline: [keyof UserStats, string][] = [
    ['solvedInvestigations', 'Master Detective'],
    ['captures', 'Bounty Hunter'],
    ['verifiedSightings', 'Professional Snitch'],
    ['postersCreated', 'Most Wanted Creator'],
  ];
  for (const [key, title] of headline) {
    const best = Math.max(0, ...active.filter((s) => !titles.has(s.userId)).map((s) => s[key] as number));
    if (best === 0) continue;
    const winner = active.find((s) => !titles.has(s.userId) && s[key] === best);
    if (winner) titles.set(winner.userId, title);
  }
  for (const s of ranked) {
    if (titles.has(s.userId)) continue;
    titles.set(
      s.userId,
      s.points === 0 ? 'Greenhorn' : s.solvedInvestigations ? 'Gumshoe' : s.verifiedSightings ? 'Lookout' : 'Deputy',
    );
  }
  return titles;
}
