import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api } from '../api/client';
import type { Paged, Role, User } from '../api/types';
import { Modal } from '../components/Modal';
import { Avatar, ErrorState, Field, Loading, PageHeader, Pagination, RoleBadge, Spinner } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { focusFirstInvalid } from '../lib/focusFirstInvalid';
import { fmtNumber, timeAgo } from '../lib/format';
import { useApi, useDebounced } from '../lib/useApi';

interface FormState {
  username: string;
  email: string;
  displayName: string;
  role: Role;
  password: string;
  bio: string;
}

function UserFormModal({ open, editing, onClose, onSaved }: { open: boolean; editing: User | null; onClose: () => void; onSaved: () => void }) {
  const { toast } = useUi();
  const [f, setF] = useState<FormState>({ username: '', email: '', displayName: '', role: 'MEMBER', password: '', bio: '' });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setF({
      username: editing?.username ?? '',
      email: editing?.email ?? '',
      displayName: editing?.displayName ?? '',
      role: editing?.role ?? 'MEMBER',
      password: '',
      bio: editing?.bio ?? '',
    });
    setErrors({});
  }, [open, editing]);

  const set = (k: keyof FormState, v: string) => setF((s) => ({ ...s, [k]: v }));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const formEl = e.currentTarget;
    const errs: Record<string, string> = {};
    if (!/^[a-z0-9_.-]{3,32}$/i.test(f.username)) errs.username = '3–32 letters, numbers, dot, dash or underscore';
    if (!/^\S+@\S+\.\S+$/.test(f.email)) errs.email = 'Enter a valid email';
    if (!f.displayName.trim()) errs.displayName = 'Display name is required';
    if (!editing || f.password) {
      if (f.password.length < 8 || !/[A-Za-z]/.test(f.password) || !/\d/.test(f.password)) errs.password = 'At least 8 characters with a letter and a number';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(formEl);

    setSaving(true);
    try {
      const body = { ...f, password: f.password || undefined };
      if (editing) await api.patch(`/users/${editing.id}`, body);
      else await api.post('/users', body);
      toast(editing ? 'User updated' : `${f.displayName} has been deputized 🤠`);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.fieldErrors) {
        setErrors(Object.fromEntries(Object.entries(err.fieldErrors).map(([k, v]) => [k, v?.[0]])));
        focusFirstInvalid(formEl);
      }
      toast(err instanceof ApiError ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={editing ? `Edit ${editing.displayName}` : 'Deputize a new user'}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Username" required error={errors.username}>
            <input className="input" value={f.username} onChange={(e) => set('username', e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Email" required error={errors.email}>
            <input className="input" type="email" value={f.email} onChange={(e) => set('email', e.target.value)} autoComplete="off" />
          </Field>
          <Field label="Display name" required error={errors.displayName}>
            <input className="input" value={f.displayName} onChange={(e) => set('displayName', e.target.value)} />
          </Field>
          <Field label="Role">
            <select className="input" value={f.role} onChange={(e) => set('role', e.target.value)}>
              <option value="MEMBER">Member (Deputy)</option>
              <option value="ADMIN">Admin (Sheriff)</option>
            </select>
          </Field>
        </div>
        <Field label={editing ? 'Reset password' : 'Password'} required={!editing} error={errors.password} hint={editing ? 'Leave blank to keep the current password' : 'At least 8 characters with a letter and a number'}>
          <input className="input" type="password" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="new-password" />
        </Field>
        <Field label="Bio">
          <textarea className="input min-h-16" value={f.bio} onChange={(e) => set('bio', e.target.value)} maxLength={280} />
        </Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn-primary" disabled={saving}>
            {saving && <Spinner />} {editing ? 'Save changes' : '⭐ Create user'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function UsersPage() {
  const { user: me } = useAuth();
  const { toast, confirm } = useUi();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const q = useDebounced(search);
  const [modal, setModal] = useState<{ open: boolean; editing: User | null }>({ open: false, editing: null });

  useEffect(() => setPage(1), [q, role, active]);

  const { data, error, loading, reload } = useApi(() => api.get<Paged<User>>('/users', { page, pageSize: 10, search: q, role, active }), [page, q, role, active]);

  const toggleActive = async (u: User) => {
    const deactivating = u.isActive;
    const ok = await confirm({
      title: deactivating ? `Deactivate ${u.displayName}?` : `Reactivate ${u.displayName}?`,
      message: deactivating
        ? 'They will be logged out immediately and won’t be able to sign in. Their posters, sightings and points are kept.'
        : 'They will be able to sign in again.',
      confirmLabel: deactivating ? 'Deactivate' : 'Reactivate',
      danger: deactivating,
    });
    if (!ok) return;
    try {
      await api.patch(`/users/${u.id}`, { isActive: !u.isActive });
      toast(deactivating ? 'Account deactivated' : 'Account reactivated');
      reload();
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Update failed', 'error');
    }
  };

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="User Management"
        subtitle="Deputize, promote, and (regretfully) deactivate."
        actions={
          <Link to="/users/new" className="btn-primary">
            ⭐ Register user
          </Link>
        }
      />

      <div className="card-dark mb-6 grid gap-3 p-4 sm:grid-cols-[1fr_auto_auto]">
        <input className="input-dark" placeholder="Search name, username or email…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search users" />
        <select className="input-dark" value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role">
          <option value="">All roles</option>
          <option value="ADMIN">Admins</option>
          <option value="MEMBER">Members</option>
        </select>
        <select className="input-dark" value={active} onChange={(e) => setActive(e.target.value)} aria-label="Filter by status">
          <option value="">Active & inactive</option>
          <option value="true">Active only</option>
          <option value="false">Deactivated only</option>
        </select>
      </div>

      {loading && !data ? (
        <Loading />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : (
        <>
          <div className={`card overflow-hidden transition-opacity ${loading ? 'opacity-60' : ''}`}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="border-b-2 border-saddle-700/30 bg-parchment-200/60">
                  <tr>
                    <th className="table-head">User</th>
                    <th className="table-head">Role</th>
                    <th className="table-head">Status</th>
                    <th className="table-head text-right">Points</th>
                    <th className="table-head">Last login</th>
                    <th className="table-head text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed divide-parchment-400">
                  {data?.items.map((u) => (
                    <tr key={u.id} className={`transition hover:bg-parchment-200/40 ${u.isActive ? '' : 'opacity-60'}`}>
                      <td className="table-cell">
                        <div className="flex items-center gap-3">
                          <Avatar user={u} size={38} />
                          <div>
                            <Link to={`/users/${u.id}`} className="font-semibold hover:text-rust-600 hover:underline">
                              {u.displayName}
                            </Link>
                            <div className="text-xs text-ink-soft">
                              @{u.username} · {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="table-cell">
                        <RoleBadge role={u.role} />
                      </td>
                      <td className="table-cell">
                        {u.isActive ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sage-600">
                            <span className="h-2 w-2 rounded-full bg-sage-600" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rust-600">
                            <span className="h-2 w-2 rounded-full bg-rust-600" /> Deactivated
                          </span>
                        )}
                      </td>
                      <td className="table-cell text-right font-semibold tabular-nums">{fmtNumber(u.points ?? 0)}</td>
                      <td className="table-cell text-xs text-ink-soft">{u.lastLoginAt ? timeAgo(u.lastLoginAt) : 'Never'}</td>
                      <td className="table-cell">
                        <div className="flex justify-end gap-1">
                          <Link to={`/users/${u.id}`} className="btn-ghost btn-sm">
                            Activity
                          </Link>
                          <button className="btn-ghost btn-sm" onClick={() => setModal({ open: true, editing: u })}>
                            Edit
                          </button>
                          {u.id !== me?.id && (
                            <button className={`btn-sm btn ${u.isActive ? 'text-rust-600 hover:bg-rust-600/10' : 'text-sage-600 hover:bg-sage-600/10'}`} onClick={() => toggleActive(u)}>
                              {u.isActive ? 'Deactivate' : 'Reactivate'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {data && <Pagination page={data.page} totalPages={data.totalPages} onChange={setPage} />}
        </>
      )}

      <UserFormModal
        open={modal.open}
        editing={modal.editing}
        onClose={() => setModal({ open: false, editing: null })}
        onSaved={() => {
          setModal({ open: false, editing: null });
          reload();
        }}
      />
    </div>
  );
}
