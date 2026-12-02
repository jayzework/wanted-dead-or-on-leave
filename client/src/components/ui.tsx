import { Children, cloneElement, useId, type ReactElement, type ReactNode } from 'react';
import type { InvestigationStatus, PosterStatus, PublicUser, ThreatLevel, VerificationStatus } from '../api/types';
import { INVESTIGATION, POSTER_STATUS, THREAT, VERIFICATION, initials } from '../lib/format';

// ---------- Avatar ----------
const AVATAR_TONES = ['bg-gold-500', 'bg-rust-500', 'bg-sage-600', 'bg-saddle-500', 'bg-gold-600', 'bg-saddle-600'];

export function Avatar({
  user,
  size = 36,
  ring = true,
}: {
  user: Pick<PublicUser, 'displayName' | 'avatarUrl' | 'id'> | null | undefined;
  size?: number;
  ring?: boolean;
}) {
  const style = { width: size, height: size, fontSize: Math.max(10, size * 0.38) };
  const ringCls = ring ? 'ring-2 ring-parchment-300/70' : '';
  if (!user) {
    return (
      <span style={style} className={`inline-flex shrink-0 items-center justify-center rounded-full bg-saddle-600 text-parchment-200 ${ringCls}`}>
        ?
      </span>
    );
  }
  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt="" style={style} className={`shrink-0 rounded-full object-cover ${ringCls}`} />;
  }
  return (
    <span
      style={style}
      aria-hidden
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold text-parchment-50 ${AVATAR_TONES[user.id % AVATAR_TONES.length]} ${ringCls}`}
    >
      {initials(user.displayName)}
    </span>
  );
}

/** Sepia "sketch" placeholder used when a poster has no photograph. */
export function SuspectSketch({ name, className = '', caption = true }: { name: string; className?: string; caption?: boolean }) {
  return (
    <div className={`relative flex items-center justify-center overflow-hidden bg-parchment-200 ${className}`}>
      <svg viewBox="0 0 100 100" className="h-3/4 w-3/4 text-saddle-600/60" aria-hidden>
        <circle cx="50" cy="36" r="18" fill="currentColor" />
        <path d="M14 96c2-22 17-34 36-34s34 12 36 34z" fill="currentColor" />
        <path d="M26 24h48l-6-10H32z M20 26h60" stroke="currentColor" strokeWidth="5" strokeLinecap="round" fill="currentColor" />
      </svg>
      {caption && (
        <span className="absolute bottom-2 font-type text-[10px] uppercase tracking-widest text-ink-soft/70">
          {initials(name)} · no photo on file
        </span>
      )}
    </div>
  );
}

// ---------- Badges ----------
export function PosterStatusBadge({ status }: { status: PosterStatus }) {
  const s = POSTER_STATUS[status];
  return <span className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider ${s.cls}`}>{s.label}</span>;
}

export function ThreatMeter({ level, dark = false }: { level: ThreatLevel; dark?: boolean }) {
  const t = THREAT[level];
  return (
    <span className="inline-flex items-center gap-1.5" title={`Threat level: ${t.label} (${t.skulls}/5)`}>
      <span className="flex gap-0.5" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className={`h-2 w-3 rounded-sm ${i < t.skulls ? 'bg-rust-500' : dark ? 'bg-saddle-700' : 'bg-parchment-300'}`} />
        ))}
      </span>
      <span className={`text-xs font-semibold ${dark ? 'text-parchment-200' : 'text-ink-soft'}`}>{t.label}</span>
    </span>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const v = VERIFICATION[status];
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${v.cls}`}>
      <span aria-hidden>{v.icon}</span>
      {v.label}
    </span>
  );
}

export function InvestigationBadge({ status }: { status: InvestigationStatus }) {
  const v = INVESTIGATION[status];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${v.cls}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${v.dot}`} aria-hidden />
      {v.label}
    </span>
  );
}

export function RoleBadge({ role }: { role: 'ADMIN' | 'MEMBER' }) {
  return role === 'ADMIN' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-gold-500 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-saddle-950">
      ★ Sheriff
    </span>
  ) : (
    <span className="inline-flex items-center rounded-full bg-parchment-300 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
      Deputy
    </span>
  );
}

