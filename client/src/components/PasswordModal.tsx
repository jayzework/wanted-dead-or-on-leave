import { useState, type FormEvent } from 'react';
import { ApiError, api } from '../api/client';
import { useUi } from '../context/UiContext';
import { Modal } from './Modal';
import { Field, Spinner } from './ui';

export function PasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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
