import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import type { Investigation, InvestigationStatus, PosterRef, PublicUser } from '../api/types';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { focusFirstInvalid } from '../lib/focusFirstInvalid';
import { INVESTIGATION } from '../lib/format';
import { Modal } from './Modal';
import { Field, Spinner } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (inv: Investigation) => void;
  presetPosterId?: number;
  editing?: Investigation | null;
  /** Only the creator/admin may reassign; the investigator may edit everything else. */
  canReassign?: boolean;
}

export function InvestigationForm({ open, onClose, onSaved, presetPosterId, editing, canReassign = true }: Props) {
  const { user } = useAuth();
  const { toast } = useUi();
  const [posters, setPosters] = useState<PosterRef[]>([]);
  const [people, setPeople] = useState<PublicUser[]>([]);
  const [title, setTitle] = useState('');
  const [posterId, setPosterId] = useState('');
  const [investigatorId, setInvestigatorId] = useState('');
  const [description, setDescription] = useState('');
  const [evidence, setEvidence] = useState('');
  const [status, setStatus] = useState<InvestigationStatus>('OPEN');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api.get<{ items: PosterRef[] }>('/posters/options').then((r) => setPosters(r.items)).catch(() => {});
    api.get<{ users: PublicUser[] }>('/users/directory').then((r) => setPeople(r.users)).catch(() => {});
    setTitle(editing?.title ?? '');
    setPosterId(String(editing?.posterId ?? presetPosterId ?? ''));
    setInvestigatorId(editing ? String(editing.investigatorId ?? '') : String(user?.id ?? ''));
    setDescription(editing?.description ?? '');
    setEvidence(editing?.evidence ?? '');
    setStatus(editing?.status ?? 'OPEN');
    setErrors({});
  }, [open, editing, presetPosterId, user?.id]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = 'Give the case a name';
    if (!posterId) errs.posterId = 'Choose the wanted individual';
    if (!description.trim()) errs.description = 'Describe the case';
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(formEl);

    setSaving(true);
    try {
      const body: Record<string, unknown> = { title, posterId: Number(posterId), description, evidence, status };
      if (canReassign) body.investigatorId = investigatorId ? Number(investigatorId) : null;
      const { investigation } = editing
        ? await api.patch<{ investigation: Investigation }>(`/investigations/${editing.id}`, body)
        : await api.post<{ investigation: Investigation }>('/investigations', body);
      toast(editing ? 'Case file updated' : 'Case file opened 🗂️');
      onSaved(investigation);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v?.[0]])));
        focusFirstInvalid(formEl);
      }
      toast(err instanceof ApiError ? err.message : 'Could not save', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit case file' : 'Open an investigation'} size="lg">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Investigation title" required error={errors.title}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="e.g. Operation Pantry Stakeout" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Wanted individual" required error={errors.posterId}>
            <select className="input" value={posterId} onChange={(e) => setPosterId(e.target.value)} disabled={!!presetPosterId && !editing}>
              <option value="">— Choose —</option>
              {posters.map((p) => (
                <option key={p.id} value={p.id}>
                  “{p.alias}”
                </option>
              ))}
            </select>
          </Field>
          <Field label="Assigned investigator" hint={canReassign ? undefined : 'Only the case creator or an admin can reassign'}>
            <select className="input" value={investigatorId} onChange={(e) => setInvestigatorId(e.target.value)} disabled={!canReassign}>
              <option value="">— Unassigned —</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status" hint={status === 'SOLVED' ? 'Solving pays the investigator 100 pts' : undefined}>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value as InvestigationStatus)}>
              {(Object.keys(INVESTIGATION) as InvestigationStatus[])
                .filter((s) => editing || s !== 'SOLVED')
                .map((s) => (
                  <option key={s} value={s}>
                    {INVESTIGATION[s].label}
                  </option>
                ))}
            </select>
          </Field>
        </div>
        <Field label="Description" required error={errors.description}>
          <textarea className="input min-h-24" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={4000} />
        </Field>
        <Field label="Evidence summary" hint="Key evidence. Individual notes can be added on the case page.">
          <textarea className="input min-h-20 font-type" value={evidence} onChange={(e) => setEvidence(e.target.value)} maxLength={8000} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} {editing ? 'Save changes' : '🗂️ Open case'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
