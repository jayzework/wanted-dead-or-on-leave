import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api, toFormData } from '../api/client';
import type { PosterRef, Sighting } from '../api/types';
import { useUi } from '../context/UiContext';
import { focusFirstInvalid } from '../lib/focusFirstInvalid';
import { fromLocalInput, toLocalInput } from '../lib/format';
import { ImagePicker } from './ImagePicker';
import { Modal } from './Modal';
import { Field, Spinner } from './ui';

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (s: Sighting) => void;
  presetPosterId?: number;
  editing?: Sighting | null;
}

export function SightingForm({ open, onClose, onSaved, presetPosterId, editing }: Props) {
  const { toast } = useUi();
  const [posters, setPosters] = useState<PosterRef[]>([]);
  const [posterId, setPosterId] = useState('');
  const [location, setLocation] = useState('');
  const [seenAt, setSeenAt] = useState(toLocalInput());
  const [description, setDescription] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    api.get<{ items: PosterRef[] }>('/posters/options').then((r) => setPosters(r.items)).catch(() => {});
    setPosterId(String(editing?.posterId ?? presetPosterId ?? ''));
    setLocation(editing?.location ?? '');
    setSeenAt(toLocalInput(editing?.seenAt));
    setDescription(editing?.description ?? '');
    setPhoto(null);
    setRemovePhoto(false);
    setErrors({});
  }, [open, editing, presetPosterId]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const errs: Record<string, string> = {};
    if (!posterId) errs.posterId = 'Who did you see?';
    if (!location.trim()) errs.location = 'Where were they?';
    if (!description.trim()) errs.description = 'Tell us what happened';
    if (!seenAt) errs.seenAt = 'When was this?';
    else if (new Date(seenAt).getTime() > Date.now() + 5 * 60_000) errs.seenAt = 'Sightings cannot be in the future';
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(formEl);

    setSaving(true);
    try {
      const fd = toFormData({
        ...(editing ? {} : { posterId }),
        location,
        description,
        seenAt: fromLocalInput(seenAt),
        ...(photo ? { photo } : {}),
        ...(editing && removePhoto && !photo ? { removePhoto: 'true' } : {}),
      });
      const { sighting } = editing
        ? await api.patch<{ sighting: Sighting }>(`/sightings/${editing.id}`, fd)
        : await api.post<{ sighting: Sighting }>('/sightings', fd);
      toast(editing ? 'Sighting updated' : 'Sighting reported! If verified you’ll earn 20 points 👀');
      onSaved(sighting);
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v?.[0]])));
        focusFirstInvalid(formEl);
      }
      toast(err instanceof ApiError ? err.message : 'Could not save sighting', 'error');
    } finally {
      setSaving(false);
    }
  };

  const selectable = posters.filter((p) => p.status !== 'CASE_CLOSED' || String(p.id) === posterId);

  return (
    <Modal open={open} onClose={onClose} title={editing ? 'Edit sighting' : 'Report a sighting'}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Person being reported" required error={errors.posterId}>
          <select className="input" value={posterId} onChange={(e) => setPosterId(e.target.value)} disabled={!!editing || !!presetPosterId}>
            <option value="">— Choose a wanted individual —</option>
            {selectable.map((p) => (
              <option key={p.id} value={p.id}>
                “{p.alias}” — {p.targetName}
              </option>
            ))}
          </select>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Location" required error={errors.location}>
            <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={160} placeholder="e.g. Behind the photocopier" />
          </Field>
          <Field label="Date & time" required error={errors.seenAt}>
            <input className="input" type="datetime-local" value={seenAt} max={toLocalInput()} onChange={(e) => setSeenAt(e.target.value)} />
          </Field>
        </div>
        <Field label="What did you see?" required error={errors.description}>
          <textarea className="input min-h-28" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={2000} />
        </Field>
        <ImagePicker
          label="Photograph (optional)"
          currentUrl={editing?.photoUrl}
          onChange={(f, removed) => {
            setPhoto(f);
            setRemovePhoto(removed);
          }}
        />
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} {editing ? 'Save changes' : '👀 Submit report'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
