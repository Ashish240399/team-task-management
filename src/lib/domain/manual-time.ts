/** TMR-8/TMR-9: checks for a manual entry or a corrected time range. */
export function validateTimeRange(input: {
  start: Date;
  end: Date;
  now: Date;
  existing: { id: string; startedAt: Date; endedAt: Date | null }[];
  ignoreId?: string;
}): string[] {
  const errors: string[] = [];
  const { start, end, now } = input;
  if (!(end > start)) errors.push("End time must be after the start time");
  if (end > now) errors.push("You can't log time in the future");
  if (end.getTime() - start.getTime() > 16 * 3_600_000) errors.push("One entry can't be longer than 16 hours");
  const overlap = input.existing.some((e) => e.id !== input.ignoreId && start < (e.endedAt ?? now) && end > e.startedAt);
  if (overlap) errors.push("This overlaps time you already logged");
  return errors;
}
