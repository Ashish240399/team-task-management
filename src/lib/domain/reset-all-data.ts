/**
 * Full reset: empties every collection except app settings, and removes every user
 * who is not an admin. Admin accounts (and their credentials) are kept so the app
 * can be signed into immediately afterwards.
 */
export const KEPT_COLLECTIONS = ["settings"] as const;
export const NON_ADMIN_USERS = { roles: { $ne: "admin" } } as const;

type Filter = Record<string, unknown>;
type ResetCollection = { countDocuments(filter?: Filter): Promise<number>; deleteMany(filter: Filter): Promise<{ deletedCount: number }> };
export type ResetAllDatabase = {
  listCollections(): { toArray(): Promise<{ name: string }[]> };
  collection(name: string): ResetCollection;
};
export type ResetRow = { collection: string; count: number; deleted: number; kept: number };

export async function resetAllData(database: ResetAllDatabase, confirmed = false): Promise<ResetRow[]> {
  const names = (await database.listCollections().toArray())
    .map((c) => c.name)
    .filter((name) => !name.startsWith("system."))
    .sort();
  const rows: ResetRow[] = [];
  for (const name of names) {
    const collection = database.collection(name);
    const total = await collection.countDocuments({});
    if ((KEPT_COLLECTIONS as readonly string[]).includes(name)) {
      rows.push({ collection: name, count: total, deleted: 0, kept: total });
      continue;
    }
    const filter: Filter = name === "users" ? NON_ADMIN_USERS : {};
    const toDelete = name === "users" ? await collection.countDocuments(filter) : total;
    const deleted = confirmed ? (await collection.deleteMany(filter)).deletedCount : 0;
    rows.push({ collection: name, count: total, deleted, kept: total - (confirmed ? deleted : toDelete) });
  }
  return rows;
}
