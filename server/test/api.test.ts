/**
 * End-to-end API tests: real Express app, real PostgreSQL (the seeded test DB).
 * Run with `npm test` (see test/run.mjs).
 */
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { createApp } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const PASSWORD = process.env.SEED_PASSWORD || 'Howdy123!';
let server: Server;
let base: string;

async function call(method: string, path: string, opts: { cookie?: string; json?: unknown; form?: FormData } = {}) {
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.cookie = opts.cookie;
  let body: BodyInit | undefined;
  if (opts.json !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(opts.json);
  } else if (opts.form) body = opts.form;
  const res = await fetch(base + path, { method, headers, body });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
}

async function login(identifier: string, password = PASSWORD) {
  const r = await call('POST', '/api/auth/login', { json: { identifier, password } });
  assert.equal(r.status, 200, `login ${identifier}: ${JSON.stringify(r.body)}`);
  const cookie = r.headers.get('set-cookie')!.split(';')[0];
  return { cookie, user: r.body.user as { id: number } };
}

const points = async (userId: number) =>
  (await prisma.bountyTransaction.aggregate({ where: { userId }, _sum: { points: true } }))._sum.points ?? 0;

let admin: { cookie: string; user: { id: number } };
let marshal: { cookie: string; user: { id: number } };
let john: { cookie: string; user: { id: number } };
let mei: { cookie: string; user: { id: number } };

before(async () => {
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  admin = await login('sheriff');
  marshal = await login('marshal');
  john = await login('john');
  mei = await login('mei@wanted.example'); // email login works too
});

after(async () => {
  server.close();
  await prisma.$disconnect();
});

describe('authentication', () => {
  test('rejects bad credentials and unauthenticated requests', async () => {
    assert.equal((await call('POST', '/api/auth/login', { json: { identifier: 'john', password: 'nope' } })).status, 401);
    assert.equal((await call('GET', '/api/posters')).status, 401);
    assert.equal((await call('GET', '/api/posters', { cookie: 'wanted_session=forged.token.value' })).status, 401);
  });

  test('session cookie is httpOnly and /me returns the user', async () => {
    const r = await call('POST', '/api/auth/login', { json: { identifier: 'john', password: PASSWORD } });
    assert.match(r.headers.get('set-cookie')!, /HttpOnly/i);
    const me = await call('GET', '/api/auth/me', { cookie: john.cookie });
    assert.equal(me.body.user.username, 'john');
    assert.equal(me.body.user.passwordHash, undefined);
  });

  test('validation errors return 400 with field details', async () => {
    const r = await call('POST', '/api/auth/login', { json: { identifier: '' } });
    assert.equal(r.status, 400);
    assert.ok(r.body.details.identifier);
  });
});

describe('role-based access control', () => {
  test('members cannot manage users', async () => {
    assert.equal((await call('GET', '/api/users', { cookie: john.cookie })).status, 403);
    const create = await call('POST', '/api/users', {
      cookie: john.cookie,
      json: { username: 'sneaky', email: 'sneaky@x.example', displayName: 'Sneaky', password: 'Password1' },
    });
    assert.equal(create.status, 403);
    assert.equal((await call('GET', `/api/users/${admin.user.id}`, { cookie: john.cookie })).status, 403);
  });

  test('members cannot verify sightings', async () => {
    const s = await prisma.sighting.findFirstOrThrow({ where: { status: 'PENDING' } });
    assert.equal((await call('POST', `/api/sightings/${s.id}/review`, { cookie: john.cookie, json: { status: 'VERIFIED' } })).status, 403);
  });

  test("members cannot edit or delete someone else's poster", async () => {
    const p = await prisma.wantedPoster.findFirstOrThrow({ where: { createdById: { not: john.user.id } } });
    const fd = new FormData();
    fd.append('bounty', '1');
    assert.equal((await call('PATCH', `/api/posters/${p.id}`, { cookie: john.cookie, form: fd })).status, 403);
    assert.equal((await call('DELETE', `/api/posters/${p.id}`, { cookie: john.cookie })).status, 403);
  });
});

