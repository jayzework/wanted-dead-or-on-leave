/**
 * Bounty points per reason. MUST match POINTS in server/src/constants.ts
 * (the server is the source of truth; GET /leaderboard also returns it as `rules`).
 */
export const POINTS = {
  POSTER_CREATED: 10,
  SIGHTING_VERIFIED: 20,
  CAPTURE_INFO: 50,
  INVESTIGATION_SOLVED: 100,
} as const;

/** Client-side image size check. Should match the server's MAX_UPLOAD_MB (default 3). */
export const MAX_UPLOAD_MB = 3;

/** Page sizes requested by list pages (server caps pageSize at 100). */
export const PAGE_SIZE = {
  POSTERS: 12,
  SIGHTINGS: 10,
  USERS: 10,
  ACTIVITY: 25,
  PROFILE_ACTIVITY: 15,
  /** Investigations are listed without pagination, so ask for the server maximum. */
  INVESTIGATIONS: 100,
} as const;
