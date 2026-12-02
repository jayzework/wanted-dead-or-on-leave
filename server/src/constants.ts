import type { BountyReason } from '@prisma/client';

/** Bounty points paid per reason. Single source of truth (the client mirrors it in client/src/lib/constants.ts). */
export const POINTS: Record<BountyReason, number> = {
  POSTER_CREATED: 10,
  SIGHTING_VERIFIED: 20,
  CAPTURE_INFO: 50,
  INVESTIGATION_SOLVED: 100,
};

/** bcrypt cost factor for password hashes. */
export const BCRYPT_ROUNDS = 12;

export const SECOND_MS = 1000;
export const MINUTE_MS = 60 * SECOND_MS;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** Clock-skew tolerance when rejecting timestamps "in the future". */
export const FUTURE_SKEW_MS = 5 * MINUTE_MS;

/** Number of days shown in the dashboard sightings trend. */
export const DASHBOARD_TREND_DAYS = 14;

/** Default and maximum page sizes for paginated list endpoints. */
export const DEFAULT_PAGE_SIZE = 12;
export const MAX_PAGE_SIZE = 100;
export const ACTIVITY_PAGE_SIZE = 25;

/** Text column sizes from schema.prisma; values are truncated to fit. */
export const ACTIVITY_MESSAGE_MAX_LEN = 300; // ActivityLog.message VarChar(300)
export const BOUNTY_DESCRIPTION_MAX_LEN = 200; // BountyTransaction.description VarChar(200)

/** Thresholds for count/points-based achievements. */
export const ACHIEVEMENT_THRESHOLDS = {
  MOST_WANTED_CREATOR_POSTERS: 2,
  PROFESSIONAL_SNITCH_SIGHTINGS: 2,
  SHERIFF_SUPREME_POINTS: 250,
};

const DURATION_UNITS_MS: Record<string, number> = {
  ms: 1,
  s: SECOND_MS,
  m: MINUTE_MS,
  h: HOUR_MS,
  d: DAY_MS,
  w: 7 * DAY_MS,
};

/**
 * Parses a session lifetime like "7d", "12h", "30m" or a bare number of
 * seconds ("3600") into milliseconds. Throws on anything else.
 */
export function parseDurationMs(value: string): number {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|h|d|w)?\s*$/i.exec(value);
  if (!m) throw new Error(`Invalid duration "${value}" (expected e.g. 7d, 12h, 30m or seconds)`);
  const unit = (m[2] ?? 's').toLowerCase();
  const ms = Number(m[1]) * DURATION_UNITS_MS[unit];
  if (!(ms > 0)) throw new Error(`Duration "${value}" must be positive`);
  return ms;
}
