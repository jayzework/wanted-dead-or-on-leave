import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { publicUserSelect } from '../lib/http.js';
import { buildDailyTrend, trendWindowStart } from '../services/trend.js';

export const dashboardRouter = Router();

const ACTIVE = ['WANTED', 'MISSING', 'LOCATED'] as const;

dashboardRouter.get('/', async (_req, res) => {
  const now = new Date();
  const since = trendWindowStart(14, now);

  const [
    totalPosters,
    activeWanted,
    activeInvestigations,
    totalSightings,
    pendingSightings,
    bountySum,
    statusGroups,
    topWanted,
    latestSightings,
    recentPosters,
    trendRows,
    recentActivity,
  ] = await Promise.all([
    prisma.wantedPoster.count(),
    prisma.wantedPoster.count({ where: { status: { in: [...ACTIVE] } } }),
    prisma.investigation.count({ where: { status: { in: ['OPEN', 'UNDER_INVESTIGATION'] } } }),
    prisma.sighting.count(),
    prisma.sighting.count({ where: { status: 'PENDING' } }),
    prisma.bountyTransaction.aggregate({ _sum: { points: true } }),
    prisma.wantedPoster.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.wantedPoster.findMany({
      where: { status: { in: [...ACTIVE] } },
      orderBy: [{ bounty: 'desc' }, { createdAt: 'asc' }],
      take: 5,
      include: { _count: { select: { sightings: true } }, createdBy: { select: publicUserSelect } },
    }),
    prisma.sighting.findMany({
      orderBy: { createdAt: 'desc' },
      take: 6,
      include: {
        poster: { select: { id: true, alias: true, targetName: true, photoUrl: true } },
        reporter: { select: publicUserSelect },
      },
    }),
    prisma.wantedPoster.findMany({
      orderBy: { createdAt: 'desc' },
      take: 4,
      include: { createdBy: { select: publicUserSelect }, _count: { select: { sightings: true, investigations: true } } },
    }),
    prisma.sighting.findMany({ where: { createdAt: { gte: since } }, select: { createdAt: true, status: true } }),
    prisma.activityLog.findMany({
      where: { action: { notIn: ['USER_LOGGED_IN', 'ACHIEVEMENT_UNLOCKED'] } },
      orderBy: { createdAt: 'desc' },
      take: 8,
      include: { actor: { select: publicUserSelect } },
    }),
  ]);

  // Bucket sightings per day for the last 14 days (server local time).
  const trend = buildDailyTrend(trendRows, 14, now);

  res.json({
    stats: {
      totalPosters,
      activeWanted,
      activeInvestigations,
      totalSightings,
      pendingSightings,
      totalBounty: bountySum._sum.points ?? 0,
    },
    mostWanted: topWanted[0] ?? null,
    topWanted,
    latestSightings,
    recentPosters,
    statusBreakdown: ['WANTED', 'MISSING', 'LOCATED', 'CAPTURED', 'CASE_CLOSED'].map((s) => ({
      status: s,
      count: statusGroups.find((g) => g.status === s)?._count._all ?? 0,
    })),
    sightingsTrend: trend,
    recentActivity,
  });
});
