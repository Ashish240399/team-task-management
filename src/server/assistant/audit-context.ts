import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";

const assistantCommand = new AsyncLocalStorage<string>();
export const currentAssistantCommandId = () => assistantCommand.getStore();
export function withAssistantAudit<T>(commandId: string, action: () => Promise<T>): Promise<T> {
  return assistantCommand.run(commandId, action);
}
