import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { Field, Spinner } from './ui';

/**
 * Shown instead of the app when the server flags the account as
 * mustChangePassword (e.g. seeded demo accounts on first login).
 */
export function ForcePasswordChange() {
  const { user, refresh, logout } = useAuth();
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
    if (next === current) return setError('New password must be different from the current one');
    setSaving(true);
    try {
      await api.post('/users/me/password', { currentPassword: current, newPassword: next });
      toast('Password changed');
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not change password');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <form onSubmit={submit} className="card w-full max-w-md space-y-4 p-8">
        <div>
          <h1 className="heading-western text-2xl">New badge, new password</h1>
          <p className="mt-2 text-sm text-ink-soft">
            Howdy{user ? `, ${user.username}` : ''}. This account is still using its initial password. Pick a new one before riding on.
          </p>
        </div>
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
          <button type="button" className="btn-ghost" onClick={() => void logout()}>
            Log out
          </button>
          <button className="btn-primary" disabled={saving || !current || !next}>
            {saving && <Spinner />} Change password
          </button>
        </div>
      </form>
    </div>
  );
}
