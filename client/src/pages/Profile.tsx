import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../api/client';
import type { ActivityLog, Achievement, BountyTransaction, Paged, User, UserStats } from '../api/types';
import { ActivityFeed } from '../components/ActivityFeed';
import { EditProfileModal } from '../components/EditProfileModal';
import { PasswordModal } from '../components/PasswordModal';
import { Avatar, ErrorState, Loading, Pagination, RoleBadge, StatCard } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { BOUNTY_REASON, fmtDate, fmtNumber, timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';

interface ProfileData {
  user: User;
  stats: UserStats & { rank: number };
  achievements: { id: number; awardedAt: string; achievement: Achievement }[];
  transactions: BountyTransaction[];
}

export function ProfilePage() {
  const params = useParams();
  const { user: me, refresh } = useAuth();
  const { toast } = useUi();
  const userId = params.id ? Number(params.id) : me!.id;
  const isMe = userId === me?.id;
  const [tab, setTab] = useState<'history' | 'activity'>('history');
  const [actPage, setActPage] = useState(1);
  const [editOpen, setEditOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const { data, error, loading, reload } = useApi(() => api.get<ProfileData>(`/users/${userId}`), [userId]);
  const catalog = useApi(() => api.get<{ items: Achievement[] }>('/achievements'), []);
  const activity = useApi(() => api.get<Paged<ActivityLog>>(`/users/${userId}/activity`, { page: actPage, pageSize: 15 }), [userId, actPage]);

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const { user, stats } = data;
  const unlocked = new Set(data.achievements.map((a) => a.achievement.code));
  const allAchievements = catalog.data?.items ?? data.achievements.map((a) => a.achievement);

  return (
    <div className="animate-fade-in space-y-6">
      <div className="card-dark relative overflow-hidden p-6 sm:p-8">
        <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gold-500/10 blur-3xl" aria-hidden />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="rounded-full ring-4 ring-gold-500/60">
            <Avatar user={user} size={104} ring={false} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="heading-western text-3xl text-gold-300">{user.displayName}</h1>
              <RoleBadge role={user.role} />
              {!user.isActive && <span className="rounded bg-rust-600 px-2 py-0.5 text-xs font-bold uppercase text-parchment-50">Deactivated</span>}
            </div>
            <div className="mt-1 text-sm text-parchment-300">
              @{user.username} · {user.email} · joined {fmtDate(user.createdAt)}
            </div>
            {user.bio && <p className="mt-3 max-w-2xl font-type text-sm text-parchment-200">“{user.bio}”</p>}
          </div>
          {isMe && (
            <div className="flex gap-2 sm:flex-col">
              <button className="btn-primary btn-sm" onClick={() => setEditOpen(true)}>
                ✏️ Edit profile
              </button>
              <button className="btn-secondary btn-sm" onClick={() => setPwOpen(true)}>
                🔑 Change password
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard label="Bounty points" value={fmtNumber(stats.points)} icon="💰" hint={`Rank #${stats.rank} of all deputies`} accent="gold" />
        <StatCard label="Posters created" value={stats.postersCreated} icon="📜" accent="saddle" />
        <StatCard label="Verified sightings" value={stats.verifiedSightings} icon="👀" accent="sage" />
        <StatCard label="Cases solved" value={stats.solvedInvestigations} icon="🔎" accent="rust" />
        <StatCard label="Captures" value={stats.captures} icon="🎯" accent="gold" />
      </div>

      <div className="card p-6">
        <h2 className="heading-western text-lg">Achievements ({unlocked.size}/{allAchievements.length})</h2>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {allAchievements.map((a) => {
            const got = data.achievements.find((x) => x.achievement.code === a.code);
            return (
              <li
                key={a.code}
                className={`flex items-center gap-3 rounded-lg border p-3 transition ${got ? 'border-gold-500/60 bg-gold-300/20' : 'border-dashed border-parchment-400 opacity-55 grayscale'}`}
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-parchment-400 bg-parchment-50 text-xl">{a.icon}</span>
                <div>
                  <div className="text-sm font-semibold">{a.name}</div>
                  <div className="text-xs text-ink-soft">{a.description}</div>
                  {got && <div className="mt-0.5 text-[11px] font-semibold text-gold-600">Unlocked {timeAgo(got.awardedAt)}</div>}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="card p-6">
        <div className="mb-4 flex gap-1 border-b border-parchment-400" role="tablist">
          {(
            [
              ['history', '💰 Bounty history'],
              ['activity', '📒 Activity history'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`-mb-px border-b-2 px-4 py-2 text-sm font-semibold transition ${tab === k ? 'border-gold-500 text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'history' ? (
          data.transactions.length === 0 ? (
            <p className="py-6 text-center text-sm text-ink-soft">No bounty points yet. Go nail up a poster!</p>
          ) : (
            <ul className="divide-y divide-dashed divide-parchment-400">
              {data.transactions.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-3">
                  <span className="text-xl">{BOUNTY_REASON[t.reason].icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{BOUNTY_REASON[t.reason].label}</div>
                    <div className="truncate text-xs text-ink-soft">
                      {t.description} · {timeAgo(t.createdAt)}
                    </div>
                  </div>
                  <span className="heading-western text-lg text-sage-600">+{t.points}</span>
                </li>
              ))}
            </ul>
          )
        ) : activity.loading && !activity.data ? (
          <Loading />
        ) : activity.data?.items.length ? (
          <>
            <ActivityFeed items={activity.data.items} />
            <div className="[&_button]:!text-ink">
              <Pagination page={activity.data.page} totalPages={activity.data.totalPages} onChange={setActPage} />
            </div>
          </>
        ) : (
          <p className="py-6 text-center text-sm text-ink-soft">No activity recorded yet.</p>
        )}
      </div>

      {isMe && (
        <>
          <EditProfileModal
            open={editOpen}
            user={user}
            onClose={() => setEditOpen(false)}
            onSaved={() => {
              setEditOpen(false);
              reload();
              void refresh();
              toast('Profile updated');
            }}
          />
          <PasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
        </>
      )}
    </div>
  );
}
