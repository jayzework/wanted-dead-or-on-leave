import { fmtNumber } from '../../lib/format';
import { StatCard } from '../ui';

export interface DashboardStats {
  totalPosters: number;
  activeWanted: number;
  activeInvestigations: number;
  totalSightings: number;
  pendingSightings: number;
  totalBounty: number;
}

/** The four headline numbers at the top of the dashboard. */
export function DashboardStatCards({ stats }: { stats: DashboardStats }) {
  return (
    <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Key statistics">
      <StatCard label="Wanted individuals" value={fmtNumber(stats.activeWanted)} icon="📜" hint={`${stats.totalPosters} posters on file`} accent="rust" />
      <StatCard label="Active investigations" value={fmtNumber(stats.activeInvestigations)} icon="🔎" hint="Open or under investigation" accent="gold" />
      <StatCard label="Reported sightings" value={fmtNumber(stats.totalSightings)} icon="👀" hint={`${stats.pendingSightings} awaiting review`} accent="saddle" />
      <StatCard label="Bounty points awarded" value={fmtNumber(stats.totalBounty)} icon="💰" hint="All-time, all deputies" accent="sage" />
    </section>
  );
}
