# ⭐ Wanted: Dead or On Leave

A light-hearted, **entirely fictional** wanted-poster system for a group of about 10 friends or colleagues. Members can:
- nail up wanted posters for whoever keeps dodging the "quick meeting"
- report sightings
- open investigations
- earn bounty points and climb the leaderboard

It looks like a Wild West sheriff's office crossed with a detective's evidence board, built on a modern dashboard.

> All characters, accusations and threat levels are jokes. No deputies were harmed.

## Demo

[![Demo: log in, dashboard, wanted posters, and the sheriff verifying a sighting for +20 bounty points](docs/media/preview.gif)](docs/media/demo.mp4)

▶ **[Watch the full 90-second demo (MP4)](docs/media/demo.mp4)**. A member reports a sighting, the sheriff verifies it, the bounty lands on the leaderboard, and a note is added to an investigation.

**Stack:**
- React 19 + TypeScript + Tailwind CSS 4 (Vite)
- Node.js + Express 5 (TypeScript)
- PostgreSQL 16 + Prisma
- bcrypt password hashing
- JWT in an httpOnly cookie
- REST API

---

## Quick start

**Prerequisites:** Node.js 20+ and Docker (for PostgreSQL). If you already run Postgres yourself, skip `db:up` and point `DATABASE_URL` at your server.

```bash
# 1. Install all dependencies (root, server, client)
npm run setup

# 2. Configure the server
cp server/.env.example server/.env
#    then set JWT_SECRET to a long random value:
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# 3. Start PostgreSQL (docker compose, port 5433)
npm run db:up

# 4. Create the schema and load the demo data
npm run db:migrate
npm run db:seed

# 5. Run the API (:4000) and the web app (:5173) together
npm run dev
```

Open **http://localhost:5173** and sign in.

| Role | Username | Password |
|---|---|---|
| Admin (Sheriff) | `sheriff` or `marshal` | `Howdy123!` |
| Member (Deputy) | `john`, `priya`, `tomas`, `mei`, `olu`, `bea`, `raj`, `sven` | `Howdy123!` |

You can sign in with either the username or the email (`<username>@wanted.example`). The seed password comes from `SEED_PASSWORD` in `server/.env`. **Change these passwords before sharing the app with real people.**

> ⚠️ `npm run db:seed` **wipes and re-creates** all data. Run it only on a fresh or demo database.

### Useful scripts (from the project root)

| Script | What it does |
|---|---|
| `npm run dev` | API with hot reload + Vite dev server |
| `npm test` | API integration tests against a separate `<db>_test` database |
| `npm run typecheck` | TypeScript checks for server and client |
| `npm run build` | Compile the server to `server/dist` and the client to `client/dist` |
| `npm start` | Production mode: one Express process serves the API **and** the built client on :4000 |
| `npm run db:up` / `db:down` | Start or stop the Postgres container |

During development, run `npm --prefix server run db:migrate -- --name <change>` to create a new Prisma migration after editing `schema.prisma`.

---

## Features

| Module | Highlights |
|---|---|
| **Dashboard** | KPI cards, Most Wanted spotlight, top-5 bounty board, 14-day sightings chart, posters-by-status chart, latest sightings, activity feed, newest posters |
| **Wanted Posters** | Grid of aged-paper posters (tilt, nail, CAPTURED stamps). Search, filter by status or threat level, sort, "my posters", pagination. Full CRUD with photo upload and a detail page with quick status changes |
| **Sightings** | Report with an optional photo. Status tabs with counts, search. Admins verify or reject (with a note); reporters edit or delete while the sighting is pending |
| **Investigations** | Kanban board (Open → Under Investigation → Solved → Closed), case pages with a notes and evidence thread, progress stepper, assignment |
| **Bounty** | Ledger-based points (+10 / +20 / +50 / +100), never paid twice, revoked if the underlying record is undone |
| **Leaderboard** | All-time or monthly, podium, rank table with sightings, solved cases and captures, fun titles (Sheriff Supreme, Master Detective…), achievement badges |
| **Registration** | No public sign-up, as the brief specifies. Admins register people at **Register User** (`/users/new`), choosing their role and initial password; new users can change it from My Profile |
| **Users** | Admins edit, change roles, reset passwords, deactivate or reactivate users, and view each user's activity |
| **Activity log** | Chronological log of every action, grouped by day and filterable by type and person |
| **My Profile** | Stats, rank, achievements, bounty history, activity history, avatar upload, password change |

Every page has loading, empty and error states. Saves show success and error toasts, and destructive actions ask for confirmation. The layout is responsive, with a sidebar on desktop and a drawer on mobile, and respects `prefers-reduced-motion`.

---

## Architecture