describe('posters, sightings & the bounty ledger', () => {
  let posterId: number;
  let sightingId: number;

  test('creating a poster awards 10 points exactly once', async () => {
    const before = await points(john.user.id);
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      targetName: 'Test Target',
      alias: 'The Stapler Thief',
      description: 'Always near the stationery cupboard.',
      lastSeenLocation: 'Stationery cupboard',
      lastSeenAt: new Date().toISOString(),
      reason: 'Seven staplers missing.',
      bounty: '120',
      threatLevel: 'SUSPICIOUS',
    }))
      fd.append(k, v);
    const r = await call('POST', '/api/posters', { cookie: john.cookie, form: fd });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    posterId = r.body.poster.id;
    assert.equal(await points(john.user.id), before + 10);
  });

  test('poster validation rejects bad input', async () => {
    const fd = new FormData();
    fd.append('targetName', '');
    fd.append('bounty', '-5');
    const r = await call('POST', '/api/posters', { cookie: john.cookie, form: fd });
    assert.equal(r.status, 400);
    assert.ok(r.body.details.bounty && r.body.details.targetName);
  });

  test('a non-image upload is rejected even with an image MIME type', async () => {
    const fd = new FormData();
    fd.append('photo', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'evil.png');
    const r = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(r.status, 400);
    assert.match(r.body.error, /not a valid image/);
  });

  test('a real PNG upload is accepted and served', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const fd = new FormData();
    fd.append('photo', new Blob([png], { type: 'image/png' }), 'dot.png');
    const r = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(r.status, 200);
    const img = await fetch(base + r.body.poster.photoUrl);
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
  });

  test('sightings in the future are rejected', async () => {
    const fd = new FormData();
    fd.append('posterId', String(posterId));
    fd.append('location', 'Mars');
    fd.append('description', 'Fortune teller');
    fd.append('seenAt', new Date(Date.now() + 86_400_000).toISOString());
    assert.equal((await call('POST', '/api/sightings', { cookie: mei.cookie, form: fd })).status, 400);
  });

  test('verifying a sighting pays 20 points once; re-verifying does not double-pay', async () => {
    const fd = new FormData();
    fd.append('posterId', String(posterId));
    fd.append('location', 'Cupboard');
    fd.append('description', 'Holding three staplers.');
    fd.append('seenAt', new Date().toISOString());
    const r = await call('POST', '/api/sightings', { cookie: mei.cookie, form: fd });
    assert.equal(r.status, 201);
    sightingId = r.body.sighting.id;

    const before = await points(mei.user.id);
    const v1 = await call('POST', `/api/sightings/${sightingId}/review`, { cookie: admin.cookie, json: { status: 'VERIFIED' } });
    assert.equal(v1.status, 200);
    await call('POST', `/api/sightings/${sightingId}/review`, { cookie: admin.cookie, json: { status: 'VERIFIED' } });
    assert.equal(await points(mei.user.id), before + 20);
  });

  test('members cannot edit a sighting after review', async () => {
    const fd = new FormData();
    fd.append('location', 'Elsewhere');
    assert.equal((await call('PATCH', `/api/sightings/${sightingId}`, { cookie: mei.cookie, form: fd })).status, 403);
  });

  test('admins cannot verify their own sightings', async () => {
    const fd = new FormData();
    fd.append('posterId', String(posterId));
    fd.append('location', 'HQ');
    fd.append('description', 'Self-dealing attempt');
    fd.append('seenAt', new Date().toISOString());
    const r = await call('POST', '/api/sightings', { cookie: admin.cookie, form: fd });
    const v = await call('POST', `/api/sightings/${r.body.sighting.id}/review`, { cookie: admin.cookie, json: { status: 'VERIFIED' } });
    assert.equal(v.status, 403);
  });

  test('capturing pays 50 to verified reporters once, even if status is toggled', async () => {
    const before = await points(mei.user.id);
    const set = async (status: string) => {
      const fd = new FormData();
      fd.append('status', status);
      return call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    };
    assert.equal((await set('CAPTURED')).status, 200);
    await set('WANTED');
    await set('CAPTURED');
    assert.equal(await points(mei.user.id), before + 50);
  });

  test('rejecting a previously verified sighting revokes its 20 points', async () => {
    const before = await points(mei.user.id);
    await call('POST', `/api/sightings/${sightingId}/review`, { cookie: marshal.cookie, json: { status: 'REJECTED', note: 'On reflection, no.' } });
    assert.equal(await points(mei.user.id), before - 20);
  });

  test('deleting a poster cascades and revokes the creation points', async () => {
    const before = await points(john.user.id);
    assert.equal((await call('DELETE', `/api/posters/${posterId}`, { cookie: john.cookie })).status, 204);
    assert.equal(await prisma.sighting.count({ where: { posterId } }), 0);
    assert.equal(await points(john.user.id), before - 10);
  });
});

