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

  test('moving a poster off CAPTURED revokes the capture bounty and clears capturedAt; re-capturing pays again', async () => {
    const before = await points(mei.user.id);
    const set = async (status: string) => {
      const fd = new FormData();
      fd.append('status', status);
      return call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    };
    const released = await set('WANTED');
    assert.equal(released.status, 200);
    assert.equal(released.body.poster.capturedAt, null);
    assert.equal(await points(mei.user.id), before - 50);
    assert.equal(await prisma.bountyTransaction.count({ where: { reason: 'CAPTURE_INFO', referenceId: posterId } }), 0);

    const recaptured = await set('CAPTURED');
    assert.ok(recaptured.body.poster.capturedAt);
    assert.equal(await points(mei.user.id), before);
  });

  test('rejecting a previously verified sighting revokes its 20 points and the capture bounty it supported', async () => {
    const before = await points(mei.user.id);
    await call('POST', `/api/sightings/${sightingId}/review`, { cookie: marshal.cookie, json: { status: 'REJECTED', note: 'On reflection, no.' } });
    assert.equal(await points(mei.user.id), before - 20 - 50);
  });

  test('deleting a poster cascades and revokes the creation points', async () => {
    const before = await points(john.user.id);
    assert.equal((await call('DELETE', `/api/posters/${posterId}`, { cookie: john.cookie })).status, 204);
    assert.equal(await prisma.sighting.count({ where: { posterId } }), 0);
    assert.equal(await points(john.user.id), before - 10);
  });
});

describe('undoing a verified sighting', () => {
  const HOUR = 3_600_000;
  const createPoster = async (status: string, lastSeenAt: Date) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries({
      targetName: 'Undo Target',
      alias: `The Undoer ${status}`,
      description: 'Keeps pressing ctrl+z.',
      lastSeenLocation: 'Origin',
      lastSeenAt: lastSeenAt.toISOString(),
      reason: 'Undid the quarterly report.',
      bounty: '100',
      threatLevel: 'SUSPICIOUS',
      status,
    }))
      fd.append(k, v);
    const r = await call('POST', '/api/posters', { cookie: john.cookie, form: fd });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.poster.id as number;
  };
  const verifiedSighting = async (posterId: number, location: string, seenAt: Date) => {
    const fd = new FormData();
    fd.append('posterId', String(posterId));
    fd.append('location', location);
    fd.append('description', 'Seen undoing things.');
    fd.append('seenAt', seenAt.toISOString());
    const r = await call('POST', '/api/sightings', { cookie: mei.cookie, form: fd });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    const v = await call('POST', `/api/sightings/${r.body.sighting.id}/review`, { cookie: admin.cookie, json: { status: 'VERIFIED' } });
    assert.equal(v.status, 200);
    return r.body.sighting.id as number;
  };
  const review = (id: number, status: string) =>
    call('POST', `/api/sightings/${id}/review`, { cookie: admin.cookie, json: { status } });
  const captureInfo = (posterId: number) =>
    prisma.bountyTransaction.count({ where: { userId: mei.user.id, reason: 'CAPTURE_INFO', referenceId: posterId } });

  test('the capture bounty is kept while the reporter has another verified sighting of the poster', async () => {
    const posterId = await createPoster('WANTED', new Date(Date.now() - 48 * HOUR));
    const a = await verifiedSighting(posterId, 'Loc A', new Date(Date.now() - 24 * HOUR));
    const b = await verifiedSighting(posterId, 'Loc B', new Date(Date.now() - HOUR));
    const fd = new FormData();
    fd.append('status', 'CAPTURED');
    await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(await captureInfo(posterId), 1);

    await review(a, 'REJECTED');
    assert.equal(await captureInfo(posterId), 1);
    await review(b, 'PENDING');
    assert.equal(await captureInfo(posterId), 0);
  });

  test('un-verifying rolls back last-seen details and LOCATED to MISSING', async () => {
    const origin = new Date(Date.now() - 48 * HOUR);
    const atA = new Date(Date.now() - 24 * HOUR);
    const atB = new Date(Date.now() - HOUR);
    const posterId = await createPoster('MISSING', origin);
    const a = await verifiedSighting(posterId, 'Loc A', atA);
    const b = await verifiedSighting(posterId, 'Loc B', atB);
    const get = () => prisma.wantedPoster.findUniqueOrThrow({ where: { id: posterId } });

    let p = await get();
    assert.equal(p.status, 'LOCATED');
    assert.equal(p.lastSeenLocation, 'Loc B');

    await review(b, 'PENDING');
    p = await get();
    assert.equal(p.lastSeenLocation, 'Loc A');
    assert.equal(p.lastSeenAt.getTime(), atA.getTime());
    assert.equal(p.status, 'LOCATED');

    await review(a, 'REJECTED');
    p = await get();
    assert.equal(p.lastSeenLocation, 'Origin');
    assert.equal(p.lastSeenAt.getTime(), origin.getTime());
    assert.equal(p.status, 'MISSING');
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

  test('un-solving revokes the 100 and clears solvedAt, so a case never pays two investigators', async () => {
    const poster = await prisma.wantedPoster.findFirstOrThrow();
    const created = await call('POST', '/api/investigations', {
      cookie: john.cookie,
      json: { title: 'Two detectives', posterId: poster.id, investigatorId: john.user.id, description: 'Testing' },
    });
    const id = created.body.investigation.id;
    const johnBefore = await points(john.user.id);
    const meiBefore = await points(mei.user.id);

    const solved = await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'SOLVED' } });
    assert.ok(solved.body.investigation.solvedAt);
    assert.equal(await points(john.user.id), johnBefore + 100);

    const reopened = await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'UNDER_INVESTIGATION' } });
    assert.equal(reopened.status, 200);
    assert.equal(reopened.body.investigation.solvedAt, null);
    assert.equal(await points(john.user.id), johnBefore);

    // Reassigned and re-solved: only the new investigator is paid.
    const resolved = await call('PATCH', `/api/investigations/${id}`, {
      cookie: john.cookie,
      json: { investigatorId: mei.user.id, status: 'SOLVED' },
    });
    assert.equal(resolved.status, 200);
    assert.equal(await points(john.user.id), johnBefore);
    assert.equal(await points(mei.user.id), meiBefore + 100);
    assert.equal(await prisma.bountyTransaction.count({ where: { reason: 'INVESTIGATION_SOLVED', referenceId: id } }), 1);

    await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { status: 'CLOSED' } });
    assert.equal(await points(mei.user.id), meiBefore);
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
