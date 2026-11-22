import { describe, it, expect } from "vitest";
import { commentTokens } from "./comment-text";

describe("commentTokens (BUG-53)", () => {
  it("finds known mentions and links, leaving the rest as text", () => {
    expect(commentTokens("@testuser2 see https://example.com.", ["testuser2"])).toEqual([
      { kind: "mention", text: "@testuser2" },
      { kind: "text", text: " see " },
      { kind: "link", text: "https://example.com" },
      { kind: "text", text: "." },
    ]);
  });
  it("leaves unknown @names and non-http text alone", () => {
    expect(commentTokens("@nobody javascript:alert(1)", ["testuser2"])).toEqual([
      { kind: "text", text: "@nobody" },
      { kind: "text", text: " javascript:alert(1)" },
    ]);
  });
});
