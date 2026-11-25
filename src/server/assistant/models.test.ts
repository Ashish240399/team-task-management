// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AssistantCommand, AssistantConversation } from "./models";
import { commandPreviewSchema } from "@/lib/assistant/command-contracts";

it("retains remaining requested actions through MongoDB document casting", () => {
  const conversation = new AssistantConversation({ ownerId: "admin", sessionHash: "session", expiresAt: new Date(), messages: [{ role: "assistant", text: "Review the first action", handoffs: [], nextSteps: ["Sign Aanchal out everywhere"] }] });
  const messages = conversation.toObject().messages as unknown as { nextSteps?: string[] }[];
  expect(messages[0].nextSteps).toEqual(["Sign Aanchal out everywhere"]);
});

it.each(["generatePasswordAction", "exportData"])("retains the empty input for %s through command persistence", (operation) => {
  const doc = new AssistantCommand({
    _id: "116cc446-a21f-4f85-87fb-202066ea357a", ownerId: "admin", sessionHash: "session", conversationId: "conversation", retainedUntil: new Date(),
    command: { id: "116cc446-a21f-4f85-87fb-202066ea357a", operation, title: "Secure action", revision: 1, status: "ready", fields: {}, suppliedFields: {}, missing: [], display: [], secretFields: [], secureInputs: [], expiresAt: "2026-11-25T09:00:00.000Z" },
  });
  // Mongoose serializes this object before insertion; empty input must survive a later lean read.
  const { suppliedFields, ...preview } = doc.toObject().command;
  expect(commandPreviewSchema.safeParse(preview).success).toBe(true);
  expect(preview.fields).toEqual({});
  expect(suppliedFields).toEqual({});
});
