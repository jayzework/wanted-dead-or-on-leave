import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api/client';
import type { Achievement, BountyReason, LeaderboardRow } from '../api/types';
import { Avatar, ErrorState, Loading, PageHeader } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { BOUNTY_REASON, fmtNumber } from '../lib/format';
import { useApi } from '../lib/useApi';

type LB = { period: 'all' | 'month'; month: string | null; rows: LeaderboardRow[]; rules: Record<BountyReason, number> };

function monthOptions() {
  const out: { value: string; label: string }[] = [];
  const d = new Date();
  d.setDate(1);
  for (let i = 0; i < 6; i++) {
    out.push({
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
      label: d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
    });
    d.setMonth(d.getMonth() - 1);
  }
  return out;
}

const PODIUM = [
  { place: 2, height: 'h-24', medal: '🥈', ring: 'ring-parchment-300' },
  { place: 1, height: 'h-32', medal: '🥇', ring: 'ring-gold-400' },
  { place: 3, height: 'h-16', medal: '🥉', ring: 'ring-saddle-500' },
];

export function LeaderboardPage() {
  const { user, isAdmin } = useAuth();
  const [period, setPeriod] = useState<'all' | 'month'>('all');
  const months = monthOptions();
  const [month, setMonth] = useState(months[0].value);
  const { data, error, loading, reload } = useApi(
    () => api.get<LB>('/leaderboard', { period, month: period === 'month' ? month : undefined }),
    [period, month],
  );
  const catalog = useApi(() => api.get<{ items: (Achievement & { _count: { users: number } })[] }>('/achievements'), []);

  const rows = data?.rows ?? [];
  const top3 = rows.slice(0, 3);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Leaderboard"
        subtitle="Who’s the fastest gun in the office?"
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="flex rounded-lg border border-saddle-600 bg-saddle-800 p-1" role="tablist">
              {(['all', 'month'] as const).map((p) => (
                <button
                  key={p}
                  role="tab"
                  aria-selected={period === p}
                  onClick={() => setPeriod(p)}
                  className={`rounded-md px-3 py-1.5 text-sm font-semibold transition ${period === p ? 'bg-gold-500 text-saddle-950' : 'text-parchment-200 hover:text-parchment-50'}`}
                >
                  {p === 'all' ? 'All time' : 'Monthly'}
                </button>
              ))}
            </div>
            {period === 'month' && (
              <select className="input-dark w-auto" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month">
                {months.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        }
      />

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <div className={`space-y-8 transition-opacity ${loading ? 'opacity-60' : ''}`}>
          {/* Podium */}
          {top3.length >= 3 && top3[0].points > 0 && (
            <div className="mx-auto grid max-w-2xl grid-cols-3 items-end gap-3 sm:gap-6">
              {PODIUM.map(({ place, height, medal, ring }) => {
                const r = top3[place - 1];
                return (
                  <div key={place} className="flex animate-fade-in flex-col items-center text-center" style={{ animationDelay: `${place * 120}ms` }}>
                    <div className="text-3xl" role="img" aria-label={`Place ${place}`}>
                      {medal}
                    </div>
                    <div className={`mt-1 rounded-full ring-4 ${ring}`}>
                      <Avatar user={r.user} size={place === 1 ? 76 : 60} ring={false} />
                    </div>
                    <div className="mt-2 line-clamp-1 text-sm font-semibold text-parchment-50">{r.user.displayName}</div>
                    <div className="font-type text-[11px] uppercase tracking-wider text-gold-300">{r.title}</div>
                    <div className={`mt-2 flex w-full items-start justify-center rounded-t-lg border-x border-t border-gold-600/50 bg-gradient-to-b from-saddle-700 to-saddle-850 pt-2 ${height}`}>
                      <span className="heading-western text-xl text-gold-300">{fmtNumber(r.points)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <caption className="sr-only">Leaderboard rankings</caption>
                <thead className="border-b-2 border-saddle-700/30 bg-parchment-200/60">
                  <tr>
                    <th className="table-head w-16">Rank</th>
                    <th className="table-head">Deputy</th>
                    <th className="table-head text-right">Points</th>
                    <th className="table-head text-right">
                      <span aria-hidden>👀</span> <span className="sr-only">Verified </span>Sightings
                    </th>
                    <th className="table-head text-right">
                      <span aria-hidden>🔎</span> Solved<span className="sr-only"> investigations</span>
                    </th>
                    <th className="table-head text-right">
                      <span aria-hidden>🎯</span> Captures<span className="sr-only"> contributed to</span>
                    </th>
                    <th className="table-head">Badges</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed divide-parchment-400">
                  {rows.map((r) => {
                    const me = r.user.id === user?.id;
                    return (
                      <tr key={r.user.id} className={`transition hover:bg-parchment-200/50 ${me ? 'bg-gold-300/25' : ''}`}>
                        <td className="table-cell">
                          <span className={`heading-western text-lg ${r.rank <= 3 ? 'text-gold-600' : 'text-ink-soft'}`}>#{r.rank}</span>
                        </td>
                        <td className="table-cell">
                          <div className="flex items-center gap-3">
                            <Avatar user={r.user} size={38} />
                            <div>
                              <div className="font-semibold">
                                {isAdmin || me ? (
                                  <Link to={me ? '/me' : `/users/${r.user.id}`} className="hover:text-rust-600 hover:underline">
                                    {r.user.displayName}
                                  </Link>
                                ) : (
                                  r.user.displayName
                                )}
                                {me && <span className="ml-2 text-xs font-normal text-ink-soft">(you)</span>}
                              </div>
                              <div className="text-xs text-ink-soft">
                                @{r.user.username} · <span className="font-type text-rust-600">{r.title}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="table-cell text-right">
                          <span className="heading-western text-lg text-ink">{fmtNumber(r.points)}</span>
                        </td>
                        <td className="table-cell text-right tabular-nums">{r.verifiedSightings}</td>
                        <td className="table-cell text-right tabular-nums">{r.solvedInvestigations}</td>
                        <td className="table-cell text-right tabular-nums">{r.captures}</td>
                        <td className="table-cell">
                          <ul className="flex gap-1" aria-label={`Badges earned by ${r.user.displayName}`}>
                            {r.achievements.map((a) => (
                              <li key={a.code} className="group/badge relative">
                                {/* Focusable so the name is revealed on keyboard focus / touch, not just mouse hover. */}
                                <span
                                  role="img"
                                  aria-label={a.name}
                                  tabIndex={0}
                                  className="flex h-7 w-7 items-center justify-center rounded-full border border-parchment-400 bg-parchment-50 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-gold-500"
                                >
                                  {a.icon}
                                </span>
                                <span
                                  aria-hidden
                                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 -translate-x-1/2 whitespace-nowrap rounded bg-saddle-900 px-2 py-0.5 text-[11px] font-semibold text-parchment-50 opacity-0 shadow transition-opacity group-hover/badge:opacity-100 group-focus-within/badge:opacity-100"
                                >
                                  {a.name}
                                </span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-6">
              <h2 className="heading-western text-lg">How bounty points work</h2>
              <ul className="mt-4 space-y-3">
                {data &&
                  (Object.keys(data.rules) as BountyReason[]).map((k) => (
                    <li key={k} className="flex items-center justify-between gap-3 rounded-lg border border-parchment-400 bg-parchment-50/60 px-4 py-2.5">
                      <span className="flex items-center gap-3">
                        <span className="text-xl" aria-hidden>
                          {BOUNTY_REASON[k].icon}
                        </span>
                        <span className="text-sm">{BOUNTY_REASON[k].label}</span>
                      </span>
                      <span className="heading-western text-lg text-rust-600">+{data.rules[k]}</span>
                    </li>
                  ))}
              </ul>
              <p className="mt-3 text-xs text-ink-soft">Each achievement pays out once. Points are revoked if the underlying record is un-verified or torn down.</p>
            </div>
            <div className="card p-6">
              <h2 className="heading-western text-lg">Achievements</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {catalog.data?.items.map((a) => (
                  <li key={a.id} className="flex items-start gap-3 rounded-lg border border-parchment-400 bg-parchment-50/60 p-3">
                    <span className="text-2xl" aria-hidden>
                      {a.icon}
                    </span>
                    <div>
                      <div className="text-sm font-semibold">{a.name}</div>
                      <div className="text-xs text-ink-soft">{a.description}</div>
                      <div className="mt-1 text-[11px] font-semibold text-gold-600">
                        {a._count.users} {a._count.users === 1 ? 'deputy' : 'deputies'} unlocked
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
