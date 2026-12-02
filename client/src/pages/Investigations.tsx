import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { Investigation, InvestigationStatus, Paged, PublicUser } from '../api/types';
import { InvestigationForm } from '../components/InvestigationForm';
import { Avatar, ErrorState, Loading, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { INVESTIGATION, timeAgo } from '../lib/format';
import { PAGE_SIZE, POINTS } from '../lib/constants';
import { useApi, useDebounced } from '../lib/useApi';

const COLUMNS: InvestigationStatus[] = ['OPEN', 'UNDER_INVESTIGATION', 'SOLVED', 'CLOSED'];

export function InvestigationsPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [investigatorId, setInvestigatorId] = useState('');
  const [creating, setCreating] = useState(false);
  const q = useDebounced(search);

  const people = useApi(() => api.get<{ users: PublicUser[] }>('/users/directory'), []);
  const { data, error, loading, reload } = useApi(
    () => api.get<Paged<Investigation>>('/investigations', { pageSize: PAGE_SIZE.INVESTIGATIONS, search: q, investigatorId }),
    [q, investigatorId],
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Investigation Board"
        subtitle={`Case files, red string and strong coffee. Solving a case pays ${POINTS.INVESTIGATION_SOLVED} points.`}
        actions={
          <button className="btn-primary" onClick={() => setCreating(true)}>
            🗂️ Open investigation
          </button>
        }
      />

      <div className="card-dark mb-6 flex flex-col gap-3 p-4 sm:flex-row">
        <input className="input-dark flex-1" placeholder="Search cases…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search investigations" />
        <select className="input-dark sm:w-60" value={investigatorId} onChange={(e) => setInvestigatorId(e.target.value)} aria-label="Filter by investigator">
          <option value="">All investigators</option>
          {user && <option value={user.id}>Assigned to me</option>}
          {people.data?.users
            .filter((u) => u.id !== user?.id)
            .map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName}
              </option>
            ))}
        </select>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className={`grid gap-5 md:grid-cols-2 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`}>
          {COLUMNS.map((col) => {
            const items = data?.items.filter((i) => i.status === col) ?? [];
            return (
              <section key={col} className="card-dark flex flex-col p-3" aria-label={INVESTIGATION[col].label}>
                <header className="mb-3 flex items-center justify-between px-1">
                  <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-parchment-200">
                    <span className={`h-2.5 w-2.5 rounded-full ${INVESTIGATION[col].dot}`} aria-hidden />
                    {INVESTIGATION[col].label}
                  </h2>
                  <span className="rounded-full bg-saddle-700 px-2 text-xs font-semibold text-parchment-200">{items.length}</span>
                </header>
                <div className="flex flex-1 flex-col gap-3">
                  {items.length === 0 && <p className="rounded-lg border border-dashed border-saddle-600 p-4 text-center text-xs text-parchment-300/70">No cases</p>}
                  {items.map((inv, i) => (
                    <Link
                      key={inv.id}
                      to={`/investigations/${inv.id}`}
                      className={`paper group relative block animate-fade-in rounded-md border border-parchment-400 p-4 shadow-md transition hover:-translate-y-0.5 hover:shadow-xl ${i % 2 ? 'rotate-[0.4deg]' : '-rotate-[0.4deg]'}`}
                    >
                      <span className="absolute -top-2 right-4 h-5 w-3 rounded-sm bg-rust-500/80 shadow" aria-hidden />
                      <div className="font-type text-[10px] uppercase tracking-widest text-ink-soft">Case #{String(inv.id).padStart(3, '0')}</div>
                      <h3 className="mt-1 font-semibold leading-snug text-ink group-hover:text-rust-600">{inv.title}</h3>
                      <div className="mt-1 text-xs text-rust-600">Re: “{inv.poster?.alias}”</div>
                      <p className="mt-2 line-clamp-2 text-xs text-ink-soft">{inv.description}</p>
                      <div className="mt-3 flex items-center justify-between text-xs text-ink-soft">
                        <span className="flex items-center gap-1.5">
                          <Avatar user={inv.investigator} size={20} ring={false} />
                          {inv.investigator?.displayName.split(' ')[0] ?? 'Unassigned'}
                        </span>
                        <span>
                          📝 {inv._count?.notes ?? 0} · {timeAgo(inv.updatedAt)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <InvestigationForm open={creating} onClose={() => setCreating(false)} onSaved={(inv) => navigate(`/investigations/${inv.id}`)} />
    </div>
  );
}
