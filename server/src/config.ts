import 'dotenv/config';
import { parseDurationMs } from './constants.js';

function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32 || jwtSecret === 'change-me-to-a-long-random-string') {
  // Fail closed: a weak secret makes every session forgeable.
  throw new Error('JWT_SECRET must be a random string of at least 32 characters');
}

const jwtExpiresIn = process.env.JWT_EXPIRES_IN ?? '7d';

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret,
  jwtExpiresIn,
  /** Session lifetime derived from jwtExpiresIn; used for both the JWT and the cookie so they cannot disagree. */
  sessionTtlMs: parseDurationMs(jwtExpiresIn),
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  isProd: process.env.NODE_ENV === 'production',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB ?? 3) * 1024 * 1024,
  cookieName: 'wanted_session',
};
