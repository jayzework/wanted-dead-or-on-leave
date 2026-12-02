import { Link } from 'react-router-dom';
import type { Poster, PublicUser, Sighting } from '../../api/types';
import { fmtNumber, timeAgo } from '../../lib/format';
import { Avatar, PosterStatusBadge, SuspectSketch, ThreatMeter, VerificationBadge } from '../ui';

/** Dark spotlight card for the single highest-bounty active poster. */
export function MostWantedSpotlight({ poster }: { poster: (Poster & { createdBy: PublicUser }) | null }) {
  return (
    <div className="card-dark relative min-w-0 overflow-hidden p-5 sm:p-6 lg:col-span-2">
      <div className="absolute -right-10 -top-10 h-40 w-40 rounded-full bg-rust-500/20 blur-2xl" aria-hidden />
      <div className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold-400">★ Most Wanted ★</div>
      {poster ? (
        <Link to={`/posters/${poster.id}`} className="group mt-4 flex gap-4 sm:gap-5">
          <div className="h-28 w-20 shrink-0 overflow-hidden rounded border-2 border-gold-500/60 shadow-lg sm:h-36 sm:w-28">
            {poster.photoUrl ? (
              <img src={poster.photoUrl} alt="" className="h-full w-full object-cover sepia-[.4]" />
            ) : (
              <SuspectSketch name={poster.targetName} className="h-full w-full" caption={false} />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="heading-western text-xl leading-tight break-words text-parchment-50 group-hover:text-gold-300 sm:text-2xl">“{poster.alias}”</h2>
            <div className="font-type text-xs uppercase tracking-widest text-parchment-300">{poster.targetName}</div>
            <p className="mt-2 line-clamp-3 text-sm text-parchment-200/90">{poster.reason}</p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="heading-western text-2xl text-gold-400">{fmtNumber(poster.bounty)} pts</span>
              <PosterStatusBadge status={poster.status} />
            </div>
            <div className="mt-2">
              <ThreatMeter level={poster.threatLevel} dark />
            </div>
          </div>
        </Link>
      ) : (
        <p className="mt-4 text-sm text-parchment-300">The town is peaceful. Suspiciously peaceful.</p>
      )}
    </div>
  );
}

/** Ranked list of the top active posters by bounty, with relative bounty bars. */
export function TopWantedList({ posters }: { posters: Poster[] }) {
  return (
    <div className="card min-w-0 p-6 lg:col-span-3">
      <div className="flex items-center justify-between">
        <h2 className="heading-western text-lg">Top 5 Most Wanted</h2>
        <Link to="/posters?sort=bounty" className="text-xs font-semibold text-gold-600 hover:underline">
          All posters →
        </Link>
      </div>
      <ol className="mt-4 space-y-2">
        {posters.map((p, i) => {
          const max = posters[0]?.bounty || 1;
          return (
            <li key={p.id}>
              <Link to={`/posters/${p.id}`} className="group flex items-center gap-3 rounded-lg p-2 transition hover:bg-parchment-200/70">
                <span className="heading-western w-6 text-center text-lg text-gold-600">{i + 1}</span>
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
  );
}

/** The most recent sighting reports. */
export function LatestSightingsList({ sightings }: { sightings: Sighting[] }) {
  return (
    <div className="card min-w-0 p-6 lg:col-span-3">
      <div className="flex items-center justify-between">
        <h2 className="heading-western text-lg">Latest sightings</h2>
        <Link to="/sightings" className="text-xs font-semibold text-gold-600 hover:underline">
          View all →
        </Link>
      </div>
      <ul className="mt-4 divide-y divide-dashed divide-parchment-400">
        {sightings.map((s) => (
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
  );
}
