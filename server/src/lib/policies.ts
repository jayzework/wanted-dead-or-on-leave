import type { AuthUser } from '../middleware/auth.js';

/**
 * Named authorization rules shared by the route handlers. Each takes the
 * signed-in user and the minimal fields of the resource it decides on.
 */

const isAdminUser = (user: AuthUser) => user.role === 'ADMIN';

/** The poster's creator or an admin may edit or delete a wanted poster. */
export function canEditPoster(user: AuthUser, poster: { createdById: number }) {
  return isAdminUser(user) || poster.createdById === user.id;
}

/**
 * An admin may edit or delete any sighting; a reporter only their own, and
 * only while it is still pending review.
 */
export function canEditSighting(user: AuthUser, sighting: { reporterId: number; status: string }) {
  return isAdminUser(user) || (sighting.reporterId === user.id && sighting.status === 'PENDING');
}

/** Admin, the case creator, or the assigned investigator may manage a case. */
export function canManageInvestigation(
  user: AuthUser,
  inv: { createdById: number; investigatorId: number | null },
) {
  return isAdminUser(user) || inv.createdById === user.id || inv.investigatorId === user.id;
}

/** Only the case creator or an admin may reassign the investigator or delete the case. */
export function canAdministerInvestigation(user: AuthUser, inv: { createdById: number }) {
  return isAdminUser(user) || inv.createdById === user.id;
}

/** A note's author or an admin may delete an investigation note. */
export function canDeleteNote(user: AuthUser, note: { authorId: number }) {
  return isAdminUser(user) || note.authorId === user.id;
}
