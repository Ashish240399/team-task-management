export const DB_UNREACHABLE_MESSAGE = "Can’t reach the database right now. If this keeps happening, the admin should check MONGODB_URI and Atlas Network Access.";

export function isDbUnreachable(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  const code = (e as { code?: string }).code;
  return e.name === "MongooseServerSelectionError" || e.name === "MongoServerSelectionError" || code === "ENOTFOUND" || code === "ECONNREFUSED";
}
