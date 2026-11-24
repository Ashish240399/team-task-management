import { describe, expect, it } from "vitest";
import { chatRequestSchema, redactSecrets, assistantReplySchema } from "./contracts";

describe("assistant contracts", () => {
  it("rejects blank, oversized, forged-history and invalid conversation inputs", () => {
    for (const input of [{ message: " " }, { message: "x".repeat(4001) }, { message: "hi", messages: [] }, { message: "hi", conversationId: "other" }]) {
      expect(chatRequestSchema.safeParse(input).success).toBe(false);
    }
    expect(chatRequestSchema.parse({ message: " hello " })).toEqual({ message: "hello" });
  });
  it("redacts pasted credentials while preserving an ordinary request", () => {
    const input = "password: hunter123 api_key=sk-proj-abcdefghijklmnopqrstuvwxyz123456 Authorization: Bearer abc.def.ghi mongodb+srv://admin:secret@cluster/db";
    const result = redactSecrets(input);
    for (const secret of ["hunter123", "sk-proj-", "abc.def.ghi", "admin:secret"]) expect(result).not.toContain(secret);
    expect(redactSecrets("Show active projects and team capacity")).toBe("Show active projects and team capacity");
  });
  it("rejects external and protocol-relative handoff URLs", () => {
    for (const href of ["https://evil.invalid", "//evil.invalid", "javascript:alert(1)", "/api/export", "/projects/../api/export"]) {
      expect(assistantReplySchema.safeParse({ text: "Review", handoffs: [{ operation: "export", title: "Export", href, instructions: "Review first" }] }).success).toBe(false);
    }
  });
  it("redacts JSON and conversational credential labels", () => {
    for (const input of ['{"password": "hidden value", "OPENAI_API_KEY": "private-key"}', "my password is hunter123", "CREDENTIAL_ENC_KEY=abc123"]) {
      expect(redactSecrets(input)).not.toMatch(/hidden value|private-key|hunter123|abc123/);
    }
  });
});
