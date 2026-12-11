import * as crypto from 'crypto';

/**
 * Short fingerprint of the current password hash, embedded in login tokens as `pv`.
 * Changing or resetting the password changes the fingerprint, which invalidates
 * every token issued before that (sessions on other devices are signed out).
 */
export function passwordVersion(passwordHash: string | null | undefined): string {
  return crypto.createHash('sha256').update(passwordHash || 'no-password').digest('hex').slice(0, 16);
}
