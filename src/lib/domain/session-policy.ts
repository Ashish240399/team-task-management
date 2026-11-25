export const SESSION_POLICY_VERSION = 2;

/** Every login ends at the next 07:00 IST (01:30 UTC); never renew silently. */
export function sessionExpiry(_remember: boolean, now = new Date()): Date {
  const cutoff = new Date(now);
  cutoff.setUTCHours(1, 30, 0, 0);
  if (cutoff.getTime() <= now.getTime()) cutoff.setUTCDate(cutoff.getUTCDate() + 1);
  return cutoff;
}
