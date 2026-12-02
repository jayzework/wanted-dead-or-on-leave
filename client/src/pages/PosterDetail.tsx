import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api, toFormData } from '../api/client';
import type { PosterDetail, PosterStatus } from '../api/types';
import { Avatar, ErrorState, InvestigationBadge, Loading, PosterStatusBadge, SuspectSketch, ThreatMeter, VerificationBadge } from '../components/ui';
import { SightingForm } from '../components/SightingForm';
import { InvestigationForm } from '../components/InvestigationForm';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { POSTER_STATUS, fmtDateTime, fmtNumber, timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function PosterDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { toast, confirm } = useUi();
  const [reporting, setReporting] = useState(false);
  const [opening, setOpening] = useState(false);
  const [busy, setBusy] = useState(false);
  const { data, error, loading, reload } = useApi(() => api.get<{ poster: PosterDetail }>(`/posters/${id}`), [id]);
  useDocumentTitle(data ? `“${data.poster.alias}”` : 'Wanted Poster');

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const p = data.poster;
  const canEdit = isAdmin || p.createdById === user?.id;

  const changeStatus = async (status: PosterStatus) => {
    if (status === p.status) return;
    if (
      status === 'CAPTURED' &&
      !(await confirm({
        title: 'Mark as captured?',
        message: `Everyone with a verified sighting of “${p.alias}” will receive 50 bounty points.`,
        confirmLabel: '🚨 Captured!',
      }))
    )
      return;
    setBusy(true);
    try {
      await api.patch(`/posters/${p.id}`, toFormData({ status }));
      toast(`“${p.alias}” is now ${POSTER_STATUS[status].label}`);
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Update failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirm({
      title: 'Tear down this poster?',
      message: (
        <>
          This permanently deletes the poster for <b>“{p.alias}”</b> along with its {p._count.sightings} sightings and {p._count.investigations}{' '}
          investigations. The creator’s 10 poster points will be revoked.
        </>
      ),
      confirmLabel: 'Tear it down',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/posters/${p.id}`);
      toast('Poster torn down');
      navigate('/posters');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="animate-fade-in">
      <Link to="/posters" className="mb-4 inline-flex items-center gap-1 text-sm text-parchment-300 hover:text-gold-300">
        ← Back to the board
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,380px)_1fr]">
        {/* The poster */}
        <div className="lg:sticky lg:top-8 lg:self-start">
          <article className="paper relative -rotate-1 rounded-sm border-4 border-double border-saddle-600/70 p-6 text-center shadow-[0_25px_50px_-15px_rgb(0_0_0/0.8)]">
            <div className="heading-western text-6xl leading-none tracking-[0.1em] text-saddle-800">{p.status === 'MISSING' ? 'MISSING' : 'WANTED'}</div>
            <div className="mt-1 font-type text-xs uppercase tracking-[0.4em] text-ink-soft">Dead or On Leave</div>
            <div className="mx-auto mt-4 aspect-[4/4.2] w-full overflow-hidden border-[3px] border-saddle-700/70">
              {p.photoUrl ? (
                <img src={p.photoUrl} alt={p.targetName} className="h-full w-full object-cover sepia-[.45] contrast-110" />
              ) : (
                <SuspectSketch name={p.targetName} className="h-full w-full" />
              )}
            </div>
            <h1 className="heading-western mt-4 text-3xl leading-tight">“{p.alias}”</h1>
            <p className="font-type text-sm uppercase tracking-widest text-ink-soft">{p.targetName}</p>
            <div className="my-4 border-y-2 border-saddle-700/40 py-3">
              <div className="text-xs font-bold uppercase tracking-[0.35em] text-ink-soft">Reward</div>
              <div className="heading-western text-4xl text-rust-600">{fmtNumber(p.bounty)} pts</div>
            </div>
            <p className="font-type text-sm leading-relaxed text-ink">{p.reason}</p>
          </article>
        </div>

        {/* Details */}
        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <PosterStatusBadge status={p.status} />
                <ThreatMeter level={p.threatLevel} />
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary btn-sm" onClick={() => setReporting(true)} disabled={p.status === 'CASE_CLOSED'}>
                  👀 Report sighting
                </button>
                <button className="btn-secondary btn-sm" onClick={() => setOpening(true)}>
                  🗂️ Open investigation
                </button>
                {canEdit && (
                  <>
                    <Link to={`/posters/${p.id}/edit`} className="btn-secondary btn-sm">
                      ✏️ Edit
                    </Link>
                    <button className="btn-danger btn-sm" onClick={remove}>
                      🗑️ Delete
                    </button>
                  </>
                )}
              </div>
            </div>

            <dl className="mt-6 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="label">Last seen location</dt>
                <dd className="text-sm">📍 {p.lastSeenLocation}</dd>
              </div>
              <div>
                <dt className="label">Last seen</dt>
                <dd className="text-sm">🕰️ {fmtDateTime(p.lastSeenAt)}</dd>
              </div>
              <div>
                <dt className="label">Poster filed by</dt>
                <dd className="flex items-center gap-2 text-sm">
                  <Avatar user={p.createdBy} size={24} ring={false} /> {p.createdBy.displayName} · {timeAgo(p.createdAt)}
                </dd>
              </div>
              {p.capturedAt && (
                <div>
                  <dt className="label">Captured</dt>
                  <dd className="text-sm">🚨 {fmtDateTime(p.capturedAt)}</dd>
                </div>
              )}
            </dl>

            <div className="mt-6">
              <h2 className="label">Description</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed">{p.description}</p>
            </div>

            {canEdit && (
              <div className="mt-6 border-t border-dashed border-parchment-400 pt-4">
                <span className="label">Quick status update</span>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(POSTER_STATUS) as PosterStatus[]).map((s) => (
                    <button
                      key={s}
                      disabled={busy}
                      onClick={() => changeStatus(s)}
                      aria-pressed={s === p.status}
                      className={`btn btn-sm border ${s === p.status ? 'border-saddle-800 bg-saddle-800 text-parchment-50' : 'border-parchment-400 text-ink-soft hover:bg-parchment-200'}`}
                    >
                      {POSTER_STATUS[s].label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="card p-6">
            <div className="flex items-center justify-between">
              <h2 className="heading-western text-lg">Sightings ({p._count.sightings})</h2>
              <Link to={`/sightings?posterId=${p.id}`} className="text-xs font-semibold text-gold-600 hover:underline">
                Manage →
              </Link>
            </div>
            {p.sightings.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">No sightings yet. Keep your eyes peeled, deputy.</p>
            ) : (
              <ul className="mt-3 divide-y divide-dashed divide-parchment-400">
                {p.sightings.map((s) => (
                  <li key={s.id} className="flex gap-3 py-3">
                    <Avatar user={s.reporter} size={32} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-semibold">{s.reporter.displayName}</span>
                        <VerificationBadge status={s.status} />
                        <span className="text-xs text-ink-soft">{fmtDateTime(s.seenAt)}</span>
                      </div>
                      <p className="text-sm text-ink-soft">📍 {s.location}</p>
                      <p className="mt-1 text-sm">{s.description}</p>
                      {s.photoUrl && <img src={s.photoUrl} alt="Sighting evidence" className="mt-2 h-28 rounded border border-parchment-400 object-cover" />}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card p-6">
            <h2 className="heading-western text-lg">Investigations ({p.investigations.length})</h2>
            {p.investigations.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">No case files open on this individual.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {p.investigations.map((inv) => (
                  <li key={inv.id}>
                    <Link to={`/investigations/${inv.id}`} className="flex items-center justify-between gap-3 rounded-lg border border-parchment-400 p-3 transition hover:bg-parchment-200/60">
                      <div className="min-w-0">
                        <div className="truncate font-semibold">🗂️ {inv.title}</div>
                        <div className="text-xs text-ink-soft">
                          {inv.investigator ? `Investigator: ${inv.investigator.displayName}` : 'Unassigned'} · updated {timeAgo(inv.updatedAt)}
                        </div>
                      </div>
                      <InvestigationBadge status={inv.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <SightingForm
        open={reporting}
        onClose={() => setReporting(false)}
        presetPosterId={p.id}
        onSaved={() => {
          setReporting(false);
          reload();
        }}
      />
      <InvestigationForm
        open={opening}
        onClose={() => setOpening(false)}
        presetPosterId={p.id}
        onSaved={(inv) => navigate(`/investigations/${inv.id}`)}
      />
    </div>
  );
}
