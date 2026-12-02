import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { Paged, Poster } from '../api/types';
import { PosterCard } from '../components/PosterCard';
import { EmptyState, ErrorState, Loading, PageHeader, Pagination } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { POSTER_STATUS, THREAT } from '../lib/format';
import { PAGE_SIZE, POINTS } from '../lib/constants';
import { useApi, useDebounced } from '../lib/useApi';

export function PostersPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Number(params.get('page') ?? 1);
  const status = params.get('status') ?? '';
  const threatLevel = params.get('threat') ?? '';
  const sort = params.get('sort') ?? 'newest';
  const mine = params.get('mine') === '1';
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounced(search);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if ((params.get('q') ?? '') !== q) update({ q });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const { data, error, loading, reload } = useApi(
    () =>
      api.get<Paged<Poster>>('/posters', {
        page,
        pageSize: PAGE_SIZE.POSTERS,
        status,
        threatLevel,
        sort,
        search: params.get('q') ?? '',
        createdBy: mine ? user?.id : undefined,
      }),
    [params.toString()],
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Wanted Posters"
        subtitle={`The town notice board. Nail one up, earn ${POINTS.POSTER_CREATED} points.`}
        actions={
          <Link to="/posters/new" className="btn-primary">
            📜 New wanted poster
          </Link>
        }
      />

      <div className="card-dark mb-8 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto_auto_auto]">
        <input
          className="input-dark"
          placeholder="Search by name, alias, crime or location…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search posters"
        />
        <select className="input-dark" value={status} onChange={(e) => update({ status: e.target.value })} aria-label="Filter by status">
          <option value="">All statuses</option>
          {Object.entries(POSTER_STATUS).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select className="input-dark" value={threatLevel} onChange={(e) => update({ threat: e.target.value })} aria-label="Filter by threat level">
          <option value="">Any threat level</option>
          {Object.entries(THREAT).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
        <select className="input-dark" value={sort} onChange={(e) => update({ sort: e.target.value === 'newest' ? '' : e.target.value })} aria-label="Sort">
          <option value="newest">Newest first</option>
          <option value="bounty">Highest bounty</option>
          <option value="lastSeen">Recently seen</option>
          <option value="oldest">Oldest first</option>
        </select>
        <label className="flex items-center gap-2 rounded-lg border border-saddle-600 bg-saddle-800 px-3 py-2 text-sm text-parchment-200">
          <input type="checkbox" className="accent-gold-500" checked={mine} onChange={(e) => update({ mine: e.target.checked ? '1' : '' })} />
          My posters
        </label>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState title="No outlaws match that description">
            Try loosening your filters, or{' '}
            <Link className="font-semibold text-rust-600 underline" to="/posters/new">
              file a new poster
            </Link>
            .
          </EmptyState>
        </div>
      ) : (
        <>
          <div className={`grid grid-cols-1 gap-x-8 gap-y-10 pt-2 transition-opacity sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
            {data.items.map((p, i) => (
              <PosterCard key={p.id} poster={p} index={i} />
            ))}
          </div>
          <p className="mt-6 text-center font-type text-xs text-parchment-300">
            Showing {data.items.length} of {data.total} posters
          </p>
          <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => update({ page: String(p) })} />
        </>
      )}
    </div>
  );
}
