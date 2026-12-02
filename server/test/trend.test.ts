/**
 * Unit tests for the dashboard trend bucketing. Pure functions, no DB.
 * Run under several timezones, e.g. `TZ=Asia/Singapore node --import tsx --test test/trend.test.ts`.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDailyTrend, localDateKey } from '../src/services/trend.js';

/** Local wall-clock time (interpreted in the process TZ). */
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

describe(`buildDailyTrend (TZ=${process.env.TZ ?? 'system'})`, () => {
  test('labels are local dates and the last bucket is today', () => {
    const now = local(2026, 12, 2, 10, 30);
    const trend = buildDailyTrend([], 14, now);
    assert.equal(trend.length, 14);
    assert.equal(trend[0].date, '2026-11-19');
    assert.equal(trend[13].date, '2026-12-02');
    assert.equal(trend[13].date, localDateKey(now));
  });

  test('rows land in the bucket of their local calendar day', () => {
    const now = local(2026, 12, 2, 10, 30);
    const trend = buildDailyTrend(
      [
        { createdAt: local(2026, 11, 19, 0, 0), status: 'PENDING' }, // first instant of window
        { createdAt: local(2026, 11, 18, 23, 59), status: 'VERIFIED' }, // just before window
        { createdAt: local(2026, 12, 1, 23, 59), status: 'VERIFIED' },
        { createdAt: local(2026, 12, 2, 0, 1), status: 'VERIFIED' },
        { createdAt: local(2026, 12, 2, 9, 0), status: 'PENDING' },
      ],
      14,
      now,
    );
    const get = (date: string) => trend.find((b) => b.date === date)!;
    assert.deepEqual(get('2026-11-19'), { date: '2026-11-19', reported: 1, verified: 0 });
    assert.deepEqual(get('2026-12-01'), { date: '2026-12-01', reported: 1, verified: 1 });
    assert.deepEqual(get('2026-12-02'), { date: '2026-12-02', reported: 2, verified: 1 });
    assert.equal(trend.reduce((n, b) => n + b.reported, 0), 4);
  });

  test('window crossing a DST change still has one bucket per local day', () => {
    // US DST ends 2026-11-01, EU 2026-10-25; this window spans both.
    const now = local(2026, 11, 5, 12);
    const trend = buildDailyTrend(
      [
        { createdAt: local(2026, 10, 23, 0, 30), status: 'PENDING' },
        { createdAt: local(2026, 11, 1, 23, 30), status: 'VERIFIED' },
        { createdAt: local(2026, 11, 5, 23, 59), status: 'PENDING' },
      ],
      14,
      now,
    );
    assert.deepEqual(
      trend.map((b) => b.date),
      [
        '2026-10-23', '2026-10-24', '2026-10-25', '2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29',
        '2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05',
      ],
    );
    assert.equal(trend[0].reported, 1);
    assert.deepEqual(trend[9], { date: '2026-11-01', reported: 1, verified: 1 });
    assert.equal(trend[13].reported, 1);
  });
});
