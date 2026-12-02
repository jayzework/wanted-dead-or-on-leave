# Privacy notice

Wanted: Dead or On Leave is a joke app for a small group of friends or colleagues. This notice explains, in plain words, what it stores about you, who can see it, how long it is kept and how to get a copy or have it removed. It is a description of how the software behaves, not a legal document. Whoever runs your copy of the app (your "sheriff", i.e. an administrator) is responsible for it.

The same text is shown in the app at `/privacy` (no login needed).

## What is stored

- **Account details**: username, email address, display name, optional bio and profile photo, role, whether the account is active, when you last logged in, and a bcrypt hash of your password (never the password itself).
- **Things you create**: wanted posters (including the name, alias, description and photo of the "target"), sightings and their photos, investigations and case notes.
- **Bounty points and achievements** awarded to you.
- **Activity log**: a record of actions in the app (for example "X filed a poster", "X verified a sighting") and of every login. Entries include your display name in the message text.

The app does not use analytics, advertising or third-party trackers. The only cookie is the session cookie that keeps you logged in.

## Who can see it

- **Every logged-in user** can see posters, sightings, investigations, notes, the leaderboard, the shared activity feed and other users' display names and avatars.
- **Only you and administrators** can see your email address, profile page, bounty history and personal activity history (including logins).
- **Administrators** can also list all users with their emails, edit or deactivate accounts, and read the database directly.

## Posters about real people

Posters are fictional jokes, but they may name people you know, including people who never signed up. If you are named on a poster and want it taken down, ask an administrator: they (or the poster's creator) can delete it, which also removes its sightings, investigations and notes.

## How long it is kept

- **Activity log**: entries older than `ACTIVITY_RETENTION_DAYS` (default **180 days**) are deleted automatically when the server starts and once a day afterwards. Administrators can change this in `server/.env` (0 keeps entries forever).
- **Everything else** (account, posters, sightings, investigations, notes, points) is kept until it is deleted by its creator or an administrator, or until you delete your account.

## Getting a copy of your data

On **My Profile**, click **Download my data**. This calls `GET /api/users/me/export` and gives you a JSON file with your account details, the posters, sightings, investigations and notes you created, posters linked to your account, your bounty ledger, achievements and your activity-log entries.

## Deleting your account

On **My Profile**, click **Delete my account** and confirm with your password (`DELETE /api/users/me` with `{ "password": "..." }`).

Because posters, sightings and the bounty ledger are linked to the account that created them, the account row is **anonymised** rather than physically removed:

- your username, email, display name, bio and photo are replaced with placeholders (`deleted-<id>`, `Former Deputy`) and your profile photo file is deleted;
- your password is replaced with a random one and the account is deactivated, so nobody can log in as you;
- your own activity-log entries, and entries about your account, are deleted;
- posters that were linked to your account are unlinked;
- posters, sightings, investigations and notes you wrote **stay**, credited to "Former Deputy", and your points stay on the ledger so other people's totals still add up.

If you also want content you created removed, delete it yourself before deleting your account (or ask an administrator). Your name may still appear inside text other people wrote, such as a poster's description or an older activity message written by another user's action; ask an administrator to edit or remove those.

The last remaining administrator cannot delete their own account; promote someone else first.

## Admin procedure

If someone asks an administrator for their data or for deletion (for example because they can't log in any more):

1. **Export**: ask them to log in and use **Download my data** (reset their password from the Users page first if needed). If that isn't possible, look up the same records for their user id with `npx prisma studio` in `server/`.
2. **Delete content**: delete posters or sightings they ask about from the app (admins can delete any poster).
3. **Delete the account**: the simplest route is to reset their password from the Users page, have them log in and use **Delete my account**. Otherwise, apply the same anonymisation by hand in `prisma studio`: set `username` to `deleted-<id>`, `email` to `deleted-<id>@deleted.invalid`, `displayName` to `Former Deputy`, clear `bio`, `avatarUrl` and `lastLoginAt`, set `isActive` to false, set a random password, unlink posters (`targetUserId` = null) and delete their `ActivityLog` rows.
4. **Posters naming a non-user**: delete the poster from its detail page.

Database backups, if you keep any, will still contain the old data until they expire.
