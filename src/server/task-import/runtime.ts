import "server-only";
import { connectDb } from "@/server/db";
import { assistantIdentity, verifyAssistantIdentity } from "@/server/assistant/identity";
import { createItemAction } from "@/app/actions/items";
import { withProjectPlanning } from "@/server/planning-transaction";
import { createTaskImportService } from "./service";
import { inspectTaskImport } from "./context";
import { importAssistantAdapter } from "./assistant";
import { importRepository } from "./repository";

export async function taskImportService() {
  await connectDb();
  const identity = await assistantIdentity();
  return createTaskImportService({ ...importAssistantAdapter(identity), identity: () => identity, authorize: () => verifyAssistantIdentity(identity), repository: importRepository, inspect: inspectTaskImport, transaction: withProjectPlanning, create: (projectId, input) => createItemAction(projectId, null, input) });
}
