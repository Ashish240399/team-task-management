import { describe, it, expect } from "vitest";
import { issueSchema, issueCommentSchema } from "./validation";

describe("issueSchema", () => {
  it("needs a title and defaults severity to medium", () => {
    expect(issueSchema.parse({ title: " Login 500 ", description: "Steps…" })).toEqual({ title: "Login 500", description: "Steps…", severity: "medium" });
    expect(issueSchema.safeParse({ title: "  " }).success).toBe(false);
  });
  it("only allows the four severities", () => {
    expect(issueSchema.safeParse({ title: "x", severity: "blocker" }).success).toBe(false);
  });
  it("comments can't be empty", () => {
    expect(issueCommentSchema.safeParse({ comment: " " }).success).toBe(false);
  });
});
