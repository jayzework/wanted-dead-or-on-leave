import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError, api, toFormData } from '../api/client';
import type { PosterDetail, PosterStatus, PublicUser, ThreatLevel } from '../api/types';
import { ImagePicker } from '../components/ImagePicker';
import { ErrorState, Field, Loading, PageHeader, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { focusFirstInvalid } from '../lib/focusFirstInvalid';
import { POSTER_STATUS, THREAT, fromLocalInput, toLocalInput } from '../lib/format';

interface FormState {
  targetName: string;
  alias: string;
  description: string;
  lastSeenLocation: string;
  lastSeenAt: string;
  reason: string;
  bounty: string;
  threatLevel: ThreatLevel;
  status: PosterStatus;
  targetUserId: string;
}

const EMPTY: FormState = {
  targetName: '',
  alias: '',
  description: '',
  lastSeenLocation: '',
  lastSeenAt: toLocalInput(),
  reason: '',
  bounty: '100',
  threatLevel: 'SUSPICIOUS',
  status: 'WANTED',
  targetUserId: '',
};

type Errors = Partial<Record<keyof FormState, string>>;

function validate(f: FormState): Errors {
  const e: Errors = {};
  if (!f.targetName.trim()) e.targetName = 'Who are we looking for?';
  if (!f.alias.trim()) e.alias = 'Every outlaw needs an alias';
  if (!f.description.trim()) e.description = 'Describe the suspect';
  if (!f.reason.trim()) e.reason = 'What did they do?';
  if (!f.lastSeenLocation.trim()) e.lastSeenLocation = 'Where were they last seen?';
  if (!f.lastSeenAt || Number.isNaN(new Date(f.lastSeenAt).getTime())) e.lastSeenAt = 'Pick a valid date and time';
  const b = Number(f.bounty);
  if (!Number.isInteger(b) || b < 1 || b > 1_000_000) e.bounty = 'Bounty must be a whole number from 1 to 1,000,000';
  return e;
}

export function PosterFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { toast } = useUi();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [photo, setPhoto] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [currentPhoto, setCurrentPhoto] = useState<string | null>(null);
  const [loading, setLoading] = useState(editing);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [people, setPeople] = useState<PublicUser[]>([]);

  useEffect(() => {
    api.get<{ users: PublicUser[] }>('/users/directory').then((r) => setPeople(r.users)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!editing) return;
    api
      .get<{ poster: PosterDetail }>(`/posters/${id}`)
      .then(({ poster: p }) => {
        if (!isAdmin && p.createdById !== user?.id) {
          setLoadError('Only the poster’s creator or an administrator can edit it.');
          return;
        }
        setForm({
          targetName: p.targetName,
          alias: p.alias,
          description: p.description,
          lastSeenLocation: p.lastSeenLocation,
          lastSeenAt: toLocalInput(p.lastSeenAt),
          reason: p.reason,
          bounty: String(p.bounty),
          threatLevel: p.threatLevel,
          status: p.status,
          targetUserId: p.targetUserId ? String(p.targetUserId) : '',
        });
        setCurrentPhoto(p.photoUrl);
      })
      .catch((e) => setLoadError(e instanceof ApiError ? e.message : 'Could not load poster'))
      .finally(() => setLoading(false));
  }, [editing, id, isAdmin, user?.id]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  const pickPerson = (uid: string) => {
    const person = people.find((p) => String(p.id) === uid);
    setForm((f) => ({ ...f, targetUserId: uid, targetName: person && !f.targetName ? person.displayName.replace(/\s*“.*?”\s*/, ' ').trim() : f.targetName }));
  };

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) {
      focusFirstInvalid(formEl);
      return toast('Please fix the highlighted fields', 'error');
    }

    setSaving(true);
    try {
      const fd = toFormData({
        ...form,
        lastSeenAt: fromLocalInput(form.lastSeenAt),
        targetUserId: form.targetUserId || null,
        ...(editing && removePhoto && !photo ? { removePhoto: 'true' } : {}),
        ...(photo ? { photo } : {}),
      });
      const { poster } = editing
        ? await api.patch<{ poster: { id: number } }>(`/posters/${id}`, fd)
        : await api.post<{ poster: { id: number } }>('/posters', fd);
      toast(editing ? 'Poster updated' : 'Poster nailed to the board! +10 bounty points 💰');
      navigate(`/posters/${poster.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldErrors) {
          setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v?.[0]])) as Errors);
          focusFirstInvalid(formEl);
        }
        toast(err.message, 'error');
      } else toast('Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <Loading />;
  if (loadError) return <ErrorState message={loadError} />;

  return (
    <div className="animate-fade-in">
      <PageHeader
        title={editing ? 'Edit Wanted Poster' : 'New Wanted Poster'}
        subtitle={editing ? 'Update the details on file.' : 'Fill in the details. Be accurate. Be dramatic.'}
      />
      <form onSubmit={submit} className="card space-y-6 p-6 sm:p-8" noValidate>
        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Target name" required error={errors.targetName}>
            <input className="input" value={form.targetName} onChange={(e) => set('targetName', e.target.value)} maxLength={80} />
          </Field>
          <Field label="Nickname / alias" required error={errors.alias} hint="e.g. The Meeting Escaper">
            <input className="input" value={form.alias} onChange={(e) => set('alias', e.target.value)} maxLength={80} />
          </Field>
          <Field label="Link to a deputy (optional)" hint="If the target is one of the app’s users">
            <select className="input" value={form.targetUserId} onChange={(e) => pickPerson(e.target.value)}>
              <option value="">— Not a user —</option>
              {people.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Bounty (points)" required error={errors.bounty}>
            <input className="input" type="number" min={1} max={1000000} step={1} value={form.bounty} onChange={(e) => set('bounty', e.target.value)} />
          </Field>
        </div>

        <Field label="Reason for being wanted" required error={errors.reason}>
          <textarea className="input min-h-20" value={form.reason} onChange={(e) => set('reason', e.target.value)} maxLength={500} />
        </Field>
        <Field label="Description" required error={errors.description} hint="Distinguishing features, known habits, preferred snacks…">
          <textarea className="input min-h-28" value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={4000} />
        </Field>

        <div className="grid gap-5 md:grid-cols-2">
          <Field label="Last seen location" required error={errors.lastSeenLocation}>
            <input className="input" value={form.lastSeenLocation} onChange={(e) => set('lastSeenLocation', e.target.value)} maxLength={160} />
          </Field>
          <Field label="Last seen date & time" required error={errors.lastSeenAt}>
            <input className="input" type="datetime-local" value={form.lastSeenAt} onChange={(e) => set('lastSeenAt', e.target.value)} />
          </Field>
          <Field label="Threat level (entirely fictional)">
            <select className="input" value={form.threatLevel} onChange={(e) => set('threatLevel', e.target.value as ThreatLevel)}>
              {Object.entries(THREAT).map(([k, v]) => (
                <option key={k} value={k}>
                  {'💀'.repeat(v.skulls)} {v.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Poster status">
            <select className="input" value={form.status} onChange={(e) => set('status', e.target.value as PosterStatus)}>
              {Object.entries(POSTER_STATUS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <ImagePicker
          label="Profile photograph"
          currentUrl={currentPhoto}
          onChange={(file, removed) => {
            setPhoto(file);
            setRemovePhoto(removed);
          }}
        />

        <div className="flex flex-col-reverse gap-2 border-t border-dashed border-parchment-400 pt-5 sm:flex-row sm:justify-end">
          <Link to={editing ? `/posters/${id}` : '/posters'} className="btn-ghost">
            Cancel
          </Link>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} {editing ? 'Save changes' : '📜 Nail it to the board'}
          </button>
        </div>
      </form>
    </div>
  );
}
