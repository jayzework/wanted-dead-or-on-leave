import { useState, type FormEvent } from 'react';
import { ApiError, api, toFormData } from '../api/client';
import type { User } from '../api/types';
import { useUi } from '../context/UiContext';
import { ImagePicker } from './ImagePicker';
import { Modal } from './Modal';
import { Field, Spinner } from './ui';

export function EditProfileModal({ open, user, onClose, onSaved }: { open: boolean; user: User; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi();
  const [displayName, setDisplayName] = useState(user.displayName);
  const [email, setEmail] = useState(user.email);
  const [bio, setBio] = useState(user.bio ?? '');
  const [avatar, setAvatar] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return toast('Display name is required', 'error');
    setSaving(true);
    try {
      await api.patch('/users/me', toFormData({ displayName, email, bio, ...(avatar ? { avatar } : {}) }));
      onSaved();
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="Edit your profile">
      <form onSubmit={submit} className="space-y-4">
        <ImagePicker label="Profile photograph" currentUrl={user.avatarUrl} shape="circle" onChange={(f) => setAvatar(f)} />
        <Field label="Display name">
          <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={80} />
        </Field>
        <Field label="Email">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Bio">
          <textarea className="input min-h-20" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} />
        </Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
