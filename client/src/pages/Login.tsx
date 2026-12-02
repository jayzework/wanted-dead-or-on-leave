import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useUi } from '../context/UiContext';
import { Field, Spinner } from '../components/ui';
import { focusFirstInvalid } from '../lib/focusFirstInvalid';

export function LoginPage() {
  const { user, login } = useAuth();
  const { toast } = useUi();
  const navigate = useNavigate();
  const location = useLocation();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ identifier?: string; password?: string }>({});
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);
    const errs: typeof fieldErrors = {};
    if (!identifier.trim()) errs.identifier = 'Enter your username or email';
    if (!password) errs.password = 'Enter your password';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return focusFirstInvalid(e.currentTarget);
    setBusy(true);
    try {
      await login(identifier.trim(), password);
      toast('Welcome back to the sheriff’s office, partner! 🤠');
      navigate((location.state as { from?: string } | null)?.from ?? '/', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
      {/* scattered decorative posters */}
      <div className="pointer-events-none absolute inset-0 hidden opacity-20 md:block" aria-hidden>
        {[
          'left-[6%] top-[12%] -rotate-6',
          'right-[8%] top-[18%] rotate-3',
          'left-[12%] bottom-[10%] rotate-2',
          'right-[14%] bottom-[8%] -rotate-3',
        ].map((pos, i) => (
          <div key={i} className={`paper absolute h-56 w-44 rounded-sm border-4 border-double border-saddle-600 p-4 text-center ${pos}`}>
            <div className="heading-western text-3xl text-saddle-800">WANTED</div>
            <div className="mx-auto mt-3 h-24 w-28 bg-parchment-300" />
            <div className="heading-western mt-3 text-rust-600">{[500, 350, 600, 250][i]} pts</div>
          </div>
        ))}
      </div>

      <div className="relative w-full max-w-md animate-pop-in">
        <div className="mb-6 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-gold-500 text-5xl shadow-[0_0_40px_rgb(214_170_79/0.4)] ring-4 ring-gold-300/50">
            ⭐
          </div>
          <h1 className="heading-western mt-4 text-4xl text-gold-300 drop-shadow-lg">WANTED</h1>
          <p className="font-type text-sm uppercase tracking-[0.35em] text-parchment-300">Dead or On Leave</p>
        </div>

        <form onSubmit={submit} className="card p-8" noValidate>
          <h2 className="heading-western text-center text-xl text-ink">Show your badge, stranger</h2>
          <p className="mt-1 text-center text-sm text-ink-soft">Sign in to the sheriff’s office.</p>

          {error && (
            <div role="alert" className="mt-5 rounded-lg border border-rust-600/40 bg-rust-600/10 px-3 py-2 text-sm text-rust-600">
              {error}
            </div>
          )}

          <div className="mt-6 space-y-4">
            <Field label="Username or email" required error={fieldErrors.identifier}>
              <input
                className="input"
                autoComplete="username"
                value={identifier}
                onChange={(e) => {
                  setIdentifier(e.target.value);
                  setFieldErrors((f) => ({ ...f, identifier: undefined }));
                }}
                placeholder="e.g. sheriff"
                autoFocus
              />
            </Field>
            <Field label="Password" required error={fieldErrors.password}>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setFieldErrors((f) => ({ ...f, password: undefined }));
                }}
              />
            </Field>
          </div>

          <button className="btn-primary mt-6 w-full py-3 text-base" disabled={busy}>
            {busy ? <Spinner /> : '🐎'} {busy ? 'Riding in…' : 'Ride into town'}
          </button>

          <div className="mt-6 rounded-lg border border-dashed border-parchment-400 bg-parchment-50/60 p-3 text-xs text-ink-soft">
            <div className="font-bold uppercase tracking-wider">Demo accounts</div>
            <div className="mt-1">
              Admin: <code className="font-type">sheriff</code> · Member: <code className="font-type">john</code> · Password:{' '}
              <code className="font-type">Howdy123!</code>
            </div>
          </div>
        </form>
        <p className="mt-4 text-center text-sm text-parchment-200">
          New in town? Accounts are issued by the sheriff — ask an administrator to register you.
        </p>
        <p className="mt-2 text-center text-xs text-parchment-300/70">
          All characters and accusations are fictional. No deputies were harmed.
        </p>
      </div>
    </div>
  );
}
