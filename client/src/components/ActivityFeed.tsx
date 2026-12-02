import type { ActivityLog } from '../api/types';
import { fmtDateTime, timeAgo } from '../lib/format';
import { Avatar } from './ui';

const ICON: Record<string, string> = {
  POSTER_CREATED: '📜',
  POSTER_UPDATED: '✏️',
  POSTER_STATUS_CHANGED: '🔁',
  POSTER_CAPTURED: '🚨',
  POSTER_DELETED: '🗑️',
  SIGHTING_REPORTED: '👀',
  SIGHTING_UPDATED: '✏️',
  SIGHTING_VERIFIED: '✅',
  SIGHTING_REJECTED: '❌',
  SIGHTING_DELETED: '🗑️',
  INVESTIGATION_OPENED: '🗂️',
  INVESTIGATION_UPDATED: '✏️',
  INVESTIGATION_STATUS_CHANGED: '🔎',
  INVESTIGATION_DELETED: '🗑️',
  NOTE_ADDED: '📝',
  BOUNTY_AWARDED: '💰',
  BOUNTY_REVOKED: '💸',
  ACHIEVEMENT_UNLOCKED: '🏅',
  USER_CREATED: '🤠',
  USER_UPDATED: '🪪',
  USER_DEACTIVATED: '🚫',
  USER_REACTIVATED: '♻️',
  USER_LOGGED_IN: '🐎',
};

export function ActivityFeed({ items, compact = false }: { items: ActivityLog[]; compact?: boolean }) {
  return (
    <ol className="relative">
      {items.map((a, i) => (
        <li key={a.id} className="relative flex gap-3 pb-4 last:pb-0">
          {i < items.length - 1 && <span className="absolute left-[17px] top-9 bottom-0 w-px bg-parchment-400/70" aria-hidden />}
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-parchment-400 bg-parchment-50 text-base">
            {ICON[a.action] ?? '⭐'}
          </span>
          <div className="min-w-0 flex-1 pt-1">
            <p className={`text-ink ${compact ? 'text-[13px]' : 'text-sm'} leading-snug`}>{a.message}</p>
            <div className="mt-1 flex items-center gap-2 text-xs text-ink-soft">
              {!compact && a.actor && <Avatar user={a.actor} size={18} ring={false} />}
              <time dateTime={a.createdAt} title={fmtDateTime(a.createdAt)}>
                {timeAgo(a.createdAt)}
              </time>
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}