// ---------- States ----------
export function Spinner({ className = '' }: { className?: string }) {
  return (
    <svg className={`h-5 w-5 animate-spin ${className}`} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" fill="none" opacity="0.25" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export function Loading({ label = 'Rounding up the records…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-parchment-300" role="status">
      <span className="animate-spin text-3xl [animation-duration:2.5s]" aria-hidden>
        ⭐
      </span>
      <span className="font-type text-sm">{label}</span>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="card mx-auto max-w-lg p-8 text-center" role="alert">
      <div className="text-3xl">🌵</div>
      <h3 className="heading-western mt-2 text-lg">Well, that ain’t right</h3>
      <p className="mt-1 text-sm text-ink-soft">{message}</p>
      {onRetry && (
        <button className="btn-primary mt-4" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon = '🌵', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="text-4xl opacity-80">{icon}</div>
      <h3 className="heading-western mt-3 text-lg text-ink">{title}</h3>
      {children && <div className="mt-1 max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}

// ---------- Layout bits ----------
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="heading-western text-3xl text-gold-300 drop-shadow sm:text-4xl">{title}</h1>
        {subtitle && <p className="mt-1 font-type text-sm text-parchment-300">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Pagination({ page, totalPages, onChange }: { page: number; totalPages: number; onChange: (p: number) => void }) {
  if (totalPages <= 1) return null;
  const pages: (number | '…')[] = [];
  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || Math.abs(p - page) <= 1) pages.push(p);
    else if (pages[pages.length - 1] !== '…') pages.push('…');
  }
  return (
    <nav className="mt-6 flex items-center justify-center gap-1" aria-label="Pagination">
      <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        ← Prev
      </button>
      {pages.map((p, i) =>
        p === '…' ? (
          <span key={`e${i}`} className="px-2 text-parchment-300">
            …
          </span>
        ) : (
          <button
            key={p}
            onClick={() => onChange(p)}
            aria-current={p === page ? 'page' : undefined}
            className={`btn btn-sm min-w-9 ${p === page ? 'bg-gold-500 text-saddle-950' : 'text-parchment-200 hover:bg-saddle-700'}`}
          >
            {p}
          </button>
        ),
      )}
      <button className="btn-secondary btn-sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next →
      </button>
    </nav>
  );
}

interface FieldChildProps {
  id?: string;
  className?: string;
  'aria-invalid'?: boolean;
  'aria-required'?: boolean;
  'aria-describedby'?: string;
}

/**
 * Labelled form control. Wraps exactly one input/select/textarea and wires it up for assistive tech:
 * the label is linked via `htmlFor`, and the control receives an `id`, `aria-invalid`, `aria-required`
 * and `aria-describedby` pointing at the hint / error text.
 */
export function Field({
  label,
  error,
  children,
  hint,
  required = false,
}: {
  label: string;
  error?: string;
  children: ReactElement<FieldChildProps>;
  hint?: string;
  /** Shows a visual asterisk (hidden from screen readers) and sets `aria-required` on the control. */
  required?: boolean;
}) {
  const baseId = useId();
  const child = Children.only(children);
  const inputId = child.props.id ?? `${baseId}-input`;
  const hintId = `${baseId}-hint`;
  const errorId = `${baseId}-error`;
  const showHint = !!hint && !error;
  const describedBy = [child.props['aria-describedby'], showHint && hintId, error && errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="block">
      <label htmlFor={inputId} className="label">
        {label}
        {required && (
          <span className="ml-0.5 text-rust-600" aria-hidden>
            *
          </span>
        )}
      </label>
      {cloneElement(child, {
        id: inputId,
        'aria-invalid': error ? true : undefined,
        'aria-required': required || undefined,
        'aria-describedby': describedBy,
        className: [child.props.className, 'aria-invalid:border-rust-600'].filter(Boolean).join(' '),
      })}
      {showHint && (
        <span id={hintId} className="mt-1 block text-xs text-ink-soft/80">
          {hint}
        </span>
      )}
      {error && (
        <span id={errorId} role="alert" className="field-error block">
          {error}
        </span>
      )}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  hint,
  accent = 'gold',
}: {
  label: string;
  value: ReactNode;
  icon: string;
  hint?: ReactNode;
  accent?: 'gold' | 'rust' | 'sage' | 'saddle';
}) {
  const bar = { gold: 'bg-gold-500', rust: 'bg-rust-500', sage: 'bg-sage-600', saddle: 'bg-saddle-500' }[accent];
  return (
    <div className="card relative overflow-hidden p-5 transition hover:-translate-y-0.5">
      <span className={`absolute inset-y-0 left-0 w-1.5 ${bar}`} aria-hidden />
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-ink-soft">{label}</div>
          <div className="heading-western mt-1 text-3xl text-ink">{value}</div>
        </div>
        <span className="text-2xl" aria-hidden>
          {icon}
        </span>
      </div>
      {hint && <div className="mt-2 text-xs text-ink-soft">{hint}</div>}
    </div>
  );
}
