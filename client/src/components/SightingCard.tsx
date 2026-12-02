import { Link } from 'react-router-dom';
import type { Sighting } from '../api/types';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Avatar, Spinner, VerificationBadge } from './ui';

interface Props {
  sighting: Sighting;
  /** The sighting was reported by the signed-in user. */
  own: boolean;
  isAdmin: boolean;
  /** Edit/delete are allowed (admin, or own sighting still pending). */
  canEdit: boolean;
  /** A review request for this sighting is in flight. */
  busy: boolean;
  onVerify: () => void;
  onReject: () => void;
  onReset: () => void;
  onEdit: () => void;
  onDelete: () => void;
}

/** One sighting in the Sightings list, with its review / edit / delete actions. */
export function SightingCard({
  sighting: s,
  own,
  isAdmin,
  canEdit,
  busy,
  onVerify,
  onReject,
  onReset,
  onEdit,
  onDelete,
}: Props) {
  return (
    <li className="card flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
      <Link to={`/posters/${s.poster?.id}`} className="flex shrink-0 items-center gap-3 sm:w-52 sm:flex-col sm:items-start">
        <div className="h-14 w-14 overflow-hidden rounded border-2 border-saddle-600/60 sm:h-20 sm:w-20">
          {s.poster?.photoUrl ? (
            <img src={s.poster.photoUrl} alt="" className="h-full w-full object-cover sepia-[.4]" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-parchment-200 text-2xl">🤠</div>
          )}
        </div>
        <div>
          <div className="heading-western text-sm leading-tight text-rust-600 hover:underline">“{s.poster?.alias}”</div>
          <div className="text-xs text-ink-soft">{s.poster?.targetName}</div>
        </div>
      </Link>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <VerificationBadge status={s.status} />
          <span className="text-sm font-semibold">📍 {s.location}</span>
          <span className="text-xs text-ink-soft">· {fmtDateTime(s.seenAt)}</span>
        </div>
        <p className="mt-2 text-sm leading-relaxed">{s.description}</p>
        {s.photoUrl && (
          <a href={s.photoUrl} target="_blank" rel="noreferrer">
            <img src={s.photoUrl} alt="Sighting evidence" className="mt-3 h-32 rounded border border-parchment-400 object-cover transition hover:opacity-90" />
          </a>
        )}
        {s.reviewNote && (
          <p className="mt-2 rounded border-l-4 border-gold-500 bg-parchment-200/70 px-3 py-1.5 text-xs italic text-ink-soft">
            Sheriff’s note: {s.reviewNote}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-soft">
          <span className="flex items-center gap-1.5">
            <Avatar user={s.reporter} size={20} ring={false} /> Reported by {s.reporter?.displayName} {timeAgo(s.createdAt)}
          </span>
          {s.reviewedBy && s.reviewedAt && (
            <span>
              Reviewed by {s.reviewedBy.displayName} {timeAgo(s.reviewedAt)}
            </span>
          )}
        </div>
      </div>

      <div className="flex shrink-0 flex-row flex-wrap items-start gap-2 sm:w-36 sm:flex-col sm:items-stretch">
        {isAdmin && s.status !== 'VERIFIED' && !own && (
          <button className="btn btn-sm bg-sage-600 text-parchment-50 hover:brightness-110" disabled={busy} onClick={onVerify}>
            {busy ? <Spinner className="h-4 w-4" /> : '✔'} Verify
          </button>
        )}
        {isAdmin && s.status !== 'REJECTED' && (
          <button className="btn-secondary btn-sm" disabled={busy} onClick={onReject}>
            ✖ Reject
          </button>
        )}
        {isAdmin && s.status !== 'PENDING' && (
          <button className="btn-ghost btn-sm" disabled={busy} onClick={onReset}>
            ↺ Reset
          </button>
        )}
        {canEdit && (
          <button className="btn-ghost btn-sm" onClick={onEdit}>
            ✏️ Edit
          </button>
        )}
        {canEdit && (
          <button className="btn-ghost btn-sm text-rust-600" onClick={onDelete}>
            🗑️ Delete
          </button>
        )}
        {isAdmin && own && s.status === 'PENDING' && <span className="text-[11px] italic text-ink-soft">Another sheriff must verify your own report</span>}
      </div>
    </li>
  );
}