describe('investigations', () => {
  test('solving pays the investigator 100 once; only managers may change status; anyone may add notes', async () => {
    const poster = await prisma.wantedPoster.findFirstOrThrow();
    const created = await call('POST', '/api/investigations', {
      cookie: john.cookie,
      json: { title: 'Test case', posterId: poster.id, investigatorId: john.user.id, description: 'Testing' },
    });
    assert.equal(created.status, 201);
    const id = created.body.investigation.id;

    // mei is neither creator, investigator nor admin
    assert.equal((await call('PATCH', `/api/investigations/${id}`, { cookie: mei.cookie, json: { status: 'SOLVED' } })).status, 403);
    assert.equal((await call('POST', `/api/investigations/${id}/notes`, { cookie: mei.cookie, json: { content: 'A clue!' } })).status, 201);

    const before = await points(john.user.id);
    await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'SOLVED' } });
    await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'OPEN' } });
    await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'SOLVED' } });
    assert.equal(await points(john.user.id), before + 100);

    const logs = await prisma.activityLog.count({ where: { entityType: 'INVESTIGATION', entityId: id } });
    assert.ok(logs >= 4, 'activity is logged');
  });
});

describe('user management', () => {
  test('admin creates, deactivates and the user is locked out immediately', async () => {
    const r = await call('POST', '/api/users', {
      cookie: admin.cookie,
      json: { username: 'newbie', email: 'newbie@wanted.example', displayName: 'New Bie', password: 'Password1' },
    });
    assert.equal(r.status, 201);
    const dup = await call('POST', '/api/users', {
      cookie: admin.cookie,
      json: { username: 'newbie', email: 'other@wanted.example', displayName: 'Dup', password: 'Password1' },
    });
    assert.equal(dup.status, 409);

    const newbie = await login('newbie', 'Password1');
    assert.equal((await call('GET', '/api/auth/me', { cookie: newbie.cookie })).status, 200);
    await call('PATCH', `/api/users/${r.body.user.id}`, { cookie: admin.cookie, json: { isActive: false } });
    assert.equal((await call('GET', '/api/posters', { cookie: newbie.cookie })).status, 401);
    assert.equal((await call('POST', '/api/auth/login', { json: { identifier: 'newbie', password: 'Password1' } })).status, 403);
  });

  test('admins cannot deactivate themselves', async () => {
    const r = await call('PATCH', `/api/users/${admin.user.id}`, { cookie: admin.cookie, json: { isActive: false } });
    assert.equal(r.status, 400);
  });

  test('weak passwords are rejected', async () => {
    const r = await call('POST', '/api/users', {
      cookie: admin.cookie,
      json: { username: 'weak', email: 'weak@wanted.example', displayName: 'Weak', password: 'short' },
    });
    assert.equal(r.status, 400);
  });
});

