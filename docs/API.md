# API Reference — Wanted: Dead or On Leave

Base URL: `/api` (the Vite dev server proxies `/api` and `/uploads` to `http://localhost:4000`).

- **Auth**: a signed JWT in an `httpOnly`, `SameSite=Lax` cookie named `wanted_session`, set by `POST /auth/login`. Only the cookie is accepted (there is no `Authorization: Bearer` header). Every request re-loads the user, so deactivation and role changes apply immediately. The token carries the user's session version; logout, a password change, and an admin password reset or deactivation bump it, which revokes every existing session for that user.
- **Bodies**: JSON, except endpoints that accept a photo, which take `multipart/form-data`.
- **Errors**: `{ "error": "message", "details"?: { field: ["msg"] } }` with `400` validation, `401` not authenticated, `403` forbidden, `404` not found, `409` conflict (duplicate), `429` rate-limited, `500` server error.
- **Paginated lists** return `{ items, total, page, pageSize, totalPages }` and accept `page` (default 1) and `pageSize` (max 100).
- **Rate limits**: 10 failed logins per 15 minutes per IP; 600 API requests per minute per IP. Per account, 5 consecutive failed logins lock that account for 30 seconds, doubling with each further failure up to 15 minutes (`429` with `Retry-After`, even for the right password). A successful login resets the count. This counter is in memory, so it resets when the server restarts.

Legend: 🔓 public · 👤 any signed-in user · ⭐ admin only

---

## Auth

| Method | Path | Access | Description |
|---|---|---|---|
| POST | `/auth/login` | 🔓 | `{ identifier, password }` where `identifier` is a username or email. Sets the session cookie and returns `{ user }`. |
| POST | `/auth/logout` | 🔓 | Revokes all of the user's sessions (every device) and clears the session cookie. |
| GET | `/auth/me` | 👤 | The current user. |

Registration is admin-only: see `POST /users`.

## Dashboard

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/dashboard` | 👤 | `stats` (totals), `mostWanted`, `topWanted` (top 5 active posters by bounty), `latestSightings`, `recentPosters`, `statusBreakdown`, `sightingsTrend` (14 days), `recentActivity`. |

## Wanted posters

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/posters` | 👤 | List. Query: `search`, `status`, `threatLevel`, `createdBy`, `sort` (`newest` \| `oldest` \| `bounty` \| `lastSeen`), pagination. |
| GET | `/posters/options` | 👤 | Lightweight `{ id, alias, targetName, status }` list for dropdowns. |
| GET | `/posters/:id` | 👤 | Detail, with the latest 20 sightings and all investigations. |
| POST | `/posters` | 👤 | **multipart**: `targetName`, `alias`, `description`, `lastSeenLocation`, `lastSeenAt` (ISO), `reason`, `bounty` (1–1,000,000), `threatLevel`, `status?`, `targetUserId?`, `photo?`. **Awards the creator 10 pts.** |
| PATCH | `/posters/:id` | creator or ⭐ | **multipart**: any of the fields above, plus `removePhoto=true`. Setting `status=CAPTURED` **awards 50 pts** to every user with a verified sighting of this poster. |
| DELETE | `/posters/:id` | creator or ⭐ | Deletes the poster and cascades to its sightings and investigations. **Revokes the creator's 10 pts.** |

Enums: `status` is one of `WANTED`, `MISSING`, `LOCATED`, `CAPTURED`, `CASE_CLOSED`. `threatLevel` is one of `MILDLY_ANNOYING`, `SUSPICIOUS`, `EXTREMELY_SUSPICIOUS`, `DANGEROUSLY_CHARMING`, `PUBLIC_MENACE`.

