import { Link } from 'react-router-dom';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from 'recharts';
import { api } from '../api/client';
import type { ActivityLog, Poster, PosterStatus, PublicUser, Sighting } from '../api/types';
import { ActivityFeed } from '../components/ActivityFeed';
import { PosterCard } from '../components/PosterCard';
import { Avatar, ErrorState, Loading, PageHeader, PosterStatusBadge, StatCard, SuspectSketch, ThreatMeter, VerificationBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { POSTER_STATUS, fmtNumber, timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';

interface DashboardData {
  stats: {
    totalPosters: number;
    activeWanted: number;
    activeInvestigations: number;
    totalSightings: number;
    pendingSightings: number;
    totalBounty: number;
  };
  mostWanted: (Poster & { createdBy: PublicUser }) | null;
  topWanted: Poster[];
  latestSightings: Sighting[];
  recentPosters: Poster[];
  statusBreakdown: { status: PosterStatus; count: number }[];
  sightingsTrend: { date: string; reported: number; verified: number }[];
  recentActivity: ActivityLog[];
}

// Validated palette (gold/blue pass lightness, chroma, CVD & contrast checks on parchment).
const C_REPORTED = '#b07a1f';
const C_VERIFIED = '#1a6fa3';
const INK = '#5c4630';
const INK_STRONG = '#2b1d10'; // --color-ink, for series labels
const GRID = 'rgb(92 70 48 / 0.15)';

function ChartTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-parchment-400 bg-parchment-50 px-3 py-2 text-xs text-ink shadow-lg">
      <div className="mb-1 font-semibold">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey as string} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span className="text-ink-soft">{p.name}</span>
          <span className="ml-auto font-semibold tabular-nums">{p.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Direct label at the last point of a series (identity never relies on color alone). */
const endLabel =
  (name: string, key: string, dy: number) =>
  (p: { index: number; cx: number; cy: number; points?: unknown[]; stroke?: string; payload?: unknown }) => {
    const last = (p.points?.length ?? 14) - 1;
    if (p.index !== last) return <g key={`${key}${p.index}`} />;
    return (
      <g key={key}>
        <circle cx={p.cx} cy={p.cy} r={4} fill={p.stroke} stroke="#fbf6ea" strokeWidth={2} />
        <text x={p.cx + 8} y={p.cy + dy + 4} fill={INK_STRONG} fontSize={12}>
          {name}
        </text>
      </g>
    );
  };

const shortDate = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

export function DashboardPage() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi(() => api.get<DashboardData>('/dashboard'), []);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />;

  const { stats, mostWanted } = data;
  const trend = data.sightingsTrend.map((t) => ({ ...t, label: shortDate(t.date) }));
  const last = trend[trend.length - 1];
  const breakdown = data.statusBreakdown.map((s) => ({ ...s, label: POSTER_STATUS[s.status].label }));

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

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Key statistics">
        <StatCard label="Wanted individuals" value={fmtNumber(stats.activeWanted)} icon="📜" hint={`${stats.totalPosters} posters on file`} accent="rust" />
        <StatCard label="Active investigations" value={fmtNumber(stats.activeInvestigations)} icon="🔎" hint="Open or under investigation" accent="gold" />
        <StatCard label="Reported sightings" value={fmtNumber(stats.totalSightings)} icon="👀" hint={`${stats.pendingSightings} awaiting review`} accent="saddle" />
        <StatCard label="Bounty points awarded" value={fmtNumber(stats.totalBounty)} icon="💰" hint="All-time, all deputies" accent="sage" />
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        {/* Most wanted spotlight */}
        <div className="card-dark relative min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-2">
          <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-rust-500/20 blur-2xl" aria-hidden />
          <div className="text-xs font-bold uppercase tracking-[0.3em] text-gold-400">★ Most Wanted ★</div>
          {mostWanted ? (
            <Link to={`/posters/${mostWanted.id}`} className="group mt-4 flex gap-4 sm:gap-5">
              <div className="h-28 w-20 shrink-0 overflow-hidden rounded border-2 border-gold-500/60 shadow-lg sm:h-36 sm:w-28">
                {mostWanted.photoUrl ? (
                  <img src={mostWanted.photoUrl} alt="" className="h-full w-full object-cover sepia-[.4]" />
                ) : (
                  <SuspectSketch name={mostWanted.targetName} className="h-full w-full" caption={false} />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="heading-western text-xl leading-tight break-words text-parchment-50 group-hover:text-gold-300 sm:text-2xl">“{mostWanted.alias}”</h2>
                <div className="font-type text-xs uppercase tracking-widest text-parchment-300">{mostWanted.targetName}</div>
                <p className="mt-2 line-clamp-3 text-sm text-parchment-200/90">{mostWanted.reason}</p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <span className="heading-western text-2xl text-gold-400">{fmtNumber(mostWanted.bounty)} pts</span>
                  <PosterStatusBadge status={mostWanted.status} />
                </div>
                <div className="mt-2">
                  <ThreatMeter level={mostWanted.threatLevel} dark />
                </div>
              </div>
            </Link>
          ) : (
            <p className="mt-4 text-sm text-parchment-300">The town is peaceful. Suspiciously peaceful.</p>
          )}
        </div>

        {/* Top 5 */}
        <div className="card min-w-0 p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="heading-western text-lg">Top 5 Most Wanted</h2>
            <Link to="/posters?sort=bounty" className="text-xs font-semibold text-gold-700 hover:underline">
              All posters →
            </Link>
          </div>
          <ol className="mt-4 space-y-2">
            {data.topWanted.map((p, i) => {
              const max = data.topWanted[0]?.bounty || 1;
              return (
                <li key={p.id}>
                  <Link to={`/posters/${p.id}`} className="group flex items-center gap-3 rounded-lg p-2 transition hover:bg-parchment-200/70">
                    <span className="heading-western w-6 text-center text-lg text-gold-700">{i + 1}</span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-semibold text-ink group-hover:text-rust-600">“{p.alias}”</span>
                        <span className="shrink-0 font-type text-sm text-rust-600">{fmtNumber(p.bounty)} pts</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-parchment-300/70">
                        <div className="h-full rounded-full bg-gradient-to-r from-gold-500 to-rust-500" style={{ width: `${(p.bounty / max) * 100}%` }} />
                      </div>
                      <div className="mt-1 text-xs text-ink-soft">
                        {p.targetName} · {p._count.sightings} sightings
                      </div>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        <figure className="card min-w-0 p-6 lg:col-span-3">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="heading-western text-lg">Sightings, last 14 days</h2>
            <div className="flex items-center gap-4 text-xs text-ink" aria-label="Legend">
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: C_REPORTED }} /> Reported
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: C_VERIFIED }} /> Verified
              </span>
            </div>
          </figcaption>
          <div className="mt-4 h-56" role="img" aria-label={`Sightings per day over the last 14 days. Today: ${last.reported} reported, ${last.verified} verified.`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 8, right: 64, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="gReported" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={C_REPORTED} stopOpacity={0.28} />
                    <stop offset="100%" stopColor={C_REPORTED} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="label" tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={18} />
                <YAxis allowDecimals={false} tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ stroke: INK, strokeDasharray: '3 3', strokeOpacity: 0.5 }} />
                <Area
                  type="monotone"
                  dataKey="reported"
                  name="Reported"
                  stroke={C_REPORTED}
                  strokeWidth={2}
                  fill="url(#gReported)"
                  dot={endLabel('Reported', 'lr', -6)}
                  activeDot={{ r: 5, stroke: '#fbf6ea', strokeWidth: 2 }}
                />
                <Area
                  type="monotone"
                  dataKey="verified"
                  name="Verified"
                  stroke={C_VERIFIED}
                  strokeWidth={2}
                  fill="none"
                  dot={endLabel('Verified', 'lv', +12)}
                  activeDot={{ r: 5, stroke: '#fbf6ea', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </figure>

        <figure className="card min-w-0 p-6 lg:col-span-2">
          <figcaption>
            <h2 className="heading-western text-lg">Posters by status</h2>
          </figcaption>
          <div className="mt-4 h-56" role="img" aria-label={breakdown.map((b) => `${b.label}: ${b.count}`).join(', ')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={breakdown} layout="vertical" margin={{ top: 0, right: 28, left: 8, bottom: 0 }} barCategoryGap={6}>
                <CartesianGrid stroke={GRID} horizontal={false} />
                <XAxis type="number" allowDecimals={false} tick={{ fill: INK, fontSize: 11 }} tickLine={false} axisLine={false} />
                <YAxis type="category" dataKey="label" width={84} tick={{ fill: INK, fontSize: 12 }} tickLine={false} axisLine={false} />
                <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgb(92 70 48 / 0.08)' }} />
                <Bar
                  dataKey="count"
                  name="Posters"
                  fill={C_REPORTED}
                  radius={[0, 4, 4, 0]}
                  label={{ position: 'right', fill: INK, fontSize: 11 }}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </figure>
      </section>

      <section className="grid gap-6 lg:grid-cols-5">
        <div className="card min-w-0 p-6 lg:col-span-3">
          <div className="flex items-center justify-between">
            <h2 className="heading-western text-lg">Latest sightings</h2>
            <Link to="/sightings" className="text-xs font-semibold text-gold-700 hover:underline">
              View all →
            </Link>
          </div>
          <ul className="mt-4 divide-y divide-dashed divide-parchment-400">
            {data.latestSightings.map((s) => (
              <li key={s.id} className="flex items-start gap-3 py-3">
                <Avatar user={s.reporter} size={34} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 text-sm">
                    <span className="font-semibold">{s.reporter?.displayName}</span>
                    <span className="text-ink-soft">spotted</span>
                    <Link to={`/posters/${s.poster?.id}`} className="font-semibold text-rust-600 hover:underline">
                      “{s.poster?.alias}”
                    </Link>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-sm text-ink-soft">
                    📍 {s.location} — {s.description}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-ink-soft">
                    <VerificationBadge status={s.status} /> {timeAgo(s.createdAt)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="card min-w-0 p-6 lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="heading-western text-lg">Activity feed</h2>
            <Link to="/activity" className="text-xs font-semibold text-gold-700 hover:underline">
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
