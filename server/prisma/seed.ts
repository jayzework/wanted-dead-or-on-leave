/**
 * Seeds "Wanted: Dead or On Leave" with 10 fictional deputies and a town's
 * worth of fictional mischief. Everything here is a joke. Re-running wipes and
 * reseeds the database.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type BountyReason, type Prisma } from '@prisma/client';
import { ACHIEVEMENTS } from '../src/services/achievements.js';
import { statsForUsers } from '../src/services/stats.js';
import { POINTS } from '../src/services/bounty.js';
import { resolveSeedPassword } from './seed-guard.js';

let PASSWORD: string;
try {
  PASSWORD = resolveSeedPassword(process.env);
} catch (e) {
  console.error(`❌ ${(e as Error).message}`);
  process.exit(1);
}

const prisma = new PrismaClient();

const daysAgo = (d: number, hour = 10, minute = 0) => {
  const t = new Date();
  t.setDate(t.getDate() - d);
  t.setHours(hour, minute, 0, 0);
  return t;
};
const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

const USERS = [
  { username: 'sheriff', displayName: 'Dolores “Dee” Hartley', role: 'ADMIN', bio: 'Sheriff of the third floor. Has seen things in the break room no one should see.' },
  { username: 'marshal', displayName: 'Ken Okafor', role: 'ADMIN', bio: 'Deputy Marshal. Keeps the whiteboard markers under lock and key.' },
  { username: 'john', displayName: 'John Pemberton', role: 'MEMBER', bio: 'Definitely available for meetings. Probably.' },
  { username: 'priya', displayName: 'Priya Raman', role: 'MEMBER', bio: 'Thermostat enthusiast. Owns three cardigans for “summer”.' },
  { username: 'tomas', displayName: 'Tomás Herrera', role: 'MEMBER', bio: 'Claims all unlabeled food under frontier law.' },
  { username: 'mei', displayName: 'Mei Lin Zhou', role: 'MEMBER', bio: 'Has opinions about email etiquette. Has been the problem.' },
  { username: 'olu', displayName: 'Olu Adeyemi', role: 'MEMBER', bio: 'Out of office. Back soon. Ish.' },
  { username: 'bea', displayName: 'Beatrice “Bea” Collins', role: 'MEMBER', bio: 'Self-taught barista. The coffee machine disagrees.' },
  { username: 'raj', displayName: 'Raj Malhotra', role: 'MEMBER', bio: 'Running 5 minutes late. Since 2019.' },
  { username: 'sven', displayName: 'Sven Lindqvist', role: 'MEMBER', bio: 'Types at 140 wpm. Uses all of them.' },
] as const;

type U = (typeof USERS)[number]['username'];

async function main() {
  console.log('🧹 Clearing the old case files…');
  await prisma.$executeRawUnsafe(
    'TRUNCATE "ActivityLog","UserAchievement","Achievement","BountyTransaction","InvestigationNote","Investigation","Sighting","WantedPoster","User" RESTART IDENTITY CASCADE',
  );

  // ---------- Users ----------
  const hash = await bcrypt.hash(PASSWORD, 12);
  const u: Record<U, number> = {} as Record<U, number>;
  const names: Record<number, string> = {};
  for (const [i, x] of USERS.entries()) {
    const created = await prisma.user.create({
      data: {
        username: x.username,
        email: `${x.username}@wanted.example`,
        displayName: x.displayName,
        role: x.role,
        bio: x.bio,
        passwordHash: hash,
        mustChangePassword: true,
        createdAt: daysAgo(60 - i),
      },
    });
    u[x.username] = created.id;
    names[created.id] = created.displayName;
  }
  console.log(`🤠 Deputized ${USERS.length} users (password from SEED_PASSWORD; change required on first login)`);

  // ---------- Achievements catalog ----------
  for (const a of ACHIEVEMENTS) {
    await prisma.achievement.create({ data: { code: a.code, name: a.name, description: a.description, icon: a.icon } });
  }

  const logs: Prisma.ActivityLogCreateManyInput[] = [];
  const ledger: Prisma.BountyTransactionCreateManyInput[] = [];
  const log = (
    actorId: number,
    action: string,
    entityType: string,
    entityId: number,
    message: string,
    createdAt: Date,
  ) => logs.push({ actorId, action, entityType, entityId, message, createdAt });
  const award = (userId: number, reason: BountyReason, referenceId: number, description: string, createdAt: Date) => {
    ledger.push({ userId, reason, referenceId, description, points: POINTS[reason], createdAt });
    log(userId, 'BOUNTY_AWARDED', 'BOUNTY', referenceId, `${names[userId]} earned ${POINTS[reason]} bounty points — ${description}`, addMinutes(createdAt, 1));
  };

  // ---------- Wanted posters ----------
  const POSTERS = [
    {
      key: 'meeting', target: 'john', by: 'priya', created: 41,
      targetName: 'John Pemberton', alias: 'The Meeting Escaper',
      description: 'Medium height, wears noise-cancelling headphones as a disguise. Moves silently along corridor walls. Has been known to fake a “dodgy Wi-Fi connection” mid-sentence.',
      reason: 'Disappears whenever someone says “quick meeting”. Has evaded 37 consecutive stand-ups.',
      lastSeenLocation: 'Near the office pantry', bounty: 500, threatLevel: 'EXTREMELY_SUSPICIOUS', status: 'WANTED',
    },
    {
      key: 'lunch', target: 'tomas', by: 'bea', created: 38,
      targetName: 'Tomás Herrera', alias: 'The Lunchbox Bandit',
      description: 'Smells faintly of other people’s leftovers. Carries a fork at all times “just in case”. Approach with Tupperware held high.',
      reason: 'Three labelled yogurts, one birthday cake slice and a whole lasagne vanished from the shared fridge.',
      lastSeenLocation: 'Shared fridge, second shelf', bounty: 350, threatLevel: 'PUBLIC_MENACE', status: 'CAPTURED', captured: 9,
    },
    {
      key: 'late', target: 'raj', by: 'sheriff', created: 35,
      targetName: 'Raj Malhotra', alias: 'The Perpetual Lateness Criminal',
      description: 'Arrives holding an iced coffee, apologising profusely. Owns a watch, has never consulted it.',
      reason: 'Has not arrived on time since 2019. Blames “traffic” even on work-from-home days.',
      lastSeenLocation: 'Car park, level B2 (at 9:47am)', bounty: 275, threatLevel: 'SUSPICIOUS', status: 'WANTED',
    },
    {
      key: 'keyboard', target: 'sven', by: 'mei', created: 30,
      targetName: 'Sven Lindqvist', alias: 'The Keyboard Warrior',
      description: 'Mechanical keyboard audible from three desks away. Fingers move faster than the eye can follow. Considered verbose.',
      reason: 'Answered a yes/no question in #general with a 4,000-word essay including footnotes and a bibliography.',
      lastSeenLocation: 'Desk 14, behind two monitors', bounty: 300, threatLevel: 'EXTREMELY_SUSPICIOUS', status: 'WANTED',
    },
    {
      key: 'coffee', target: 'bea', by: 'olu', created: 26,
      targetName: 'Beatrice Collins', alias: 'The Coffee Machine Destroyer',
      description: 'Confident barista energy, zero barista training. Ignores every “DESCALE ME” warning light. Leaves the milk frother crusted.',
      reason: 'The espresso machine has been broken twice in one month. Suspect denies everything and was seen holding a spoon.',
      lastSeenLocation: 'Kitchen, by the smoking espresso machine', bounty: 450, threatLevel: 'PUBLIC_MENACE', status: 'LOCATED',
    },
    {
      key: 'leave', target: 'olu', by: 'marshal', created: 22,
      targetName: 'Olu Adeyemi', alias: 'The Professional Disappearing Act',
      description: 'Last confirmed on Slack 11 days ago with status “🌴”. Out-of-office reply simply says “gone fishing”. Charming, tanned, elusive.',
      reason: 'On “annual leave” for a suspiciously long time. HR cannot confirm or deny the existence of the leave request.',
      lastSeenLocation: 'Allegedly “by the lake”', bounty: 600, threatLevel: 'DANGEROUSLY_CHARMING', status: 'MISSING',
    },
    {
      key: 'replyall', target: 'mei', by: 'john', created: 19,
      targetName: 'Mei Lin Zhou', alias: 'The Reply-All Menace',
      description: 'Cannot be trusted near the “To:” field. Responds within seconds. Signature block longer than most emails.',
      reason: 'Replied-all “Thanks!” to the 400-person company newsletter, triggering a 2-hour reply-all storm.',
      lastSeenLocation: 'Inbox (all of them)', bounty: 250, threatLevel: 'MILDLY_ANNOYING', status: 'CASE_CLOSED', captured: 12,
    },
    {
      key: 'thermo', target: 'priya', by: 'tomas', created: 15,
      targetName: 'Priya Raman', alias: 'The Thermostat Tamperer',
      description: 'Wears a parka indoors yet insists it’s “a bit warm”. Fingerprints found on the thermostat dial every morning.',
      reason: 'The office is now 17°C. Penguins have been spotted in meeting room B.',
      lastSeenLocation: 'Hallway thermostat panel', bounty: 200, threatLevel: 'SUSPICIOUS', status: 'WANTED',
    },
    {
      key: 'whiteboard', target: 'marshal', by: 'priya', created: 12,
      targetName: 'Ken Okafor', alias: 'The Whiteboard Hoarder',
      description: 'Carries four dry-erase markers at all times, none of which work. Writes “DO NOT ERASE” in confident capitals.',
      reason: 'Has occupied every whiteboard in the building with a diagram from Q2 that nobody understands.',
      lastSeenLocation: 'Meeting room “Tumbleweed”', bounty: 180, threatLevel: 'MILDLY_ANNOYING', status: 'CAPTURED', captured: 3,
    },
    {
      key: 'calendar', target: 'sheriff', by: 'bea', created: 6,
      targetName: 'Dolores Hartley', alias: 'The Calendar Blocker',
      description: 'Calendar is a solid wall of “Focus Time 🎧” from 9 to 5. Somehow still in every meeting. Possibly two people.',
      reason: 'Blocked out the entire quarter, including weekends, as “Deep Work”.',
      lastSeenLocation: 'Outlook, hiding behind a recurring event', bounty: 220, threatLevel: 'DANGEROUSLY_CHARMING', status: 'WANTED',
    },
  ] as const;

  const p: Record<string, { id: number; alias: string; capturedAt: Date | null }> = {};
  for (const x of POSTERS) {
    const createdAt = daysAgo(x.created, 9, 15);
    const capturedAt = 'captured' in x ? daysAgo(x.captured, 16) : null;
    const poster = await prisma.wantedPoster.create({
      data: {
        targetName: x.targetName,
        alias: x.alias,
        description: x.description,
        reason: x.reason,
        lastSeenLocation: x.lastSeenLocation,
        lastSeenAt: daysAgo(x.created + 1, 13, 30),
        bounty: x.bounty,
        threatLevel: x.threatLevel,
        status: x.status,
        capturedAt,
        targetUserId: u[x.target],
        createdById: u[x.by],
        createdAt,
      },
    });
    p[x.key] = { id: poster.id, alias: poster.alias, capturedAt };
    log(u[x.by], 'POSTER_CREATED', 'POSTER', poster.id, `${names[u[x.by]]} nailed up a WANTED poster for “${x.alias}” (${x.targetName}) — ${x.bounty} pts bounty`, createdAt);
    award(u[x.by], 'POSTER_CREATED', poster.id, `created the wanted poster “${x.alias}”`, createdAt);
    if (capturedAt) {
      log(u.sheriff, 'POSTER_CAPTURED', 'POSTER', poster.id, `🚨 “${x.alias}” has been CAPTURED! Marked by ${names[u.sheriff]}`, capturedAt);
    }
  }
  console.log(`📜 Nailed up ${POSTERS.length} wanted posters`);

  // ---------- Sightings ----------
  type S = { poster: string; by: U; ago: number; hour: number; location: string; description: string; status: 'PENDING' | 'VERIFIED' | 'REJECTED'; note?: string };
  const SIGHTINGS: S[] = [
    { poster: 'meeting', by: 'tomas', ago: 13, hour: 10, location: 'Stairwell B, heading down', description: 'Calendar invite titled “quick sync” popped up. Target was gone in 4 seconds flat. Left a half-eaten muffin.', status: 'VERIFIED' },
    { poster: 'meeting', by: 'sven', ago: 9, hour: 14, location: 'Office pantry', description: 'Spotted pretending to read the dishwasher instructions during sprint planning.', status: 'VERIFIED' },
    { poster: 'meeting', by: 'raj', ago: 2, hour: 11, location: 'Rooftop terrace', description: 'Hiding behind a potted fern with a laptop. Status set to “In a meeting” (he was not).', status: 'PENDING' },
    { poster: 'lunch', by: 'priya', ago: 14, hour: 12, location: 'Shared fridge', description: 'Caught red-handed with a yogurt labelled “PRIYA — DO NOT TOUCH”. Claimed he thought it said “PRIYA — DO NOT, TOUCH”.', status: 'VERIFIED' },
    { poster: 'lunch', by: 'mei', ago: 11, hour: 12, location: 'Kitchen microwave queue', description: 'Microwaving a lasagne that matches the description of the missing lasagne exactly.', status: 'VERIFIED' },
    { poster: 'lunch', by: 'john', ago: 10, hour: 13, location: 'Car park', description: 'Eating cake in his car. Couldn’t confirm whose cake.', status: 'REJECTED', note: 'It was his own birthday cake. Happy birthday Tomás.' },
    { poster: 'late', by: 'sven', ago: 8, hour: 9, location: 'Front lobby', description: 'Arrived at 9:52 holding a 9:30 meeting agenda and an oat latte.', status: 'VERIFIED' },
    { poster: 'late', by: 'bea', ago: 4, hour: 10, location: 'Lift lobby', description: 'Pressed the lift button eleven times as if that would help.', status: 'PENDING' },
    { poster: 'keyboard', by: 'olu', ago: 12, hour: 15, location: '#general channel', description: 'Message preview read “To be fair, there are several considerations here (1/14)”.', status: 'VERIFIED' },
    { poster: 'keyboard', by: 'john', ago: 5, hour: 16, location: 'Desk 14', description: 'Clacking audible from reception. A visitor asked if there was construction.', status: 'VERIFIED' },
    { poster: 'keyboard', by: 'priya', ago: 1, hour: 15, location: 'Code review comments', description: 'Left 63 comments on a one-line PR. Comment 41 was a poem.', status: 'PENDING' },
    { poster: 'coffee', by: 'raj', ago: 7, hour: 8, location: 'Kitchen', description: 'Seen forcing the portafilter in sideways. Machine made a noise like a dying walrus.', status: 'VERIFIED' },
    { poster: 'coffee', by: 'tomas', ago: 3, hour: 8, location: 'Kitchen, espresso machine', description: 'Suspect descaling with orange juice. Witness requests anonymity.', status: 'VERIFIED' },
    { poster: 'leave', by: 'priya', ago: 6, hour: 18, location: 'Instagram story', description: 'Photo of a lake with the caption “living my best life”. Geotag removed. Professional.', status: 'VERIFIED' },
    { poster: 'leave', by: 'mei', ago: 2, hour: 7, location: 'Airport duty-free (allegedly)', description: 'A cousin of a friend saw someone “very Olu-shaped” buying sunscreen.', status: 'REJECTED', note: 'Hearsay. The sheriff requires photographic proof or at least a second cousin.' },
    { poster: 'leave', by: 'bea', ago: 0, hour: 9, location: 'Slack', description: 'Green dot appeared for 3 seconds at 6:14am. Then gone.', status: 'PENDING' },
    { poster: 'replyall', by: 'raj', ago: 20, hour: 11, location: 'Company-wide inbox', description: 'Sent “Thanks!” to all-staff@ at 11:02. Received 212 replies asking to be removed.', status: 'VERIFIED' },
    { poster: 'thermo', by: 'john', ago: 5, hour: 8, location: 'Hallway thermostat', description: 'Turned the dial to 16°C, looked both ways, then walked off whistling.', status: 'VERIFIED' },
    { poster: 'thermo', by: 'olu', ago: 1, hour: 10, location: 'Meeting room B', description: 'Wearing gloves indoors. Says she’s “warming up her hands for typing”.', status: 'PENDING' },
    { poster: 'whiteboard', by: 'mei', ago: 6, hour: 14, location: 'Meeting room “Tumbleweed”', description: 'Wrote “DO NOT ERASE” on a freshly cleaned whiteboard with nothing else on it.', status: 'VERIFIED' },
    { poster: 'calendar', by: 'tomas', ago: 1, hour: 12, location: 'Outlook calendar', description: 'Booked “Focus Time” over her own focus time.', status: 'PENDING' },
  ];

  let sightingCount = 0;
  for (const s of SIGHTINGS) {
    const poster = p[s.poster];
    const seenAt = daysAgo(s.ago, s.hour, 20);
    const createdAt = addMinutes(seenAt, 35);
    const reviewer = s.by === 'sheriff' ? u.marshal : s.ago % 2 ? u.sheriff : u.marshal;
    const reviewedAt = s.status === 'PENDING' ? null : addMinutes(createdAt, 180);
    const sighting = await prisma.sighting.create({
      data: {
        posterId: poster.id,
        reporterId: u[s.by],
        location: s.location,
        seenAt,
        description: s.description,
        status: s.status,
        reviewNote: s.note ?? null,
        reviewedById: reviewedAt ? reviewer : null,
        reviewedAt,
        createdAt,
      },
    });
    sightingCount++;
    log(u[s.by], 'SIGHTING_REPORTED', 'SIGHTING', sighting.id, `${names[u[s.by]]} reported a sighting of “${poster.alias}” at ${s.location}`, createdAt);
    if (s.status === 'VERIFIED' && reviewedAt) {
      log(reviewer, 'SIGHTING_VERIFIED', 'SIGHTING', sighting.id, `${names[reviewer]} verified ${names[u[s.by]]}’s sighting of “${poster.alias}”`, reviewedAt);
      award(u[s.by], 'SIGHTING_VERIFIED', sighting.id, `verified sighting of “${poster.alias}”`, reviewedAt);
    } else if (s.status === 'REJECTED' && reviewedAt) {
      log(reviewer, 'SIGHTING_REJECTED', 'SIGHTING', sighting.id, `${names[reviewer]} rejected ${names[u[s.by]]}’s sighting of “${poster.alias}”: ${s.note}`, reviewedAt);
    }
  }
  console.log(`👀 Logged ${sightingCount} sightings`);

  // Capture bounties: verified reporters on captured posters.
  for (const key of Object.keys(p)) {
    const poster = p[key];
    if (!poster.capturedAt) continue;
    const reporters = new Set(
      SIGHTINGS.filter((s) => s.poster === key && s.status === 'VERIFIED' && daysAgo(s.ago) <= poster.capturedAt!).map((s) => u[s.by]),
    );
    for (const r of reporters) {
      award(r, 'CAPTURE_INFO', poster.id, `information leading to the capture of “${poster.alias}”`, addMinutes(poster.capturedAt, 5));
    }
  }

  // ---------- Investigations ----------
  type I = {
    title: string; poster: string; investigator: U; by: U; ago: number; status: 'OPEN' | 'UNDER_INVESTIGATION' | 'SOLVED' | 'CLOSED'; solvedAgo?: number;
    description: string; evidence?: string; notes: { by: U; text: string; evidence?: boolean; ago: number }[];
  };
  const INVESTIGATIONS: I[] = [
    {
      title: 'Operation Pantry Stakeout', poster: 'meeting', investigator: 'priya', by: 'priya', ago: 12, status: 'UNDER_INVESTIGATION',
      description: 'Establish a pattern for the Meeting Escaper’s disappearances and identify his hideouts.',
      evidence: '• 37 missed stand-ups\n• 1 half-eaten blueberry muffin (stairwell B)\n• Calendar shows “Dentist” 4 times this month',
      notes: [
        { by: 'priya', text: 'Set up a fake “quick meeting” invite as bait. Subject vanished before the invite finished loading.', ago: 10 },
        { by: 'sven', text: 'Pantry CCTV (the fridge magnet shaped like an eye) shows him at 10:01 daily. Coincidence? I think not.', evidence: true, ago: 8 },
        { by: 'tomas', text: 'Recommend we schedule the meeting IN the pantry.', ago: 4 },
      ],
    },
    {
      title: 'The Great Yogurt Heist', poster: 'lunch', investigator: 'bea', by: 'bea', ago: 15, status: 'SOLVED', solvedAgo: 9,
      description: 'Recover the stolen dairy products and bring the Lunchbox Bandit to justice.',
      evidence: 'Fork with lasagne residue recovered from desk drawer.',
      notes: [
        { by: 'bea', text: 'Dusted the fridge for fingerprints. Mostly found yogurt.', ago: 13 },
        { by: 'mei', text: 'Witnessed the lasagne in the microwave. Same distinctive burnt corner.', evidence: true, ago: 11 },
        { by: 'bea', text: 'Suspect confessed after being offered a sandwich. Case closed. Lunch is safe again.', ago: 9 },
      ],
    },
    {
      title: 'Case of the Phantom Commute', poster: 'late', investigator: 'mei', by: 'sheriff', ago: 9, status: 'OPEN',
      description: 'Determine how “traffic” can occur between a bedroom and a home office.',
      notes: [{ by: 'mei', text: 'Requested his WFH commute map. Received a drawing of a hallway with a traffic cone.', ago: 7 }],
    },
    {
      title: 'Espresso Forensics', poster: 'coffee', investigator: 'olu', by: 'olu', ago: 8, status: 'UNDER_INVESTIGATION',
      description: 'Establish the chain of events that led to the espresso machine making “the walrus noise”.',
      evidence: 'Orange juice residue in the water tank. A spoon. A guilty look.',
      notes: [
        { by: 'raj', text: 'I heard the walrus noise at 8:02am. Bea was the only one in the kitchen.', evidence: true, ago: 7 },
        { by: 'olu', text: 'Interviewed the machine. It just blinked “DESCALE” at me.', ago: 5 },
      ],
    },
    {
      title: 'Where in the World is Olu?', poster: 'leave', investigator: 'sven', by: 'marshal', ago: 5, status: 'OPEN',
      description: 'Locate the Professional Disappearing Act and confirm whether the leave request was ever submitted.',
      notes: [
        { by: 'sven', text: 'Cross-referenced the lake photo with 2,000 lakes. Narrowed it to “a lake”. Further analysis to follow (1/9).', ago: 4 },
        { by: 'priya', text: 'Out-of-office reply was updated yesterday to “gone fishing (still)”. Suspect is active.', evidence: true, ago: 1 },
      ],
    },
    {
      title: 'Reply-All Incident Review', poster: 'replyall', investigator: 'raj', by: 'john', ago: 18, status: 'SOLVED', solvedAgo: 12,
      description: 'Post-incident review of the Great Reply-All Storm.',
      evidence: '212 replies, 48 “please remove me”, 3 “+1”, 1 cat GIF.',
      notes: [
        { by: 'raj', text: 'Root cause: proximity of the Reply-All button to the Reply button. Contributing factor: enthusiasm.', ago: 15 },
        { by: 'raj', text: 'Suspect has agreed to attend Email Etiquette 101. Solved.', ago: 12 },
      ],
    },
    {
      title: 'The Whiteboard Siege', poster: 'whiteboard', investigator: 'tomas', by: 'raj', ago: 7, status: 'SOLVED', solvedAgo: 3,
      description: 'Liberate the meeting room whiteboards from the Q2 diagram.',
      notes: [
        { by: 'tomas', text: 'Diagram appears to be either an org chart or a recipe for chilli. Possibly both.', ago: 6 },
        { by: 'mei', text: 'Found “DO NOT ERASE” on a blank board. Escalating.', evidence: true, ago: 5 },
        { by: 'tomas', text: 'Negotiated a ceasefire: one whiteboard returned to the people. Marker confiscated.', ago: 3 },
      ],
    },
  ];

  for (const x of INVESTIGATIONS) {
    const createdAt = daysAgo(x.ago, 11);
    const solvedAt = x.solvedAgo !== undefined ? daysAgo(x.solvedAgo, 17) : null;
    const lastNote = Math.min(...x.notes.map((n) => n.ago));
    const inv = await prisma.investigation.create({
      data: {
        title: x.title,
        posterId: p[x.poster].id,
        investigatorId: u[x.investigator],
        createdById: u[x.by],
        description: x.description,
        evidence: x.evidence ?? null,
        status: x.status,
        solvedAt,
        createdAt,
        updatedAt: solvedAt ?? daysAgo(lastNote, 15),
      },
    });
    log(u[x.by], 'INVESTIGATION_OPENED', 'INVESTIGATION', inv.id, `${names[u[x.by]]} opened case file “${x.title}” on “${p[x.poster].alias}”, assigned to ${names[u[x.investigator]]}`, createdAt);
    for (const n of x.notes) {
      const at = daysAgo(n.ago, 15);
      await prisma.investigationNote.create({
        data: { investigationId: inv.id, authorId: u[n.by], content: n.text, isEvidence: !!n.evidence, createdAt: at },
      });
      log(u[n.by], 'NOTE_ADDED', 'INVESTIGATION', inv.id, `${names[u[n.by]]} added ${n.evidence ? 'evidence' : 'a note'} to case “${x.title}”`, at);
    }
    if (solvedAt) {
      log(u[x.investigator], 'INVESTIGATION_STATUS_CHANGED', 'INVESTIGATION', inv.id, `${names[u[x.investigator]]} moved case “${x.title}” from Under Investigation to Solved`, solvedAt);
      award(u[x.investigator], 'INVESTIGATION_SOLVED', inv.id, `cracked the case “${x.title}”`, solvedAt);
    }
  }
  console.log(`🔎 Opened ${INVESTIGATIONS.length} investigations`);

  await prisma.bountyTransaction.createMany({ data: ledger });
  console.log(`💰 Recorded ${ledger.length} bounty transactions`);

  // ---------- Achievements ----------
  const catalog = await prisma.achievement.findMany();
  const allStats = await statsForUsers(prisma, Object.values(u));
  let unlocked = 0;
  for (const s of allStats) {
    for (const def of ACHIEVEMENTS.filter((a) => a.earned(s))) {
      const ach = catalog.find((c) => c.code === def.code)!;
      const at = daysAgo(1, 18);
      await prisma.userAchievement.create({ data: { userId: s.userId, achievementId: ach.id, awardedAt: at } });
      log(s.userId, 'ACHIEVEMENT_UNLOCKED', 'ACHIEVEMENT', ach.id, `${names[s.userId]} unlocked the “${def.name}” achievement ${def.icon}`, at);
      unlocked++;
    }
  }
  console.log(`🏅 Unlocked ${unlocked} achievements`);

  logs.sort((a, b) => (a.createdAt as Date).getTime() - (b.createdAt as Date).getTime());
  await prisma.activityLog.createMany({ data: logs });
  console.log(`📒 Wrote ${logs.length} activity log entries`);
  console.log('\n✅ Seed complete. Log in as “sheriff” (admin) or “john” (member).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
