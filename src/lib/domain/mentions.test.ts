import { describe, it, expect } from "vitest";
import { extractMentions } from "./mentions";

const users = [
  { id: "1", username: "ravi" },
  { id: "2", username: "priya.k" },
];

describe("extractMentions (TSK-8)", () => {
  it("finds @usernames case-insensitively and de-duplicates", () => {
    expect(extractMentions("hey @Ravi and @priya.k, @ravi again", users)).toEqual(["1", "2"]);
  });
  it("ignores unknown names and emails", () => {
    expect(extractMentions("mail me at x@ravi.com or @nobody", users)).toEqual([]);
  });
});
