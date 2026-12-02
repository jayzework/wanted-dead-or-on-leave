import { Link } from 'react-router-dom';
import type { Poster } from '../api/types';
import { POSTER_STATUS, THREAT, fmtNumber } from '../lib/format';
import { SuspectSketch } from './ui';

const STAMP: Partial<Record<Poster['status'], string>> = {
  CAPTURED: 'text-sage-600 border-sage-600',
  CASE_CLOSED: 'text-ink-soft border-ink-soft',
  LOCATED: 'text-gold-600 border-gold-600',
  MISSING: 'text-saddle-600 border-saddle-600',
};

/** A vintage wanted poster. Slight alternating tilt, straightens on hover. */
export function PosterCard({ poster, index = 0 }: { poster: Poster; index?: number }) {
  const tilt = ['-rotate-1', 'rotate-1', 'rotate-0', '-rotate-[0.5deg]', 'rotate-[0.6deg]'][index % 5];
  const header = poster.status === 'MISSING' ? 'MISSING' : 'WANTED';
  const threat = THREAT[poster.threatLevel];
  const { sightings, investigations } = poster._count;
  const countsLabel = `${sightings} ${sightings === 1 ? 'sighting' : 'sightings'}, ${investigations} ${investigations === 1 ? 'investigation' : 'investigations'}`;
  return (
    <Link
      to={`/posters/${poster.id}`}
      aria-label={`“${poster.alias}”, ${poster.targetName}, ${POSTER_STATUS[poster.status].label}`}
      className={`group relative block ${tilt} animate-fade-in transition duration-300 hover:z-10 hover:rotate-0 motion-safe:hover:scale-[1.03] motion-reduce:transition-none`}
      style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }}
    >
      {/* nail */}
      <span className="absolute -top-1.5 left-1/2 z-10 h-3.5 w-3.5 -translate-x-1/2 rounded-full bg-gradient-to-br from-parchment-300 to-saddle-700 shadow-md ring-1 ring-saddle-950/50" aria-hidden />
      <article className="paper relative overflow-hidden rounded-sm border-[3px] border-double border-saddle-600/60 p-4 pb-5 text-center shadow-[0_18px_30px_-12px_rgb(0_0_0/0.7)] group-hover:shadow-[0_24px_40px_-12px_rgb(0_0_0/0.85)]">
        <div className="heading-western text-4xl leading-none tracking-[0.12em] text-saddle-800">{header}</div>
        <div className="mt-1 font-type text-[10px] uppercase tracking-[0.35em] text-ink-soft">Dead or On Leave</div>

        <div className="relative mx-auto mt-3 aspect-[4/3.6] w-full overflow-hidden border-2 border-saddle-700/70">
          {poster.photoUrl ? (
            <img src={poster.photoUrl} alt={poster.targetName} className="h-full w-full object-cover sepia-[.45] contrast-110" loading="lazy" />
          ) : (
            <SuspectSketch name={poster.targetName} className="h-full w-full" />
          )}
          {STAMP[poster.status] && (
            <span
              className={`absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 animate-stamp whitespace-nowrap rounded border-4 bg-parchment-50/60 px-3 py-1 heading-western text-xl uppercase ${STAMP[poster.status]}`}
            >
              {POSTER_STATUS[poster.status].label}
            </span>
          )}
        </div>

        <h3 className="heading-western mt-3 line-clamp-2 text-lg leading-tight text-ink">“{poster.alias}”</h3>
        <p className="mt-0.5 font-type text-xs uppercase tracking-widest text-ink-soft">{poster.targetName}</p>
        <p className="mx-auto mt-2 line-clamp-2 max-w-[28ch] text-xs leading-snug text-ink-soft">{poster.reason}</p>

        <div className="my-3 border-t-2 border-b border-saddle-700/40 py-2">
          <div className="text-[10px] font-bold uppercase tracking-[0.3em] text-ink-soft">Reward</div>
          <div className="heading-western text-2xl text-rust-600">{fmtNumber(poster.bounty)} pts</div>
        </div>

        <div className="flex items-center justify-between text-[11px] text-ink-soft">
          <span>
            <span aria-hidden>{'💀'.repeat(threat.skulls)}</span>
            <span className="sr-only">
              Threat level: {threat.label} ({threat.skulls} of 5)
            </span>
          </span>
          <span>
            <span aria-hidden>
              👀 {sightings} · 🗂️ {investigations}
            </span>
            <span className="sr-only">{countsLabel}</span>
          </span>
        </div>
      </article>
    </Link>
  );
}