```
proj3/
├── docker-compose.yml        Postgres 16 for local dev
├── docs/API.md               REST API reference
├── server/                   Express + Prisma API
│   ├── prisma/
│   │   ├── schema.prisma     Data model
│   │   ├── migrations/       SQL migrations (Prisma Migrate)
│   │   └── seed.ts           Demo data
│   ├── src/
│   │   ├── app.ts            Middleware stack and route mounting
│   │   ├── config.ts         Env parsing (fails fast on a weak JWT secret)
│   │   ├── middleware/       auth (JWT + RBAC), upload (multer + magic bytes), errors
│   │   ├── services/         bounty ledger, achievements, stats/titles, activity log
│   │   └── routes/           auth, users, posters, sightings, investigations, leaderboard, dashboard, activity
│   └── test/                 node:test integration suite (22 tests)
└── client/                   React SPA
    └── src/
        ├── api/              typed fetch client + shared types
        ├── context/          AuthContext, UiContext (toasts + confirm dialog)
        ├── components/       Layout, PosterCard, Modal, forms, badges, ActivityFeed…
        └── pages/            one file per screen
```

Route handlers stay thin. Side effects that must happen together run inside a single DB transaction and go through shared services. For example, verifying a sighting, writing the activity log, paying the bounty, unlocking achievements and moving the poster's last-seen details forward all commit or fail as one unit.

### Data model

```
User ─┬─< WantedPoster (createdBy)  >─┬─< Sighting (poster, cascade) >── User (reporter / reviewer)
      │      └── User? (targetUser)   └─< Investigation (cascade) ─< InvestigationNote (cascade)
      ├─< BountyTransaction   unique(userId, reason, referenceId)
      ├─< UserAchievement >── Achievement
      └─< ActivityLog (actor, set null)
```

- **Users are never hard-deleted.** They are deactivated, which keeps history intact. Their authored records use `onDelete: Restrict`.
- **Deleting a poster** cascades to its sightings, investigations and notes. Its creation points are revoked, so posters can't be farmed for points.
- **Points are not stored on the user.** Totals and leaderboard counts are aggregated from the `BountyTransaction` ledger, so they can't drift.
- **Indexes** cover the filters used: status columns, foreign keys, `createdAt` / `updatedAt`, `bounty`, and `(actorId, createdAt)` on the activity log.

### Security

- Passwords are hashed with bcrypt (cost 12). Login takes similar time whether or not the user exists.
- The session JWT (HS256) lives in an httpOnly, SameSite=Lax cookie, with `Secure` set in production. The server refuses to start with a weak `JWT_SECRET`.
- Sessions can be revoked: each JWT carries the user's `tokenVersion`, checked on every request. Logging out signs the user out everywhere. Changing a password signs out all other sessions. An admin password reset or deactivation ends all of that user's sessions. The token lifetime is still `JWT_EXPIRES_IN` (default 7 days), so keep it short if you need stolen-cookie exposure to be time-limited too.
- Logins are rate-limited per IP and per account. After 5 consecutive failures an account is locked for 30s, doubling up to 15 minutes. The per-account counter is in memory, so it is per process and resets on restart.
- Every protected endpoint checks permissions on the server (role, ownership, assignment). The UI only hides actions as a convenience.
- Request bodies and queries are validated with zod. Database access goes only through Prisma's parameterised queries, which prevents SQL injection.
- Uploads are limited to an image MIME whitelist, verified by magic bytes, capped in size, and saved under random filenames. Files are served with `nosniff` and a locked-down CSP, and failed requests clean up their upload.
- `helmet` security headers, CORS limited to `CLIENT_ORIGIN`, and rate limiting on login and the API as a whole.
- Guard rails: admins can't verify their own sightings, demote or deactivate themselves, or remove the last active admin.

### Testing

`npm test` creates and migrates a separate `<db>_test` database, seeds it, and runs integration tests against the real Express app and Postgres. The tests cover:
- auth and cookie flags
- role-based access control
- validation
- upload magic-byte rejection
- point awards, de-duplication and revocation
- deactivation lock-out
- session revocation (logout, password change, admin reset)
- leaderboard consistency
- login rate limiting and per-account lockout

---

## Environment variables (`server/.env`)

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | — | PostgreSQL connection string |
| `JWT_SECRET` | — | Session signing key (32+ random chars, required) |
| `JWT_EXPIRES_IN` | `7d` | Session lifetime |
| `PORT` | `4000` | API port |
| `CLIENT_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `NODE_ENV` | `development` | `production` enables Secure cookies and serves `client/dist` |
| `MAX_UPLOAD_MB` | `3` | Upload size limit |
| `SEED_PASSWORD` | `Howdy123!` | Password for the seeded demo users |
