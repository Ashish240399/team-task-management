import "server-only";
import { verifyAssistantIdentity } from "./identity";
import { adminOperations } from "./operations";
import { createCommandService } from "./commands";
import { commandRepository } from "./command-repository";
import { createOperationContext, referenceSchema, resolveAdminReference } from "./operation-context";
import type { AssistantIdentity } from "./store";
import { withMutationTransaction } from "@/server/planning-transaction";

export async function commandsFor(identity: AssistantIdentity) {
  const user = await verifyAssistantIdentity(identity);
  return createCommandService({ identity, operations: adminOperations, repository: commandRepository,
    authorize: () => verifyAssistantIdentity(identity), context: createOperationContext(user), transaction: withMutationTransaction });
}
export function resolveFor(identity: AssistantIdentity) {
  return async (input: { kind: string; query: string; projectId?: string }) => resolveAdminReference(await verifyAssistantIdentity(identity), referenceSchema.parse(input));
}
