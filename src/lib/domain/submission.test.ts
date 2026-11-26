import { describe, it, expect } from "vitest";
import { validateSubmission } from "./submission";

const c1 = { url: "https://github.com/acme/web/commit/a1b2c3d4", description: "Login API" };
const c2 = { url: "https://github.com/acme/web/commit/9f8e7d6c", description: "Handle null user" };

describe("validateSubmission", () => {
  it("accepts a first submission with one commit", () => {
    const r = validateSubmission({ number: 1, commits: [c1], usedCommitIds: [] });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.commits[0]).toMatchObject({ provider: "github", repo: "acme/web", commitId: "a1b2c3d4", description: "Login API" });
  });
  it("accepts completion without commits", () => {
    expect(validateSubmission({ number: 1, commits: [], usedCommitIds: [] })).toEqual({
      ok: true,
      commits: [],
    });
  });
  it("accepts a resubmission without commits while still requiring a fix description", () => {
    expect(validateSubmission({ number: 2, commits: [], usedCommitIds: [], fixDescription: "Updated the documentation" })).toEqual({ ok: true, commits: [] });
    expect(validateSubmission({ number: 2, commits: [], usedCommitIds: [] })).toEqual({ ok: false, errors: ["Describe what was failing and how you fixed it"] });
  });
  it("requires a description on every commit", () => {
    const r = validateSubmission({ number: 1, commits: [{ ...c1, description: "  " }], usedCommitIds: [] });
    expect(r).toEqual({ ok: false, errors: ["Commit 1: describe what this commit does"] });
  });
  it("rejects invalid links with the PRD message", () => {
    const r = validateSubmission({ number: 1, commits: [{ url: "https://github.com/acme/web/tree/main", description: "x" }], usedCommitIds: [] });
    expect(r).toEqual({ ok: false, errors: ["Commit 1: Paste a commit link, not a branch or file link"] });
  });
  it("SUB-4 requires a fix description from submission #2", () => {
    const r = validateSubmission({ number: 2, commits: [c2], usedCommitIds: ["a1b2c3d4"] });
    expect(r).toEqual({ ok: false, errors: ["Describe what was failing and how you fixed it"] });
    expect(validateSubmission({ number: 2, commits: [c2], fixDescription: "Return 401", usedCommitIds: ["a1b2c3d4"] }).ok).toBe(true);
  });
  it("SUB-6 rejects a commit used in an earlier submission (short or long SHA)", () => {
    const r = validateSubmission({ number: 2, commits: [{ ...c1, url: "https://github.com/acme/web/commit/a1b2c3d" }], fixDescription: "x", usedCommitIds: ["a1b2c3d4"] });
    expect(r).toEqual({ ok: false, errors: ["Commit 1 (a1b2c3d) was already submitted. Push a new commit."] });
  });
  it("rejects the same commit twice in one submission", () => {
    const r = validateSubmission({ number: 1, commits: [c1, c1], usedCommitIds: [] });
    expect(r).toEqual({ ok: false, errors: ["Commit 2 is a duplicate"] });
  });
});
