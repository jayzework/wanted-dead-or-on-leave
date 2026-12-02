export type TrendBucket = { date: string; reported: number; verified: number };

/** YYYY-MM-DD of the given instant in the server's local timezone. */
export function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local midnight `days - 1` calendar days before `now` (start of the trend window). */
export function trendWindowStart(days: number, now: Date = new Date()): Date {
  const since = new Date(now);
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (days - 1));
  return since;
}

/**
 * Buckets rows into `days` local calendar days ending with today (local).
 * Labels and bucket membership both use local date parts, so the result is
 * correct for any server timezone and across DST transitions.
 */
export function buildDailyTrend(
  rows: { createdAt: Date; status: string }[],
  days: number,
  now: Date = new Date(),
): TrendBucket[] {
  const since = trendWindowStart(days, now);
  const trend: TrendBucket[] = [];
  const byDate = new Map<string, TrendBucket>();
  for (let i = 0; i < days; i++) {
    const d = new Date(since);
    d.setDate(since.getDate() + i);
    const bucket = { date: localDateKey(d), reported: 0, verified: 0 };
    trend.push(bucket);
    byDate.set(bucket.date, bucket);
  }
  for (const r of rows) {
    const bucket = byDate.get(localDateKey(r.createdAt));
    if (!bucket) continue;
    bucket.reported++;
    if (r.status === 'VERIFIED') bucket.verified++;
  }
  return trend;
}
