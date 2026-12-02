import { Router } from 'express';
import { InvestigationStatus, PosterStatus } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { publicUserSelect } from '../lib/http.js';

export const dashboardRouter = Router();

const ACTIVE_POSTERS: PosterStatus[] = [PosterStatus.WANTED, PosterStatus.MISSING, PosterStatus.LOCATED];
const ACTIVE_INVESTIGATIONS: InvestigationStatus[] = [InvestigationStatus.OPEN, InvestigationStatus.UNDER_INVESTIGATION];

dashboardRouter.get('/', async (_req, res) => {
  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - 13);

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
    prisma.wantedPoster.count({ where: { status: { in: ACTIVE_POSTERS } } }),
    prisma.investigation.count({ where: { status: { in: ACTIVE_INVESTIGATIONS } } }),
    prisma.sighting.count(),
    prisma.sighting.count({ where: { status: 'PENDING' } }),
    prisma.bountyTransaction.aggregate({ _sum: { points: true } }),
    prisma.wantedPoster.groupBy({ by: ['status'], _count: { _all: true } }),
    prisma.wantedPoster.findMany({
      where: { status: { in: ACTIVE_POSTERS } },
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
  const trend: { date: string; reported: number; verified: number }[] = [];
  for (let i = 0; i < 14; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    trend.push({ date: d.toISOString().slice(0, 10), reported: 0, verified: 0 });
  }
  for (const r of trendRows) {
    const idx = Math.floor((r.createdAt.getTime() - since.getTime()) / 86_400_000);
    if (idx >= 0 && idx < 14) {
      trend[idx].reported++;
      if (r.status === 'VERIFIED') trend[idx].verified++;
    }
  }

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
    statusBreakdown: Object.values(PosterStatus).map((s) => ({
      status: s,
      count: statusGroups.find((g) => g.status === s)?._count._all ?? 0,
    })),
    sightingsTrend: trend,
    recentActivity,
  });
});
