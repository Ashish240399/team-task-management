import "server-only";
import { ChatOpenAI } from "@langchain/openai";
import { AIMessage, HumanMessage, SystemMessage, ToolMessage } from "@langchain/core/messages";
import { z } from "zod";
import { toolDefinitions } from "./tools";
import { AssistantError, assertAssistantEnabled } from "./policy";
import type { ModelPort } from "./agent";

export function configuredModel(maxTokens: number) {
  assertAssistantEnabled();
  return new ChatOpenAI({
    apiKey: process.env.OPENAI_API_KEY!, model: process.env.OPENAI_MODEL?.trim() || "gpt-6.2-astra",
    useResponsesApi: true, maxTokens, maxRetries: 0, timeout: 45_000,
    modelKwargs: { store: false },
  });
}

export function createAssistantModel(): ModelPort {
  const model = configuredModel(4000).bindTools(toolDefinitions.filter(t => t.name !== "open_admin_operation").map(t => ({
    type: "function" as const,
    function: { name: t.name, description: t.description, parameters: z.toJSONSchema(t.schema, { target: "draft-7" }) },
  })), { strict: false, parallel_tool_calls: false, include: ["reasoning.encrypted_content"] });
  return {
    async invoke(messages, signal) {
      const input = messages.map(m => {
        if (m.role === "system") return new SystemMessage(m.text);
        if (m.role === "user") return new HumanMessage(m.text);
        if (m.role === "tool") return new ToolMessage({ content: m.text, tool_call_id: m.toolCallId! });
        if (m.providerState instanceof AIMessage) return m.providerState;
        return new AIMessage({ content: m.text, tool_calls: m.calls?.map(c => ({ id: c.id, name: c.name, args: c.args as Record<string, unknown>, type: "tool_call" })) });
      });
      const reply = await model.invoke(input, { signal, callbacks: [] });
      if (reply.invalid_tool_calls?.length) throw new AssistantError("The assistant returned an invalid tool request. Please try a more specific request.", 502);
      return {
        providerState: reply,
        text: typeof reply.content === "string" ? reply.content : reply.content.flatMap(block => block.type === "text" && typeof block.text === "string" ? [block.text] : []).join("\n"),
        calls: (reply.tool_calls ?? []).map(c => {
          if (!c.id) throw new AssistantError("The assistant returned an invalid tool request.", 502);
          return { id: c.id, name: c.name, args: c.args };
        }),
      };
    },
  };
}
