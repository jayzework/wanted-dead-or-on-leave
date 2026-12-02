/**
 * Per-account failed-login backoff, complementing the per-IP rate limiter so a
 * distributed guessing attack against one account is still throttled.
 *
 * After FREE_FAILURES consecutive failures the account is locked for 30s, and
 * the lock doubles with each further failure (capped at 15 minutes). A
 * successful login clears the counter. Unknown identifiers are tracked the same
 * way, so the lockout does not reveal whether an account exists.
 *
 * State is kept in memory: it resets on restart and is per-process. That is
 * acceptable for this single-instance app; a multi-instance deployment would
 * need a shared store (e.g. Redis or a DB column).
 */

const FREE_FAILURES = 5;
const BASE_LOCK_MS = 30 * 1000;
const MAX_LOCK_MS = 15 * 60 * 1000;
/** Counters with no activity for this long are forgotten. */
const FORGET_AFTER_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 10_000;

interface Entry {
  failures: number;
  lockedUntil: number;
  lastFailureAt: number;
}

const entries = new Map<string, Entry>();

const isStale = (e: Entry, now: number) => e.lockedUntil <= now && now - e.lastFailureAt > FORGET_AFTER_MS;

function get(key: string, now: number): Entry | undefined {
  const e = entries.get(key);
  if (e && isStale(e, now)) {
    entries.delete(key);
    return undefined;
  }
  return e;
}

/** Milliseconds until `key` may try again, or 0 if it is not locked. */
export function loginLockRemainingMs(key: string, now = Date.now()): number {
  const e = get(key, now);
  return e ? Math.max(0, e.lockedUntil - now) : 0;
}

export function recordLoginFailure(key: string, now = Date.now()): void {
  const e = get(key, now) ?? { failures: 0, lockedUntil: 0, lastFailureAt: now };
  e.failures += 1;
  e.lastFailureAt = now;
  if (e.failures >= FREE_FAILURES) {
    e.lockedUntil = now + Math.min(BASE_LOCK_MS * 2 ** (e.failures - FREE_FAILURES), MAX_LOCK_MS);
  }
  entries.delete(key); // re-insert so Map order is least-recently-failed first
  entries.set(key, e);

  if (entries.size > MAX_ENTRIES) {
    for (const [k, v] of entries) if (isStale(v, now)) entries.delete(k);
    for (const k of entries.keys()) {
      if (entries.size <= MAX_ENTRIES) break;
      entries.delete(k);
    }
  }
}

export function clearLoginFailures(key: string): void {
  entries.delete(key);
}
