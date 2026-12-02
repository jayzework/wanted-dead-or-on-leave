import type { Tx } from '../lib/prisma.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes activity-log entries older than `days` days. Returns how many were removed.
 * A non-positive `days` disables pruning (keep forever).
 */
export async function pruneActivityLog(db: Tx, days: number, now = new Date()): Promise<number> {
  if (!(days > 0)) return 0;
  const cutoff = new Date(now.getTime() - days * DAY_MS);
  const { count } = await db.activityLog.deleteMany({ where: { createdAt: { lt: cutoff } } });
  return count;
}

/** Runs the pruning job now and then once a day. Returns a function that stops the timer. */
export function scheduleActivityPruning(db: Tx, days: number): () => void {
  if (!(days > 0)) return () => {};
  const run = () =>
    pruneActivityLog(db, days)
      .then((n) => {
        if (n > 0) console.log(`🧹 Pruned ${n} activity-log entries older than ${days} days`);
      })
      .catch((err) => console.error('Activity-log pruning failed:', err));
  void run();
  const timer = setInterval(run, DAY_MS);
  timer.unref();
  return () => clearInterval(timer);
}
