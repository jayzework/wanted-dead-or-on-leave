import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { ActivityLog, Paged, PublicUser } from '../api/types';
import { ActivityFeed } from '../components/ActivityFeed';
import { EmptyState, ErrorState, Loading, PageHeader, Pagination } from '../components/ui';
import { useApi } from '../lib/useApi';
import { PAGE_SIZE } from '../lib/constants';

const TYPES = [
  ['', 'All activity'],
  ['POSTER', '📜 Posters'],
  ['SIGHTING', '👀 Sightings'],
  ['INVESTIGATION', '🔎 Investigations'],
  ['BOUNTY', '💰 Bounty'],
  ['ACHIEVEMENT', '🏅 Achievements'],
  ['USER', '🤠 Users'],
] as const;

/** Group entries under day headings ("Today", "Yesterday", date). */
function groupByDay(items: ActivityLog[]) {
  const groups: { label: string; items: ActivityLog[] }[] = [];
  const today = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86_400_000).toDateString();
  for (const a of items) {
    const d = new Date(a.createdAt);
    const key = d.toDateString();
    const label = key === today ? 'Today' : key === yesterday ? 'Yesterday' : d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(a);
    else groups.push({ label, items: [a] });
  }
  return groups;
}

export function ActivityPage() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');
  const [actorId, setActorId] = useState('');
  const [showLogins, setShowLogins] = useState(false);

  useEffect(() => setPage(1), [entityType, actorId, showLogins]);

  const people = useApi(() => api.get<{ users: PublicUser[] }>('/users/directory'), []);
  const { data, error, loading, reload } = useApi(
    () => api.get<Paged<ActivityLog>>('/activity', { page, pageSize: PAGE_SIZE.ACTIVITY, entityType, actorId, hideLogins: !showLogins }),
    [page, entityType, actorId, showLogins],
  );

  return (
    <div className="animate-fade-in">
      <PageHeader title="Activity Log" subtitle="Every deed, recorded in the town ledger." />

      <div className="card-dark mb-6 flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
        <div className="flex flex-wrap gap-1.5">
          {TYPES.map(([k, label]) => (
            <button
              key={k || 'all'}
              onClick={() => setEntityType(k)}
              aria-pressed={entityType === k}
              className={`btn btn-sm rounded-full ${entityType === k ? 'bg-gold-500 text-saddle-950' : 'bg-saddle-800 text-parchment-200 hover:bg-saddle-700'}`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex gap-2 lg:ml-auto">
          <select className="input-dark w-auto" value={actorId} onChange={(e) => setActorId(e.target.value)} aria-label="Filter by user">
            <option value="">Everyone</option>
            {people.data?.users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
          </select>
          <label className="flex shrink-0 items-center gap-2 rounded-lg border border-saddle-600 bg-saddle-800 px-3 py-2 text-sm text-parchment-200">
            <input type="checkbox" className="accent-gold-500" checked={showLogins} onChange={(e) => setShowLogins(e.target.checked)} />
            Logins
          </label>
        </div>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon="📒" title="The ledger is empty">
            No activity matches these filters.
          </EmptyState>
        </div>
      ) : (
        <>
          <div className={`card p-6 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {groupByDay(data.items).map((g) => (
              <section key={g.label} className="mb-6 last:mb-0">
                <h2 className="mb-3 border-b border-dashed border-parchment-400 pb-1 font-type text-xs uppercase tracking-[0.25em] text-ink-soft">{g.label}</h2>
                <ActivityFeed items={g.items} />
              </section>
            ))}
          </div>
          <Pagination page={data.page} totalPages={data.totalPages} onChange={setPage} />
        </>
      )}
    </div>
  );
}
