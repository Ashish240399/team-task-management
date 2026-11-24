import mongoose from "mongoose";
import { resetProjectData } from "../src/lib/domain/reset-project-data";

async function main() {
  const args = process.argv.slice(2);
  if (args.some((arg) => !["--dry-run", "--confirm-reset-project-data"].includes(arg)) || (args.includes("--dry-run") && args.includes("--confirm-reset-project-data"))) throw new Error("Invalid reset arguments.");
  if (!process.env.MONGODB_URI) throw new Error("Missing database configuration.");
  await mongoose.connect(process.env.MONGODB_URI);
  const database = mongoose.connection.db;
  if (!database) throw new Error("Database unavailable.");
  const confirmed = args.includes("--confirm-reset-project-data");
  const admin = confirmed ? await database.collection("users").findOne({ roles: "admin" }, { projection: { _id: 1 } }) : null;
  if (confirmed && !admin) throw new Error("Create the administrator before clearing project data.");
  console.log(`Database: ${database.databaseName} · ${confirmed ? "clearing project/work data" : "dry run — no records will be deleted"}`);
  const rows = await resetProjectData(database, confirmed);
  console.table(rows);
  if (confirmed) await database.collection("auditlogs").insertOne({ actorId: admin!._id, entity: "database", entityId: database.databaseName, action: "reset_project_data", before: { collections: rows.map(({ collection, count }) => ({ collection, count })) }, after: { cleared: true }, at: new Date() });
  else console.log("To execute this scope, run again with --confirm-reset-project-data. Accounts, settings, calendars and audit history are preserved.");
}

main().catch(() => { console.error("Project data reset failed. Check the arguments, database configuration and connection. Credentials are not printed."); process.exitCode = 1; }).finally(() => mongoose.disconnect());
