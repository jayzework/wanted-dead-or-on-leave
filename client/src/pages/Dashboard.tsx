import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { ActivityLog, Poster, PosterStatus, PublicUser, Sighting } from '../api/types';
import { ActivityFeed } from '../components/ActivityFeed';
import { PosterCard } from '../components/PosterCard';
import { LatestSightingsList, MostWantedSpotlight, TopWantedList } from '../components/dashboard/lists';
import { DashboardStatCards, type DashboardStats } from '../components/dashboard/StatCards';
import { PosterStatusChart, SightingsTrendChart } from '../components/dashboard/charts';
import { ErrorState, Loading, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useApi } from '../lib/useApi';

interface DashboardData {
  stats: DashboardStats;
  mostWanted: (Poster & { createdBy: PublicUser }) | null;
  topWanted: Poster[];
  latestSightings: Sighting[];
  recentPosters: Poster[];
  statusBreakdown: { status: PosterStatus; count: number }[];
  sightingsTrend: { date: string; reported: number; verified: number }[];
  recentActivity: ActivityLog[];
}

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi(() => api.get<DashboardData>('/dashboard'), []);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;

  const { stats, mostWanted } = data;

  return (
    <div className="animate-fade-in space-y-8">
      <PageHeader
        title={`Howdy, ${user?.displayName.split(' ')[0].replace(/[“”]/g, '')}`}
        subtitle="Here’s what’s been happening around the office."
        actions={
          <>
            <Link to="/sightings?report=1" className="btn-secondary">
              👀 Report sighting
            </Link>
            <Link to="/posters/new" className="btn-primary">
              📜 New wanted poster
            </Link>
          </>
        }
      />

      <DashboardStatCards stats={stats} />

      <section className="grid gap-6 lg:grid-cols-5">
        <MostWantedSpotlight poster={mostWanted} />

        <TopWantedList posters={data.topWanted} />
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        <SightingsTrendChart data={data.sightingsTrend} />

        <PosterStatusChart data={data.statusBreakdown} />
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        <LatestSightingsList sightings={data.latestSightings} />
        <div className="card min-w-0 p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="heading-western text-lg">Activity feed</h2>
            <Link to="/activity" className="text-xs font-semibold text-gold-600 hover:underline">
              Full log →
            </Link>
          </div>
          <div className="mt-4">
            <ActivityFeed items={data.recentActivity} compact />
          </div>
        </div>
      </section>

      <section>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="heading-western text-2xl text-gold-300">Freshly nailed up</h2>
          <Link to="/posters" className="text-sm font-semibold text-gold-400 hover:underline">
            Browse the board →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-8 pt-2 sm:grid-cols-2 lg:grid-cols-4">
          {data.recentPosters.map((p, i) => (
            <PosterCard key={p.id} poster={p} index={i} />
          ))}
        </div>
      </section>
    </div>
  );
}
