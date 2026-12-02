import 'dotenv/config';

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

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  isProd: process.env.NODE_ENV === 'production',
  maxUploadBytes: Number(process.env.MAX_UPLOAD_MB ?? 3) * 1024 * 1024,
  cookieName: 'wanted_session',
  // Activity-log entries older than this are pruned daily. 0 disables pruning.
  activityRetentionDays: Math.max(0, Number(process.env.ACTIVITY_RETENTION_DAYS ?? 180) || 0),
};
