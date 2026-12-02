/**
 * Client-side form validation shared by Register, Users and Profile.
 * These mirror the zod rules in server/src/routes/users.ts (`username`, `password`,
 * `email`); the server remains the source of truth, so keep them in sync.
 */

/** Server: trim().toLowerCase().min(3).max(32).regex(/^[a-z0-9_.-]+$/) — case-insensitive here since the server lowercases. */
const USERNAME_RE = /^[a-z0-9_.-]{3,32}$/i;
/** Loose shape check; the server applies zod's `.email()`. */
const EMAIL_RE = /^\S+@\S+\.\S+$/;

export const VALIDATION_MESSAGES = {
  username: '3–32 letters, numbers, dot, dash or underscore',
  email: 'Enter a valid email address',
  password: 'At least 8 characters with a letter and a number',
} as const;

export const isValidUsername = (v: string) => USERNAME_RE.test(v);

export const isValidEmail = (v: string) => EMAIL_RE.test(v);

/** Server: min(8), at least one letter ([A-Za-z]) and one digit ([0-9]). */
export const isValidPassword = (v: string) => v.length >= 8 && /[A-Za-z]/.test(v) && /\d/.test(v);
