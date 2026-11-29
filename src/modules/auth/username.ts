/**
 * Public usernames (`/tradesperson/<username>`): lowercase letters, digits and
 * single hyphens, 3–30 chars, starting and ending with a letter or digit.
 */
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

/** Words that would collide with routes, system accounts or impersonation. */
const RESERVED = new Set([
  // routes under /tradesperson/ and top-level web routes
  'profile',
  'my-leads',
  'contacts',
  'tradesperson',
  'tradespeople',
  'tradesnetwork',
  'homeowner',
  'services',
  'trades',
  'search',
  'questions',
  'notifications',
  'payment',
  'post-job',
  'cities',
  'reviews',
  // system / impersonation
  'admin',
  'administrator',
  'api',
  'support',
  'help',
  'root',
  'system',
  'staff',
  'team',
  'official',
  'moderator',
  'mod',
  'null',
  'undefined',
  'me',
  'new',
  'edit',
  'login',
  'logout',
  'register',
  'signup',
  'signin',
  'settings',
  'account',
  'security',
  'billing',
  'info',
  'contact',
  'about',
  'privacy',
  'terms',
  'tbn',
  'thebuildernetwork',
  'builder-network',
  'deleted',
]);

/** Lowercase, trimmed, without a leading "@". */
export function normaliseUsername(raw: string): string {
  return raw.trim().replace(/^@/, '').toLowerCase();
}

/** Why a (normalised) username can't be used, or null when it is acceptable. */
export function usernameProblem(u: string): string | null {
  if (u.length < USERNAME_MIN || u.length > USERNAME_MAX)
    return `Username must be ${USERNAME_MIN}–${USERNAME_MAX} characters`;
  if (!/^[a-z0-9-]+$/.test(u))
    return 'Use lowercase letters, numbers and hyphens only';
  if (u.startsWith('-') || u.endsWith('-'))
    return 'Username cannot start or end with a hyphen';
  if (u.includes('--')) return 'Username cannot contain consecutive hyphens';
  if (RESERVED.has(u) || u.startsWith('deleted-'))
    return 'That username is reserved';
  return null;
}

/** A valid base derived from a display name ("John Smith" → "johnsmith"). */
export function usernameBase(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, USERNAME_MAX - 4); // room for a numeric suffix
  return base.length >= USERNAME_MIN ? base : `${base}user`;
}
