import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { Investigation, InvestigationNote, InvestigationStatus } from '../api/types';
import { InvestigationForm } from '../components/InvestigationForm';
import { Avatar, ErrorState, InvestigationBadge, Loading, PosterStatusBadge, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { INVESTIGATION, fmtDate, fmtDateTime, timeAgo } from '../lib/format';
import { useApi } from '../lib/useApi';
import { useDocumentTitle } from '../lib/useDocumentTitle';

type Detail = { investigation: Investigation & { notes: InvestigationNote[] }; canManage: boolean };

const FLOW: InvestigationStatus[] = ['OPEN', 'UNDER_INVESTIGATION', 'SOLVED', 'CLOSED'];

export function InvestigationDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { toast, confirm } = useUi();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState('');
  const [isEvidence, setIsEvidence] = useState(false);
  const [posting, setPosting] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const { data, error, loading, reload } = useApi(() => api.get<Detail>(`/investigations/${id}`), [id]);
  useDocumentTitle(data?.investigation.title ?? 'Investigation');

  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />;
  const inv = data.investigation;
  const canDelete = isAdmin || inv.createdById === user?.id;
  const canReassign = isAdmin || inv.createdById === user?.id;

  const setStatus = async (status: InvestigationStatus) => {
    if (status === inv.status) return;
    if (status === 'SOLVED') {
      const who = inv.investigator?.displayName ?? 'you';
      const ok = await confirm({ title: 'Case solved?', message: `Marking this case solved awards 100 bounty points to ${who}.`, confirmLabel: '🔎 Case solved!' });
      if (!ok) return;
    }
    setStatusBusy(true);
    try {
      await api.patch(`/investigations/${inv.id}`, { status });
      toast(status === 'SOLVED' ? 'Case cracked! 100 points awarded 💰' : `Status changed to ${INVESTIGATION[status].label}`);
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Update failed', 'error');
    } finally {
      setStatusBusy(false);
    }
  };

  const addNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setPosting(true);
    try {
      await api.post(`/investigations/${inv.id}/notes`, { content: note, isEvidence });
      setNote('');
      setIsEvidence(false);
      toast(isEvidence ? 'Evidence logged' : 'Note added');
      reload();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Could not add note', 'error');
    } finally {
      setPosting(false);
    }
  };

  const deleteNote = async (n: InvestigationNote) => {
    if (!(await confirm({ title: 'Delete note?', message: 'This note will be removed from the case file.', confirmLabel: 'Delete', danger: true }))) return;
    try {
      await api.del(`/investigations/${inv.id}/notes/${n.id}`);
      toast('Note deleted');
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Delete failed', 'error');
    }
  };

  const remove = async () => {
    if (!(await confirm({ title: 'Shred this case file?', message: `“${inv.title}” and all ${inv.notes.length} notes will be permanently deleted.`, confirmLabel: 'Shred it', danger: true })))
      return;
    try {
      await api.del(`/investigations/${inv.id}`);
      toast('Case file shredded');
      navigate('/investigations');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Delete failed', 'error');
    }
  };

  return (
    <div className="animate-fade-in">
      <Link to="/investigations" className="mb-4 inline-flex items-center gap-1 text-sm text-parchment-300 hover:text-gold-300">
        ← Back to the board
      </Link>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card relative overflow-hidden p-6 sm:p-8">
            <div className="absolute right-0 top-0 h-full w-2 bg-gradient-to-b from-rust-500/70 to-transparent" aria-hidden />
            <div className="font-type text-xs uppercase tracking-[0.3em] text-ink-soft">Case file #{String(inv.id).padStart(3, '0')}</div>
            <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
              <h1 className="heading-western text-3xl leading-tight">{inv.title}</h1>
              <InvestigationBadge status={inv.status} />
            </div>
            <p className="mt-4 whitespace-pre-line leading-relaxed">{inv.description}</p>
            {inv.evidence && (
              <div className="mt-5 rounded-lg border border-dashed border-saddle-500/50 bg-parchment-50/70 p-4">
                <div className="label">Evidence summary</div>
                <p className="whitespace-pre-line font-type text-sm">{inv.evidence}</p>
              </div>
            )}
            {(data.canManage || canDelete) && (
              <div className="mt-6 flex flex-wrap gap-2 border-t border-dashed border-parchment-400 pt-4">
                {data.canManage && (
                  <button className="btn-secondary btn-sm" onClick={() => setEditing(true)}>
                    ✏️ Edit case
                  </button>
                )}
                {canDelete && (
                  <button className="btn-danger btn-sm" onClick={remove}>
                    🗑️ Delete case
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="card p-6">
            <h2 className="heading-western text-lg">Case notes & evidence ({inv.notes.length})</h2>
            {inv.notes.length === 0 ? (
              <p className="mt-3 text-sm text-ink-soft">No notes yet. Every great case starts with a hunch.</p>
            ) : (
              <ol className="mt-4 space-y-4">
                {inv.notes.map((n) => (
                  <li key={n.id} className="flex gap-3">
                    <Avatar user={n.author} size={34} />
                    <div className={`min-w-0 flex-1 rounded-lg border p-3 ${n.isEvidence ? 'border-rust-500/40 bg-rust-500/5' : 'border-parchment-400 bg-parchment-50/70'}`}>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-semibold text-ink">{n.author.displayName}</span>
                        {n.isEvidence && <span className="rounded bg-rust-600 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-parchment-50">Evidence</span>}
                        <time className="text-ink-soft" title={fmtDateTime(n.createdAt)}>
                          {timeAgo(n.createdAt)}
                        </time>
                        {(n.author.id === user?.id || isAdmin) && (
                          <button onClick={() => deleteNote(n)} className="ml-auto text-ink-soft hover:text-rust-600" aria-label="Delete note">
                            ✕
                          </button>
                        )}
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm">{n.content}</p>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {inv.status !== 'CLOSED' ? (
              <form onSubmit={addNote} className="mt-6 border-t border-dashed border-parchment-400 pt-4">
                <label className="label" htmlFor="note">
                  Add to the case file
                </label>
                <textarea id="note" className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} maxLength={4000} placeholder="What have you found, detective?" />
                <div className="mt-2 flex items-center justify-between gap-3">
                  <label className="flex items-center gap-2 text-sm text-ink-soft">
                    <input type="checkbox" className="accent-rust-600" checked={isEvidence} onChange={(e) => setIsEvidence(e.target.checked)} />
                    Mark as evidence
                  </label>
                  <button className="btn-primary btn-sm" disabled={posting || !note.trim()}>
                    {posting && <Spinner className="h-4 w-4" />} 📝 Add note
                  </button>
                </div>
              </form>
            ) : (
              <p className="mt-6 text-sm italic text-ink-soft">This case is closed. No further notes can be added.</p>
            )}
          </div>
        </div>

        <aside className="space-y-6">
          <div className="card p-5">
            <div className="label">Progress</div>
            <ol className="mt-2 space-y-1">
              {FLOW.map((s, i) => {
                const reached = FLOW.indexOf(inv.status) >= i;
                return (
                  <li key={s}>
                    <button
                      disabled={!data.canManage || statusBusy}
                      onClick={() => setStatus(s)}
                      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition ${
                        s === inv.status ? 'bg-saddle-800 text-parchment-50' : data.canManage ? 'hover:bg-parchment-200' : ''
                      } disabled:cursor-default`}
                    >
                      <span className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${reached ? 'bg-gold-500 text-saddle-950' : 'bg-parchment-300 text-ink-soft'}`}>
                        {reached ? '✓' : i + 1}
                      </span>
                      {INVESTIGATION[s].label}
                    </button>
                  </li>
                );
              })}
            </ol>
            {!data.canManage && <p className="mt-2 text-xs text-ink-soft">Only the investigator, case creator or an admin can change status. Anyone can add notes.</p>}
          </div>

          <div className="card space-y-4 p-5 text-sm">
            <div>
              <div className="label">Wanted individual</div>
              <Link to={`/posters/${inv.poster?.id}`} className="flex items-center gap-3 rounded-lg p-1 hover:bg-parchment-200">
                <div className="h-12 w-12 overflow-hidden rounded border border-saddle-600/50">
                  {inv.poster?.photoUrl ? <img src={inv.poster.photoUrl} alt="" className="h-full w-full object-cover sepia-[.4]" /> : <div className="flex h-full items-center justify-center bg-parchment-200 text-xl">🤠</div>}
                </div>
                <div>
                  <div className="font-semibold text-rust-600">“{inv.poster?.alias}”</div>
                  {inv.poster && <PosterStatusBadge status={inv.poster.status} />}
                </div>
              </Link>
            </div>
            <div>
              <div className="label">Assigned investigator</div>
              <div className="flex items-center gap-2">
                <Avatar user={inv.investigator} size={28} />
                {inv.investigator?.displayName ?? <span className="italic text-ink-soft">Unassigned</span>}
              </div>
            </div>
            <div>
              <div className="label">Opened by</div>
              <div className="flex items-center gap-2">
                <Avatar user={inv.createdBy} size={28} /> {inv.createdBy?.displayName}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="label">Created</div>
                {fmtDate(inv.createdAt)}
              </div>
              <div>
                <div className="label">Last updated</div>
                {timeAgo(inv.updatedAt)}
              </div>
              {inv.solvedAt && (
                <div>
                  <div className="label">Solved</div>
                  {fmtDate(inv.solvedAt)}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

      <InvestigationForm
        open={editing}
        editing={inv}
        canReassign={canReassign}
        onClose={() => setEditing(false)}
        onSaved={() => {
          setEditing(false);
          reload();
        }}
      />
    </div>
  );
}
