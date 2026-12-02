// Runs the integration suite against an isolated "<db>_test" database so the
// dev data is never touched. Migrations are applied (creating the DB if needed)
// and the seed script re-populates it with fresh demo data on every run.
import 'dotenv/config';
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const base = process.env.DATABASE_URL;
if (!base) throw new Error('DATABASE_URL is not set (copy .env.example to .env)');
const url = new URL(base);
url.pathname = url.pathname.replace(/\/?([^/]+)$/, '/$1_test');
// The seed requires SEED_PASSWORD; generate a throwaway one if it isn't set.
const SEED_PASSWORD = process.env.SEED_PASSWORD || `Test-${randomBytes(12).toString('hex')}-1`;
const env = { ...process.env, DATABASE_URL: url.toString(), NODE_ENV: 'test', SEED_PASSWORD };

const run = (cmd) => execSync(cmd, { stdio: 'inherit', env });
console.log(`🧪 Preparing test database ${url.pathname.slice(1)}…`);
run('npx prisma migrate deploy');
run('npx tsx prisma/seed.ts');
run('node --import tsx --test --test-concurrency=1 test/api.test.ts');
