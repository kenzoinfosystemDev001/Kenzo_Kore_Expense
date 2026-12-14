/**
 * An account signs in with a "login ID": either an email address or a simple username
 * such as "sujalkumar". Both are stored in the user's `email` column, lower-cased.
 */

/** 3 to 50 characters: letters, numbers, dot, underscore or hyphen, starting with a letter or number. */
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LOGIN_ID_RULE =
  'Use an email address, or a username of 3 to 50 letters or numbers with no spaces (dot, underscore and hyphen are allowed), e.g. sujalkumar.';

export function normalizeLoginId(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isEmailAddress(value: string): boolean {
  return value.length <= 254 && EMAIL_PATTERN.test(value);
}

export function isValidLoginId(value: string): boolean {
  return isEmailAddress(value) || USERNAME_PATTERN.test(value);
}
