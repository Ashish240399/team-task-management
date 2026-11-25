// @vitest-environment node
import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AssistantConversation } from "./models";

it("retains remaining requested actions through MongoDB document casting", () => {
  const conversation = new AssistantConversation({ ownerId: "admin", sessionHash: "session", expiresAt: new Date(), messages: [{ role: "assistant", text: "Review the first action", handoffs: [], nextSteps: ["Sign Aanchal out everywhere"] }] });
  const messages = conversation.toObject().messages as unknown as { nextSteps?: string[] }[];
  expect(messages[0].nextSteps).toEqual(["Sign Aanchal out everywhere"]);
});
