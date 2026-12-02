// These enums are hand-copied from server/prisma/schema.prisma, which is the source of truth.
// Keep them in sync when the schema changes.
export type Role = 'ADMIN' | 'MEMBER';
export type PosterStatus = 'WANTED' | 'MISSING' | 'LOCATED' | 'CAPTURED' | 'CASE_CLOSED';
export type ThreatLevel =
  | 'MILDLY_ANNOYING'
  | 'SUSPICIOUS'
  | 'EXTREMELY_SUSPICIOUS'
  | 'DANGEROUSLY_CHARMING'
  | 'PUBLIC_MENACE';
export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';
export type InvestigationStatus = 'OPEN' | 'UNDER_INVESTIGATION' | 'SOLVED' | 'CLOSED';
export type BountyReason = 'POSTER_CREATED' | 'SIGHTING_VERIFIED' | 'CAPTURE_INFO' | 'INVESTIGATION_SOLVED';

export interface PublicUser {
  id: number;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  role: Role;
}

export interface Me extends PublicUser {
  email: string;
  bio?: string | null;
}

export interface User extends Me {
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  points?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Poster {
  id: number;
  targetName: string;
  alias: string;
  description: string;
  photoUrl: string | null;
  lastSeenLocation: string;
  lastSeenAt: string;
  reason: string;
  bounty: number;
  threatLevel: ThreatLevel;
  status: PosterStatus;
  capturedAt: string | null;
  targetUserId: number | null;
  createdById: number;
  createdBy: PublicUser;
  createdAt: string;
  updatedAt: string;
  _count: { sightings: number; investigations: number };
}

export interface PosterDetail extends Poster {
  targetUser: PublicUser | null;
  sightings: (Sighting & { reporter: PublicUser })[];
  investigations: (Investigation & { investigator: PublicUser | null })[];
}

export interface PosterRef {
  id: number;
  alias: string;
  targetName: string;
  photoUrl: string | null;
  status: PosterStatus;
}

export interface Sighting {
  id: number;
  posterId: number;
  reporterId: number;
  location: string;
  seenAt: string;
  description: string;
  photoUrl: string | null;
  status: VerificationStatus;
  reviewedAt: string | null;
  reviewNote: string | null;
  createdAt: string;
  poster?: PosterRef;
  reporter?: PublicUser;
  reviewedBy?: PublicUser | null;
}

export interface Investigation {
  id: number;
  title: string;
  posterId: number;
  investigatorId: number | null;
  createdById: number;
  description: string;
  evidence: string | null;
  status: InvestigationStatus;
  solvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  poster?: PosterRef;
  investigator?: PublicUser | null;
  createdBy?: PublicUser;
  _count?: { notes: number };
}

export interface InvestigationNote {
  id: number;
  content: string;
  isEvidence: boolean;
  createdAt: string;
  author: PublicUser;
}

export interface BountyTransaction {
  id: number;
  userId: number;
  points: number;
  reason: BountyReason;
  referenceId: number;
  description: string;
  createdAt: string;
}

export interface Achievement {
  id: number;
  code: string;
  name: string;
  description: string;
  icon: string;
}

export interface ActivityLog {
  id: number;
  actorId: number | null;
  action: string;
  entityType: string;
  entityId: number | null;
  message: string;
  createdAt: string;
  actor?: PublicUser | null;
}

export interface UserStats {
  userId: number;
  points: number;
  postersCreated: number;
  verifiedSightings: number;
  captures: number;
  solvedInvestigations: number;
}

export interface LeaderboardRow extends UserStats {
  rank: number;
  title: string;
  user: PublicUser;
  achievements: Pick<Achievement, 'code' | 'name' | 'icon'>[];
}
