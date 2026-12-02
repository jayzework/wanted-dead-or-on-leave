import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { Paged, Sighting, VerificationStatus } from '../api/types';
import { RejectSightingModal } from '../components/RejectSightingModal';
import { SightingCard } from '../components/SightingCard';
import { SightingForm } from '../components/SightingForm';
import { EmptyState, ErrorState, Loading, PageHeader, Pagination } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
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
        pageSize: 10,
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
      toast(next === 'VERIFIED' ? `Verified! ${s.reporter?.displayName} earns 20 points 💰` : next === 'REJECTED' ? 'Sighting rejected' : 'Sighting reset to pending');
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
      message: s.status === 'VERIFIED' ? 'This sighting was verified — the reporter will lose the 20 points it earned.' : 'This cannot be undone.',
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
        subtitle={isAdmin ? 'Review incoming intel. Verified sightings pay 20 points.' : 'Seen something suspicious? Report it. Verified sightings pay 20 points.'}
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
                <SightingCard
                  key={s.id}
                  sighting={s}
                  own={own}
                  isAdmin={isAdmin}
                  canEdit={canEdit}
                  busy={busyId === s.id}
                  onVerify={() => review(s, 'VERIFIED')}
                  onReject={() => setRejecting(s)}
                  onReset={() => review(s, 'PENDING')}
                  onEdit={() => {
                    setEditing(s);
                    setFormOpen(true);
                  }}
                  onDelete={() => remove(s)}
                />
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

      <RejectSightingModal
        sighting={rejecting}
        onClose={() => setRejecting(null)}
        onConfirm={(note) => {
          if (rejecting) void review(rejecting, 'REJECTED', note);
          setRejecting(null);
        }}
      />
    </div>
  );
}
