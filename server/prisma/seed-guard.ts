/**
 * Safety checks for the demo seed. Kept separate from seed.ts so they can be
 * unit-tested without wiping a database.
 */

// The password that used to be hardcoded and published in the README.
const KNOWN_DEFAULTS = new Set(['howdy123!']);

/**
 * Returns the password to give seeded users, or throws if the seed must not run:
 * - refuses when NODE_ENV=production unless SEED_ALLOW_PRODUCTION=true;
 * - requires SEED_PASSWORD (no hardcoded fallback) that meets the app's
 *   password policy and is not the previously published default.
 */
export function resolveSeedPassword(env: NodeJS.ProcessEnv): string {
  if (env.NODE_ENV === 'production' && env.SEED_ALLOW_PRODUCTION !== 'true') {
    throw new Error(
      'Refusing to seed: NODE_ENV=production. The seed wipes all data and creates admin accounts. ' +
        'Set SEED_ALLOW_PRODUCTION=true if you really mean it.',
    );
  }
  const password = env.SEED_PASSWORD;
  if (!password) {
    throw new Error('SEED_PASSWORD is not set. Choose a password for the demo users and set it in server/.env.');
  }
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('SEED_PASSWORD must be at least 8 characters and contain a letter and a number.');
  }
  if (KNOWN_DEFAULTS.has(password.toLowerCase())) {
    throw new Error('SEED_PASSWORD is a publicly documented default. Pick a different password.');
  }
  return password;
}