## Sightings

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/sightings` | 👤 | List. Query: `status`, `posterId`, `reporterId`, `search`, pagination. Also returns `statusCounts`. |
| GET | `/sightings/:id` | 👤 | Detail. |
| POST | `/sightings` | 👤 | **multipart**: `posterId`, `location`, `seenAt` (ISO, not in the future), `description`, `photo?`. Refused if the poster is `CASE_CLOSED`. |
| PATCH | `/sightings/:id` | reporter while `PENDING`, or ⭐ | **multipart**: `location`, `seenAt`, `description`, `photo`, `removePhoto`. |
| POST | `/sightings/:id/review` | ⭐ | `{ status: PENDING\|VERIFIED\|REJECTED, note? }`. `VERIFIED` **awards the reporter 20 pts** and moves the poster's last-seen details forward if this sighting is newer. Moving away from `VERIFIED` revokes the points. Admins cannot verify their own sightings. |
| DELETE | `/sightings/:id` | reporter while `PENDING`, or ⭐ | Revokes the points if the sighting was verified. |

## Investigations

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/investigations` | 👤 | List. Query: `status`, `posterId`, `investigatorId`, `search`, pagination. |
| GET | `/investigations/:id` | 👤 | Detail with notes, plus `canManage` for the current user. |
| POST | `/investigations` | 👤 | `{ title, posterId, investigatorId?, description, evidence?, status? }` (cannot start as `SOLVED`). |
| PATCH | `/investigations/:id` | investigator, creator or ⭐ | Any field above. Reassigning `investigatorId` is limited to the creator or an admin. Moving to `SOLVED` **awards the investigator 100 pts**; whoever solves an unassigned case becomes its investigator. |
| DELETE | `/investigations/:id` | creator or ⭐ | Deletes the case and its notes. |
| POST | `/investigations/:id/notes` | 👤 | `{ content, isEvidence? }`. Not allowed on `CLOSED` cases. |
| DELETE | `/investigations/:id/notes/:noteId` | author or ⭐ | Deletes a note. |

`status` is one of `OPEN`, `UNDER_INVESTIGATION`, `SOLVED`, `CLOSED`.

## Bounty, leaderboard and achievements

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/leaderboard` | 👤 | Query: `period=all\|month`, `month=YYYY-MM`. Rows contain `rank`, `user`, `points`, `verifiedSightings`, `solvedInvestigations`, `captures`, `postersCreated`, `title`, `achievements`. Also returns the point `rules`. |
| GET | `/bounty/transactions` | self or ⭐ | Ledger entries. Query: `userId?`, pagination. |
| GET | `/achievements` | 👤 | The achievement catalog with unlock counts. |

**Point rules**: poster created +10, sighting verified +20, information leading to a capture +50, investigation solved +100.

**No duplicate awards**: the `BountyTransaction` table has a unique key on `(userId, reason, referenceId)`, and awards are inserted with `ON CONFLICT DO NOTHING`. Repeated or concurrent calls can never pay the same achievement twice.

## Users

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/users` | ⭐ | List with points. Query: `search`, `role`, `active=true\|false`, pagination. |
| POST | `/users` | ⭐ | Create a user: `{ username, email, displayName, password, role?, bio? }`. Passwords need at least 8 characters, including a letter and a number. |
| PATCH | `/users/:id` | ⭐ | `{ username?, email?, displayName?, role?, isActive?, bio?, password? }`. Admins can't demote or deactivate themselves, and at least one active admin must remain. Setting `password` or `isActive: false` revokes the user's existing sessions (an admin resetting their own password gets a fresh cookie). |
| GET | `/users/directory` | 👤 | Active users `{ id, username, displayName, avatarUrl, role }` for pickers. |
| GET | `/users/:id` | self or ⭐ | Profile: `user`, `stats` (with `rank`), `achievements`, `transactions` (latest 50). |
| GET | `/users/:id/activity` | self or ⭐ | That user's activity history, paginated. |
| PATCH | `/users/me` | 👤 | **multipart**: `displayName?`, `email?`, `bio?`, `avatar?`. |
| POST | `/users/me/password` | 👤 | `{ currentPassword, newPassword }`. Signs out all other sessions and sets a fresh session cookie for this one. |

## Activity log

| Method | Path | Access | Description |
|---|---|---|---|
| GET | `/activity` | 👤 | Newest first. Query: `entityType` (`USER`, `POSTER`, `SIGHTING`, `INVESTIGATION`, `BOUNTY`, `ACHIEVEMENT`), `actorId`, `hideLogins` (default `true`), pagination (default 25). |

## Uploads

`GET /uploads/<uuid>.<ext>` serves uploaded images. Upload rules:
- Allowed types: JPEG, PNG, WEBP and GIF only, checked against both the MIME type and the file's magic bytes.
- Maximum size is `MAX_UPLOAD_MB` (default 3 MB).
- Stored filenames are random UUIDs.
- Images are served with `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'`.

## Health

`GET /health` 🔓 returns `{ ok: true }`.
