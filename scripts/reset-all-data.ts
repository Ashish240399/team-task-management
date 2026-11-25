/**
 * Full data reset: keeps admin accounts and app settings, deletes everything else
 * (projects, work, time, QA, other users, leave, notifications, sessions, audit log,
 * assistant chats). Irreversible.
 *
 *   npm run reset:all-data                                  # dry run, shows counts
 *   npm run reset:all-data -- --confirm-reset-all-data      # actually deletes
 */
import mongoose from "mongoose";
import { resetAllData } from "../src/lib/domain/reset-all-data";

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--confirm-reset-all-data")) throw new Error("Invalid reset arguments.");
  if (!process.env.MONGODB_URI) throw new Error("Missing database configuration.");
  await mongoose.connect(process.env.MONGODB_URI);
  const database = mongoose.connection.db;
  if (!database) throw new Error("Database unavailable.");
  if (!(await database.collection("users").findOne({ roles: "admin" }, { projection: { _id: 1 } }))) throw new Error("No admin account found; refusing to reset.");
  const confirmed = args.includes("--confirm-reset-all-data");
  console.log(`Database: ${database.databaseName} · ${confirmed ? "DELETING all data except admin accounts and settings" : "dry run — nothing will be deleted"}`);
  console.table(await resetAllData(database, confirmed));
  if (!confirmed) console.log("To delete, run again with --confirm-reset-all-data. Admin accounts and app settings are kept.");
  else console.log("Done. Sign in again with your admin username and password.");
}

main()
  .catch((error) => { console.error(`Reset failed: ${error instanceof Error ? error.message.replace(/mongodb(\+srv)?:\/\/\S+/g, "[uri]") : "unknown error"}`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
