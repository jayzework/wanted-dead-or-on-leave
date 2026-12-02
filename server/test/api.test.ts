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
import { resolveSeedPassword } from '../prisma/seed-guard.js';

const PASSWORD = process.env.SEED_PASSWORD!; // set by test/run.mjs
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
  return { cookie, user: r.body.user as { id: number; mustChangePassword?: boolean } };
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

  test('seeded accounts must change their password, and changing it clears the flag', async () => {
    const raj = await login('raj');
    assert.equal(raj.user.mustChangePassword, true);
    assert.equal((await call('GET', '/api/auth/me', { cookie: raj.cookie })).body.user.mustChangePassword, true);

    const same = await call('POST', '/api/users/me/password', {
      cookie: raj.cookie,
      json: { currentPassword: PASSWORD, newPassword: PASSWORD },
    });
    assert.equal(same.status, 400);

    const changed = await call('POST', '/api/users/me/password', {
      cookie: raj.cookie,
      json: { currentPassword: PASSWORD, newPassword: 'Fresh-badge-42' },
    });
    assert.equal(changed.status, 200);
    assert.equal((await call('GET', '/api/auth/me', { cookie: raj.cookie })).body.user.mustChangePassword, false);
    assert.equal((await login('raj', 'Fresh-badge-42')).user.mustChangePassword, false);
  });
});

describe('seed guard', () => {
  const ok = 'Seed-pass-123';
  test('refuses production unless explicitly forced', () => {
    assert.throws(() => resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: ok }), /production/);
    assert.equal(resolveSeedPassword({ NODE_ENV: 'production', SEED_PASSWORD: ok, SEED_ALLOW_PRODUCTION: 'true' }), ok);
  });

  test('requires a non-default SEED_PASSWORD that meets the password policy', () => {
    assert.throws(() => resolveSeedPassword({ NODE_ENV: 'development' }), /SEED_PASSWORD is not set/);
    assert.throws(() => resolveSeedPassword({ SEED_PASSWORD: 'short1' }), /at least 8/);
    assert.throws(() => resolveSeedPassword({ SEED_PASSWORD: 'Howdy123!' }), /publicly documented/);
    assert.equal(resolveSeedPassword({ NODE_ENV: 'test', SEED_PASSWORD: ok }), ok);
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
    assert.deepEqual(r.body.details.targetName, ['Target name is required']);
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
    const img = await fetch(base + r.body.poster.photoUrl, { headers: { cookie: mei.cookie } });
    assert.equal(img.status, 200);
    assert.equal(img.headers.get('x-content-type-options'), 'nosniff');
    assert.match(img.headers.get('cache-control') ?? '', /\bprivate\b/);
    assert.doesNotMatch(img.headers.get('cache-control') ?? '', /\bpublic\b/);
  });

  test('uploaded images require an active session', async () => {
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const fd = new FormData();
    fd.append('photo', new Blob([png], { type: 'image/png' }), 'dot.png');
    const r = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(r.status, 200);
    const url = base + r.body.poster.photoUrl;
    assert.equal((await fetch(url)).status, 401);
    assert.equal((await fetch(url, { headers: { cookie: 'wanted_session=forged.token.value' } })).status, 401);
    assert.equal((await fetch(url, { headers: { cookie: john.cookie } })).status, 200);
  });

  test('EXIF/XMP/text metadata is stripped from uploads, orientation is kept', async () => {
    // A JPEG with an EXIF block (Orientation=6 plus a "GPS" marker string), an XMP block and a comment.
    const tiff = Buffer.alloc(26 + 16);
    tiff.write('II', 0, 'latin1');
    tiff.writeUInt16LE(42, 2);
    tiff.writeUInt32LE(8, 4);
    tiff.writeUInt16LE(1, 8);
    tiff.writeUInt16LE(0x0112, 10);
    tiff.writeUInt16LE(3, 12);
    tiff.writeUInt32LE(1, 14);
    tiff.writeUInt16LE(6, 18);
    tiff.writeUInt32LE(0, 22);
    tiff.write('SECRET-GPS-51.5N', 26, 'latin1');
    const seg = (marker: number, payload: Buffer) => {
      const h = Buffer.from([0xff, marker, 0, 0]);
      h.writeUInt16BE(payload.length + 2, 2);
      return Buffer.concat([h, payload]);
    };
    const jpeg = Buffer.concat([
      Buffer.from([0xff, 0xd8]),
      seg(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
      seg(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff])),
      seg(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>SECRET-XMP</x:xmpmeta>', 'latin1')),
      seg(0xfe, Buffer.from('SECRET-COMMENT', 'latin1')),
      seg(0xdb, Buffer.alloc(65)),
      seg(0xda, Buffer.from([1, 1, 0, 0, 0x3f, 0])),
      Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9]),
    ]);
    const fd = new FormData();
    fd.append('photo', new Blob([jpeg], { type: 'image/jpeg' }), 'phone.jpg');
    const r = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(r.status, 200);
    const served = Buffer.from(await (await fetch(base + r.body.poster.photoUrl, { headers: { cookie: john.cookie } })).arrayBuffer());
    const text = served.toString('latin1');
    assert.ok(!text.includes('SECRET'), 'metadata should be removed');
    assert.ok(text.includes('JFIF'), 'JFIF header is kept');
    assert.ok(text.includes('Exif\0\0'), 'a minimal EXIF block carries the orientation');
    assert.ok(served.subarray(-7).equals(Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56, 0xff, 0xd9])), 'image data untouched');
    const exifAt = served.indexOf('Exif\0\0', 0, 'latin1');
    assert.equal(served.readUInt16BE(exifAt + 6 + 18), 6, 'orientation preserved');

    // A PNG with a tEXt chunk.
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    );
    const textData = Buffer.from('Comment\0SECRET-PNG', 'latin1');
    const chunk = Buffer.alloc(12 + textData.length);
    chunk.writeUInt32BE(textData.length, 0);
    chunk.write('tEXt', 4, 'latin1');
    textData.copy(chunk, 8);
    const withText = Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
    const fd2 = new FormData();
    fd2.append('photo', new Blob([withText], { type: 'image/png' }), 'dot.png');
    const r2 = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd2 });
    assert.equal(r2.status, 200);
    const served2 = Buffer.from(await (await fetch(base + r2.body.poster.photoUrl, { headers: { cookie: john.cookie } })).arrayBuffer());
    assert.ok(served2.equals(png), 'PNG text chunk removed, image otherwise identical');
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

  test('a partial poster update does not reset status to its default', async () => {
    const fd = new FormData();
    fd.append('reason', 'Eight staplers missing.');
    const r = await call('PATCH', `/api/posters/${posterId}`, { cookie: john.cookie, form: fd });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal((await prisma.wantedPoster.findUniqueOrThrow({ where: { id: posterId } })).status, 'CAPTURED');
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

    // a partial update must not reset status to the create-time default
    await call('PATCH', `/api/investigations/${id}`, { cookie: john.cookie, json: { title: 'Renamed case' } });
    assert.equal((await prisma.investigation.findUniqueOrThrow({ where: { id } })).status, 'SOLVED');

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
