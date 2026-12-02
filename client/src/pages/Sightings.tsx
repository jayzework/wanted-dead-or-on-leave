import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { Paged, Sighting, VerificationStatus } from '../api/types';
import { Modal } from '../components/Modal';
import { SightingForm } from '../components/SightingForm';
import { Avatar, EmptyState, ErrorState, Field, Loading, PageHeader, Pagination, Spinner, VerificationBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { fmtDateTime, timeAgo } from '../lib/format';
import { PAGE_SIZE, POINTS } from '../lib/constants';
import { useApi, useDebounced } from '../lib/useApi';

type SightingsResponse = Paged<Sighting> & { statusCounts: Partial<Record<VerificationStatus, number>> };

const TABS: { key: '' | VerificationStatus; label: string }[] = [
  { key: '', label: 'All' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
];

export function SightingsPage() {
  const { user, isAdmin } = useAuth();
  const { toast, confirm } = useUi();
  const [params, setParams] = useSearchParams();
  const status = (params.get('status') ?? '') as '' | VerificationStatus;
  const page = Number(params.get('page') ?? 1);
  const posterId = params.get('posterId') ?? '';
  const mine = params.get('mine') === '1';
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [formOpen, setFormOpen] = useState(params.get('report') === '1');
  const [editing, setEditing] = useState<Sighting | null>(null);
  const [rejecting, setRejecting] = useState<Sighting | null>(null);
  const [rejectNote, setRejectNote] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);

  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (params.get('report') === '1') update({ report: '' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data, error, loading, reload } = useApi(
    () =>
      api.get<SightingsResponse>('/sightings', {
        page,
        pageSize: PAGE_SIZE.SIGHTINGS,
        status,
        posterId,
        search: q,
        reporterId: mine ? user?.id : undefined,
      }),
    [page, status, posterId, q, mine],
  );

  const review = async (s: Sighting, next: VerificationStatus, note?: string) => {
    setBusyId(s.id);
    try {
      await api.post(`/sightings/${s.id}/review`, { status: next, note });
      toast(next === 'VERIFIED' ? `Verified! ${s.reporter?.displayName} earns ${POINTS.SIGHTING_VERIFIED} points 💰` : next === 'REJECTED' ? 'Sighting rejected' : 'Sighting reset to pending');
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Review failed', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (s: Sighting) => {
    const ok = await confirm({
      title: 'Delete this sighting?',
      message: s.status === 'VERIFIED' ? `This sighting was verified — the reporter will lose the ${POINTS.SIGHTING_VERIFIED} points it earned.` : 'This cannot be undone.',
      confirmLabel: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del(`/sightings/${s.id}`);
      toast('Sighting deleted');
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Delete failed', 'error');
    }
  };

  const counts = data?.statusCounts ?? {};
  const totalAll = (counts.PENDING ?? 0) + (counts.VERIFIED ?? 0) + (counts.REJECTED ?? 0);

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Sightings & Reports"
        subtitle={isAdmin ? `Review incoming intel. Verified sightings pay ${POINTS.SIGHTING_VERIFIED} points.` : `Seen something suspicious? Report it. Verified sightings pay ${POINTS.SIGHTING_VERIFIED} points.`}
        actions={
          <button className="btn-primary" onClick={() => setFormOpen(true)}>
            👀 Report sighting
          </button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist">
        {TABS.map((t) => {
          const n = t.key ? counts[t.key] ?? 0 : totalAll;
          const active = status === t.key;
          return (
            <button
              key={t.key || 'all'}
              role="tab"
              aria-selected={active}
              onClick={() => update({ status: t.key })}
              className={`btn btn-sm rounded-full ${active ? 'bg-gold-500 text-saddle-950' : 'bg-saddle-800 text-parchment-200 hover:bg-saddle-700'}`}
            >
              {t.label}
              <span className={`rounded-full px-1.5 text-[10px] ${active ? 'bg-saddle-950/15' : 'bg-saddle-950/40'}`}>{n}</span>
            </button>
          );
        })}
        <div className="ml-auto flex w-full flex-wrap gap-2 sm:w-auto">
          <input className="input-dark sm:w-64" placeholder="Search location, alias, details…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search sightings" />
          <label className="flex items-center gap-2 rounded-lg border border-saddle-600 bg-saddle-800 px-3 py-2 text-sm text-parchment-200">
            <input type="checkbox" className="accent-gold-500" checked={mine} onChange={(e) => update({ mine: e.target.checked ? '1' : '' })} />
            Mine
          </label>
        </div>
      </div>
      {posterId && (
        <div className="mb-4 flex items-center gap-2 text-sm text-parchment-200">
          Filtered to one wanted individual.
          <button className="text-gold-400 underline" onClick={() => update({ posterId: '' })}>
            Clear filter
          </button>
        </div>
      )}

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon="🔭" title="No sightings here">
            Nothing matching these filters. The outlaws are lying low.
          </EmptyState>
        </div>
      ) : (
        <>
          <ul className={`space-y-3 transition-opacity ${loading ? 'opacity-60' : ''}`}>
            {data.items.map((s) => {
              const own = s.reporterId === user?.id;
              const canEdit = isAdmin || (own && s.status === 'PENDING');
              return (
                <li key={s.id} className="card flex flex-col gap-4 p-4 sm:flex-row sm:p-5">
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
                      <button className="btn btn-sm bg-sage-600 text-parchment-50 hover:brightness-110" disabled={busyId === s.id} onClick={() => review(s, 'VERIFIED')}>
                        {busyId === s.id ? <Spinner className="h-4 w-4" /> : '✔'} Verify
                      </button>
                    )}
                    {isAdmin && s.status !== 'REJECTED' && (
                      <button
                        className="btn-secondary btn-sm"
                        disabled={busyId === s.id}
                        onClick={() => {
                          setRejectNote('');
                          setRejecting(s);
                        }}
                      >
                        ✖ Reject
                      </button>
                    )}
                    {isAdmin && s.status !== 'PENDING' && (
                      <button className="btn-ghost btn-sm" disabled={busyId === s.id} onClick={() => review(s, 'PENDING')}>
                        ↺ Reset
                      </button>
                    )}
                    {canEdit && (
                      <button
                        className="btn-ghost btn-sm"
                        onClick={() => {
                          setEditing(s);
                          setFormOpen(true);
                        }}
                      >
                        ✏️ Edit
                      </button>
                    )}
                    {canEdit && (
                      <button className="btn-ghost btn-sm text-rust-600" onClick={() => remove(s)}>
                        🗑️ Delete
                      </button>
                    )}
                    {isAdmin && own && s.status === 'PENDING' && <span className="text-[11px] italic text-ink-soft">Another sheriff must verify your own report</span>}
                  </div>
                </li>
              );
            })}
          </ul>
          <Pagination page={data.page} totalPages={data.totalPages} onChange={(p) => update({ page: String(p) })} />
        </>
      )}

      <SightingForm
        open={formOpen}
        editing={editing}
        presetPosterId={posterId ? Number(posterId) : undefined}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          setFormOpen(false);
          setEditing(null);
          reload();
        }}
      />

      <Modal open={!!rejecting} onClose={() => setRejecting(null)} title="Reject sighting" size="sm">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (rejecting) void review(rejecting, 'REJECTED', rejectNote || undefined);
            setRejecting(null);
          }}
          className="space-y-4"
        >
          <p className="text-sm text-ink-soft">
            Rejecting <b>{rejecting?.reporter?.displayName}</b>’s sighting of “{rejecting?.poster?.alias}”.
            {rejecting?.status === 'VERIFIED' && ` Their ${POINTS.SIGHTING_VERIFIED} points will be revoked.`}
          </p>
          <Field label="Reason (optional, shown to the reporter)">
            <textarea className="input min-h-20" value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} maxLength={280} placeholder="e.g. Hearsay. Need photographic evidence." />
          </Field>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setRejecting(null)}>
              Cancel
            </button>
            <button className="btn-danger">Reject sighting</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
