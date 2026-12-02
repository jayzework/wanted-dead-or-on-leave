import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { Role, User } from '../api/types';
import { Field, PageHeader, Spinner } from '../components/ui';
import { useUi } from '../context/UiContext';

interface FormState {
  displayName: string;
  username: string;
  email: string;
  role: Role;
  password: string;
  confirmPassword: string;
  bio: string;
}

const EMPTY: FormState = { displayName: '', username: '', email: '', role: 'MEMBER', password: '', confirmPassword: '', bio: '' };

type Errors = Partial<Record<keyof FormState, string>>;

function validate(f: FormState): Errors {
  const e: Errors = {};
  if (!f.displayName.trim()) e.displayName = 'Display name is required';
  if (!/^[a-z0-9_.-]{3,32}$/i.test(f.username)) e.username = '3–32 letters, numbers, dot, dash or underscore';
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'Enter a valid email address';
  if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) e.password = 'At least 8 characters with a letter and a number';
  if (f.confirmPassword !== f.password) e.confirmPassword = 'Passwords do not match';
  return e;
}

/** Admin-only registration. There is deliberately no public sign-up: the sheriff issues badges. */
export function RegisterPage() {
  const navigate = useNavigate();
  const { toast } = useUi();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [another, setAnother] = useState(false);

  const set = (k: keyof FormState, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: undefined }));
  };

  /** Suggest a username from the display name if the admin hasn't typed one. */
  const suggestUsername = () => {
    if (form.username || !form.displayName) return;
    const slug = form.displayName
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[“”"].*?[“”"]/g, '')
      .trim()
      .split(/\s+/)[0]
      ?.toLowerCase()
      .replace(/[^a-z0-9_.-]/g, '');
    if (slug) setForm((f) => ({ ...f, username: slug }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validate(form);
    setErrors(errs);
    if (Object.keys(errs).length) return toast('Please fix the highlighted fields', 'error');

    setSaving(true);
    try {
      const { confirmPassword: _ignored, ...body } = form;
      const { user } = await api.post<{ user: User }>('/users', { ...body, bio: body.bio || undefined });
      toast(`${user.displayName} has been deputized 🤠 Share their username and password with them.`);
      if (another) {
        setForm(EMPTY);
        setErrors({});
      } else {
        navigate(`/users/${user.id}`);
      }
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v?.[0]])) as Errors);
      }
      toast(err instanceof ApiError ? err.message : 'Registration failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader title="Register a New Deputy" subtitle="Only sheriffs can issue badges. Fill in the recruit’s details below." />

      <form onSubmit={submit} className="card mx-auto max-w-3xl space-y-6 p-6 sm:p-8" noValidate>
        <section className="space-y-4">
          <h2 className="heading-western text-lg">Identity</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Display name *" error={errors.displayName} hint="How they appear across the app">
              <input className="input" value={form.displayName} onChange={(e) => set('displayName', e.target.value)} onBlur={suggestUsername} maxLength={80} autoFocus />
            </Field>
            <Field label="Username *" error={errors.username} hint="Used to sign in">
              <input className="input" value={form.username} onChange={(e) => set('username', e.target.value)} maxLength={32} autoComplete="off" />
            </Field>
            <Field label="Email *" error={errors.email} hint="Can also be used to sign in">
              <input className="input" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} maxLength={254} autoComplete="off" />
            </Field>
            <Field label="Role">
              <select className="input" value={form.role} onChange={(e) => set('role', e.target.value)}>
                <option value="MEMBER">Member (Deputy)</option>
                <option value="ADMIN">Admin (Sheriff) — full access</option>
              </select>
            </Field>
          </div>
        </section>

        <section className="space-y-4 border-t border-dashed border-parchment-400 pt-5">
          <h2 className="heading-western text-lg">Initial password</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Password *" error={errors.password} hint="At least 8 characters with a letter and a number">
              <input className="input" type="password" value={form.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
            </Field>
            <Field label="Confirm password *" error={errors.confirmPassword}>
              <input className="input" type="password" value={form.confirmPassword} onChange={(e) => set('confirmPassword', e.target.value)} autoComplete="new-password" />
            </Field>
          </div>
          <p className="text-xs text-ink-soft">The new user can change this from My Profile → Change password after signing in.</p>
          <p className="text-xs text-ink-soft">
            Registering someone stores their name, username and email. Point them to the{' '}
            <Link to="/privacy" className="underline">
              privacy notice
            </Link>
            , which explains what the app keeps and how they can export or delete it.
          </p>
        </section>

        <section className="border-t border-dashed border-parchment-400 pt-5">
          <Field label="Bio (optional)">
            <textarea className="input min-h-20" value={form.bio} onChange={(e) => set('bio', e.target.value)} maxLength={280} placeholder="Known for… suspected of…" />
          </Field>
        </section>

        <div className="flex flex-col-reverse gap-3 border-t border-dashed border-parchment-400 pt-5 sm:flex-row sm:items-center sm:justify-between">
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            <input type="checkbox" className="accent-gold-500" checked={another} onChange={(e) => setAnother(e.target.checked)} />
            Register another after this one
          </label>
          <div className="flex gap-2">
            <Link to="/users" className="btn-ghost">
              Cancel
            </Link>
            <button className="btn-primary" disabled={saving}>
              {saving && <Spinner />} ⭐ Register deputy
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
