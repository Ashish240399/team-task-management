/** Deliberately excludes identities, sessions, configuration, calendars and audit history. */
export const PROJECT_DATA_COLLECTIONS = ["projects", "sprints", "workitems", "timelogs", "submissions", "issues", "dependencies", "comments", "activities", "baselines", "changerequests", "timecorrections", "notifications", "api_failures", "api_failure_receipts"] as const;

type ResetDatabase = { collection(name: string): { countDocuments(): Promise<number>; deleteMany(filter: Record<string, never>): Promise<{ deletedCount: number }> } };
export async function resetProjectData(database: ResetDatabase, confirmed = false) {
  const counts = await Promise.all(PROJECT_DATA_COLLECTIONS.map(async (collection) => ({ collection, count: await database.collection(collection).countDocuments(), deleted: 0 })));
  if (confirmed) for (const row of counts) row.deleted = (await database.collection(row.collection).deleteMany({})).deletedCount;
  return counts;
}
