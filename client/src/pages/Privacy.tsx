import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="heading-western text-lg">{title}</h2>
      <div className="space-y-2 text-sm leading-relaxed text-ink-soft [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink">{children}</div>
    </section>
  );
}

/** Public privacy notice (no login required). Keep in sync with docs/PRIVACY.md. */
export function PrivacyPage() {
  const { user } = useAuth();
  return (
    <div className="flex min-h-screen justify-center px-4 py-10">
      <article className="card w-full max-w-3xl space-y-6 p-6 sm:p-10">
        <header>
          <h1 className="heading-western text-3xl">Privacy notice</h1>
          <p className="mt-2 text-sm text-ink-soft">
            Wanted: Dead or On Leave is a joke app for a small group of friends or colleagues. This page explains in plain words what it stores
            about you, who can see it, how long it is kept, and how to get a copy or have it removed. It describes how the software behaves; it
            is not a legal document. The administrators (“sheriffs”) of this copy of the app are responsible for it.
          </p>
        </header>

        <Section title="What is stored">
          <ul>
            <li>
              <strong>Account details:</strong> username, email, display name, optional bio and profile photo, role, whether the account is
              active, last login time, and a hash of your password (never the password itself).
            </li>
            <li>
              <strong>Things you create:</strong> wanted posters (including the target’s name, description and photo), sightings, investigations
              and case notes.
            </li>
            <li>
              <strong>Bounty points and achievements</strong> awarded to you.
            </li>
            <li>
              <strong>Activity log:</strong> a record of actions in the app and of every login, with your display name in the message.
            </li>
          </ul>
          <p>No analytics, ads or third-party trackers. The only cookie is the session cookie that keeps you logged in.</p>
        </Section>

        <Section title="Who can see it">
          <ul>
            <li>
              <strong>Every logged-in user</strong> sees posters, sightings, investigations, notes, the leaderboard, the shared activity feed,
              and other users’ display names and avatars.
            </li>
            <li>
              <strong>Only you and administrators</strong> see your email, profile, bounty history and personal activity history (including
              logins).
            </li>
            <li>
              <strong>Administrators</strong> can also list all users with their emails, edit or deactivate accounts, and read the database.
            </li>
          </ul>
        </Section>

        <Section title="Posters about real people">
          <p>
            Posters are fictional jokes, but they may name real people, including people who never signed up. If you are named on a poster and
            want it taken down, ask an administrator: they can delete it, along with its sightings, investigations and notes.
          </p>
        </Section>

        <Section title="How long it is kept">
          <ul>
            <li>
              <strong>Activity log:</strong> entries are deleted automatically after the retention period set by the administrator (180 days by
              default).
            </li>
            <li>
              <strong>Everything else</strong> is kept until its creator or an administrator deletes it, or until you delete your account.
            </li>
          </ul>
        </Section>

        <Section title="Getting a copy of your data">
          <p>
            On <strong>My Profile</strong>, click <strong>Download my data</strong> to get a JSON file with your account details, the content
            you created, your points, achievements and activity.
          </p>
        </Section>

        <Section title="Deleting your account">
          <p>
            On <strong>My Profile</strong>, click <strong>Delete my account</strong> and confirm with your password. Because other records point
            at your account, it is <strong>anonymised</strong> rather than removed:
          </p>
          <ul>
            <li>your username, email, display name, bio and photo are replaced with placeholders (“Former Deputy”) and the account is locked;</li>
            <li>your own activity-log entries are deleted, and posters linked to your account are unlinked;</li>
            <li>
              posters, sightings, investigations and notes you wrote stay, credited to “Former Deputy”, and your points stay on the ledger. Delete
              any content you want gone first, or ask an administrator.
            </li>
          </ul>
          <p>
            Your name may still appear inside text other people wrote; ask an administrator to edit or remove it. If you can’t log in any more,
            an administrator can help with export or deletion.
          </p>
        </Section>

        <footer className="border-t border-dashed border-parchment-400 pt-4">
          <Link to={user ? '/' : '/login'} className="btn-primary">
            {user ? 'Back to the dashboard' : 'Back to sign in'}
          </Link>
        </footer>
      </article>
    </div>
  );
}