describe('session revocation', () => {
  const createUser = async (username: string, password = 'Password1') => {
    const r = await call('POST', '/api/users', {
      cookie: admin.cookie,
      json: { username, email: `${username}@wanted.example`, displayName: username, password },
    });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.user.id as number;
  };
  const meStatus = async (cookie: string) => (await call('GET', '/api/auth/me', { cookie })).status;

  test('logout invalidates the token, including copies and other sessions', async () => {
    await createUser('leaver');
    const s1 = await login('leaver', 'Password1');
    const s2 = await login('leaver', 'Password1');
    assert.equal(await meStatus(s1.cookie), 200);
    assert.equal((await call('POST', '/api/auth/logout', { cookie: s1.cookie })).status, 200);
    assert.equal(await meStatus(s1.cookie), 401, 'a copied cookie stops working after logout');
    assert.equal(await meStatus(s2.cookie), 401);
    assert.equal(await meStatus((await login('leaver', 'Password1')).cookie), 200);
  });

  test('the Authorization: Bearer fallback is not accepted', async () => {
    await createUser('bearer');
    const { cookie } = await login('bearer', 'Password1');
    const token = cookie.split('=')[1];
    const r = await fetch(`${base}/api/auth/me`, { headers: { authorization: `Bearer ${token}` } });
    assert.equal(r.status, 401);
  });

  test('changing password signs out other sessions but keeps the current one', async () => {
    await createUser('changer');
    const current = await login('changer', 'Password1');
    const other = await login('changer', 'Password1');
    const r = await call('POST', '/api/users/me/password', {
      cookie: current.cookie,
      json: { currentPassword: 'Password1', newPassword: 'Password2' },
    });
    assert.equal(r.status, 200);
    const fresh = r.headers.get('set-cookie')!.split(';')[0];
    assert.equal(await meStatus(fresh), 200, 'the re-issued cookie keeps the user signed in');
    assert.equal(await meStatus(current.cookie), 401);
    assert.equal(await meStatus(other.cookie), 401);
    assert.equal(await meStatus((await login('changer', 'Password2')).cookie), 200);
  });

  test('admin password reset and deactivation revoke existing sessions', async () => {
    const id = await createUser('resetme');
    const before = await login('resetme', 'Password1');
    assert.equal((await call('PATCH', `/api/users/${id}`, { cookie: admin.cookie, json: { password: 'Password3' } })).status, 200);
    assert.equal(await meStatus(before.cookie), 401);

    const s = await login('resetme', 'Password3');
    await call('PATCH', `/api/users/${id}`, { cookie: admin.cookie, json: { isActive: false } });
    await call('PATCH', `/api/users/${id}`, { cookie: admin.cookie, json: { isActive: true } });
    assert.equal(await meStatus(s.cookie), 401, 'reactivation does not resurrect old sessions');

    // Non-security edits leave sessions alone.
    const keep = await login('resetme', 'Password3');
    await call('PATCH', `/api/users/${id}`, { cookie: admin.cookie, json: { displayName: 'Renamed' } });
    assert.equal(await meStatus(keep.cookie), 200);
  });

  test('an admin resetting their own password stays signed in', async () => {
    const id = await createUser('selfadmin');
    await call('PATCH', `/api/users/${id}`, { cookie: admin.cookie, json: { role: 'ADMIN' } });
    const me = await login('selfadmin', 'Password1');
    const r = await call('PATCH', `/api/users/${id}`, { cookie: me.cookie, json: { password: 'Password4' } });
    assert.equal(r.status, 200);
    assert.equal(await meStatus(me.cookie), 401);
    assert.equal(await meStatus(r.headers.get('set-cookie')!.split(';')[0]), 200);
  });

  test('repeated failures lock the account, even with the right password, without affecting others', async () => {
    await createUser('lockme');
    for (let i = 0; i < 5; i++) {
      const r = await call('POST', '/api/auth/login', { json: { identifier: 'lockme', password: `wrong${i}` } });
      assert.equal(r.status, 401);
    }
    const locked = await call('POST', '/api/auth/login', { json: { identifier: 'lockme@wanted.example', password: 'Password1' } });
    assert.equal(locked.status, 429, 'locked by account, whether addressed by username or email');
    assert.ok(Number(locked.headers.get('retry-after')) > 0);
    await login('marshal'); // other accounts on the same IP are unaffected
  });
});

describe('leaderboard', () => {
  test('ranks users with consistent totals and unique headline titles', async () => {
    const r = await call('GET', '/api/leaderboard', { cookie: john.cookie });
    assert.equal(r.status, 200);
    const rows = r.body.rows as { points: number; userId: number; title: string }[];
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].points >= rows[i].points);
    for (const row of rows) assert.equal(row.points, await points(row.userId));
    const headline = rows.map((x) => x.title).filter((t) => ['Sheriff Supreme', 'Master Detective', 'Bounty Hunter', 'Professional Snitch', 'Most Wanted Creator'].includes(t));
    assert.equal(new Set(headline).size, headline.length);
    const monthly = await call('GET', '/api/leaderboard?period=month', { cookie: john.cookie });
    assert.equal(monthly.status, 200);
  });
});

describe('rate limiting', () => {
  test('repeated failed logins are throttled', async () => {
    let last = 0;
    for (let i = 0; i < 12; i++) {
      last = (await call('POST', '/api/auth/login', { json: { identifier: 'john', password: `wrong${i}` } })).status;
    }
    assert.equal(last, 429);
  });
});
