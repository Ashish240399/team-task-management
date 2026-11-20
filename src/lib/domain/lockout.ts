export const MAX_FAILED_LOGINS = 5;
export const LOCK_MINUTES = 15;

type LockState = { failedLogins: number; lockedUntil: Date | null };

/** AUTH-7: 5 wrong passwords in a row lock the account for 15 minutes. */
export function recordFailedLogin(state: LockState, now: Date): LockState {
  const failed = state.failedLogins + 1;
  if (failed >= MAX_FAILED_LOGINS) {
    return { failedLogins: 0, lockedUntil: new Date(now.getTime() + LOCK_MINUTES * 60_000) };
  }
  return { failedLogins: failed, lockedUntil: state.lockedUntil };
}

export function isLocked(state: { lockedUntil: Date | null | undefined }, now: Date): boolean {
  return !!state.lockedUntil && state.lockedUntil.getTime() > now.getTime();
}
