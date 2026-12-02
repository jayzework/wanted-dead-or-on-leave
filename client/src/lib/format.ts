import type { BountyReason, InvestigationStatus, PosterStatus, ThreatLevel, VerificationStatus } from '../api/types';

export const POSTER_STATUS: Record<PosterStatus, { label: string; cls: string }> = {
  WANTED: { label: 'Wanted', cls: 'bg-rust-600 text-parchment-50' },
  MISSING: { label: 'Missing', cls: 'bg-saddle-700 text-parchment-100' },
  LOCATED: { label: 'Located', cls: 'bg-gold-500 text-saddle-950' },
  CAPTURED: { label: 'Captured', cls: 'bg-sage-600 text-parchment-50' },
  CASE_CLOSED: { label: 'Case Closed', cls: 'bg-ink-soft text-parchment-100' },
};

export const THREAT: Record<ThreatLevel, { label: string; skulls: number }> = {
  MILDLY_ANNOYING: { label: 'Mildly Annoying', skulls: 1 },
  SUSPICIOUS: { label: 'Suspicious', skulls: 2 },
  EXTREMELY_SUSPICIOUS: { label: 'Extremely Suspicious', skulls: 3 },
  DANGEROUSLY_CHARMING: { label: 'Dangerously Charming', skulls: 4 },
  PUBLIC_MENACE: { label: 'Public Menace', skulls: 5 },
};

export const VERIFICATION: Record<VerificationStatus, { label: string; cls: string; icon: string }> = {
  PENDING: { label: 'Pending', cls: 'bg-gold-300/60 text-ink border-gold-500/50', icon: '⏳' },
  VERIFIED: { label: 'Verified', cls: 'bg-sage-600/15 text-sage-600 border-sage-600/40', icon: '✔' },
  REJECTED: { label: 'Rejected', cls: 'bg-rust-600/10 text-rust-600 border-rust-600/40', icon: '✖' },
};

export const INVESTIGATION: Record<InvestigationStatus, { label: string; cls: string; dot: string }> = {
  OPEN: { label: 'Open', cls: 'bg-parchment-200 text-ink border-parchment-400', dot: 'bg-gold-500' },
  UNDER_INVESTIGATION: { label: 'Under Investigation', cls: 'bg-gold-300/50 text-ink border-gold-500/50', dot: 'bg-rust-500' },
  SOLVED: { label: 'Solved', cls: 'bg-sage-600/15 text-sage-600 border-sage-600/40', dot: 'bg-sage-600' },
  CLOSED: { label: 'Closed', cls: 'bg-ink-soft/10 text-ink-soft border-ink-soft/30', dot: 'bg-ink-soft' },
};

export const BOUNTY_REASON: Record<BountyReason, { label: string; icon: string }> = {
  POSTER_CREATED: { label: 'Wanted poster created', icon: '📜' },
  SIGHTING_VERIFIED: { label: 'Verified sighting', icon: '👀' },
  CAPTURE_INFO: { label: 'Info leading to capture', icon: '🎯' },
  INVESTIGATION_SOLVED: { label: 'Investigation solved', icon: '🔎' },
};

export const fmtNumber = (n: number) => new Intl.NumberFormat().format(n);

export const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

export function timeAgo(iso: string): string {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 45) return 'just now';
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [60, 'second'],
    [60, 'minute'],
    [24, 'hour'],
    [7, 'day'],
    [4.345, 'week'],
    [12, 'month'],
    [Infinity, 'year'],
  ];
  let value = diff;
  for (const [size, unit] of units) {
    if (Math.abs(value) < size) {
      return new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }).format(-Math.round(value), unit);
    }
    value /= size;
  }
  return fmtDate(iso);
}

/** Value for <input type="datetime-local"> in the user's local time. */
export function toLocalInput(iso?: string | Date): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** datetime-local value → ISO string (interpreted as local time). */
export const fromLocalInput = (v: string) => new Date(v).toISOString();

export const initials = (name: string) =>
  name
    .replace(/[“”"]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');

/** First word of a display name, with curly nickname quotes stripped (e.g. for greetings). */
export const firstName = (name: string) => name.split(' ')[0].replace(/[“”]/g, '');
