import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api, toFormData } from '../api/client';
import type { ActivityLog, Achievement, BountyTransaction, Paged, User, UserStats } from '../api/types';
import { ActivityFeed } from '../components/ActivityFeed';
import { ImagePicker } from '../components/ImagePicker';
import { Modal } from '../components/Modal';
import { Avatar, ErrorState, Field, Loading, Pagination, RoleBadge, Spinner, StatCard } from '../components/ui';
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
  const [deleteOpen, setDeleteOpen] = useState(false);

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
        <div className="card p-6">
          <h2 className="heading-western text-lg">Your data</h2>
          <p className="mt-1 text-sm text-ink-soft">
            Download everything the app stores about you, or delete your account. See the{' '}
            <Link to="/privacy" className="underline">
              privacy notice
            </Link>{' '}
            for details.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a href="/api/users/me/export" download className="btn-secondary btn-sm">
              📦 Download my data
            </a>
            <button className="btn-danger btn-sm" onClick={() => setDeleteOpen(true)}>
              🗑️ Delete my account
            </button>
          </div>
        </div>
      )}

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
          <DeleteAccountModal open={deleteOpen} onClose={() => setDeleteOpen(false)} />
        </>
      )}
    </div>
  );
}

function EditProfileModal({ open, user, onClose, onSaved }: { open: boolean; user: User; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);
  const [bio, setBio] = useState(user.bio ?? '');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return toast('Display name is required', 'error');
    setSaving(true);
    try {
      await api.patch('/users/me', toFormData({ displayName, email, bio, ...(avatar ? { avatar } : {}) }));
      onSaved();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit your profile">
      <form onSubmit={submit} className="space-y-4">
        <ImagePicker label="Profile photograph" currentUrl={user.avatarUrl} shape="circle" onChange={(f) => setAvatar(f)} />
        <Field label="Display name">
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Bio">
          <textarea className="input min-h-20" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { toast } = useUi();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (next !== confirmPw) return setError('New passwords do not match');
    if (next.length < 8 || !/[A-Za-z]/.test(next) || !/\d/.test(next)) return setError('At least 8 characters with a letter and a number');
    setSaving(true);
    try {
      await api.post('/users/me/password', { currentPassword: current, newPassword: next });
      toast('Password changed');
      setCurrent('');
      setNext('');
      setConfirmPw('');
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Change password" size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <div className="rounded border border-rust-600/40 bg-rust-600/10 px-3 py-2 text-sm text-rust-600">{error}</div>}
        <Field label="Current password">
          <input className="input" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
        </Field>
        <Field label="New password">
          <input className="input" type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Confirm new password">
          <input className="input" type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving || !current || !next}>
            {saving && <Spinner />} Change password
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteAccountModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { logout } = useAuth();
  const { toast } = useUi();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.del('/users/me', { password });
      await logout();
      toast('Your badge has been handed in. Your account was deleted.');
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete your account');
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Delete your account" size="sm">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-sm text-ink-soft">
          Your name, email, bio, photo and activity history will be removed and you will be logged out for good. Posters, sightings and notes you
          wrote stay, credited to “Former Deputy”, so delete any you want gone first. This cannot be undone.
        </p>
        {error && <div className="rounded border border-rust-600/40 bg-rust-600/10 px-3 py-2 text-sm text-rust-600">{error}</div>}
        <Field label="Confirm with your password">
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-danger" disabled={saving || !password}>
            {saving && <Spinner />} Delete my account
          </button>
        </div>
      </form>
    </Modal>
  );
}
