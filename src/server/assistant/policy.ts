import "server-only";
import type { AssistantAvailability } from "@/lib/assistant/contracts";

export class AssistantError extends Error {
  constructor(message: string, public readonly status = 400) { super(message); }
}

export function assistantAvailability(): AssistantAvailability {
  if (process.env.ADMIN_ASSISTANT_ENABLED !== "true") return { enabled: false, reason: "The assistant is turned off. Your administrator can enable it in the server configuration." };
  if (!process.env.OPENAI_API_KEY?.trim() || !process.env.OPENAI_MODEL?.trim()) return { enabled: false, reason: "Finish assistant setup by configuring OPENAI_API_KEY and OPENAI_MODEL on the server." };
  // Do not accidentally activate external tracing through global environment settings.
  if (process.env.LANGCHAIN_TRACING || [process.env.LANGSMITH_TRACING, process.env.LANGCHAIN_TRACING_V2].some(v => v?.toLowerCase() === "true")) return { enabled: false, reason: "Disable external LangChain tracing before using the assistant." };
  return { enabled: true };
}

export function assertAssistantEnabled() {
  const status = assistantAvailability();
  if (!status.enabled) throw new AssistantError(status.reason!, 503);
}
