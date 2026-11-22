import { describe, it, expect } from "vitest";
import { parseCommitLink, COMMIT_LINK_ERROR } from "./commits";

describe("parseCommitLink", () => {
  it("parses a GitHub commit link", () => {
    expect(
      parseCommitLink("https://github.com/acme/web-app/commit/a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0"),
    ).toEqual({
      ok: true,
      value: {
        url: "https://github.com/acme/web-app/commit/a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0",
        provider: "github",
        repo: "acme/web-app",
        commitId: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7f8a9b0",
      },
    });
  });

  it("parses a GitHub pull-request commit link", () => {
    const r = parseCommitLink("https://github.com/acme/api/pull/42/commits/9f8e7d6");
    expect(r).toMatchObject({ ok: true, value: { provider: "github", repo: "acme/api", commitId: "9f8e7d6" } });
  });

  it("parses a gitlab.com commit link with nested groups", () => {
    const r = parseCommitLink("https://gitlab.com/org/team/project/-/commit/4c5d6e7f");
    expect(r).toMatchObject({ ok: true, value: { provider: "gitlab", repo: "org/team/project", commitId: "4c5d6e7f" } });
  });

  it("parses a self-hosted GitLab commit link", () => {
    const r = parseCommitLink("https://git.company.io/web/shop/-/commit/abcdef1");
    expect(r).toMatchObject({ ok: true, value: { provider: "gitlab", repo: "web/shop", commitId: "abcdef1" } });
  });

  it("trims whitespace and ignores query strings and fragments", () => {
    const r = parseCommitLink("  https://github.com/acme/web/commit/abcdef1?diff=split#top  ");
    expect(r).toMatchObject({ ok: true, value: { commitId: "abcdef1", url: "https://github.com/acme/web/commit/abcdef1" } });
  });

  it.each([
    "https://github.com/acme/web/tree/main",
    "https://github.com/acme/web/blob/main/src/index.ts",
    "https://gitlab.com/org/proj/-/tree/main",
    "https://github.com/acme/web/commit/not-a-sha",
    "github.com/acme/web/commit/abcdef1",
    "",
  ])("rejects non-commit link %s", (url) => {
    expect(parseCommitLink(url)).toEqual({ ok: false, error: COMMIT_LINK_ERROR });
  });

  it("BUG-20 explains http links and short commit IDs", () => {
    expect(parseCommitLink("http://github.com/acme/web/commit/abcdef1")).toEqual({ ok: false, error: "Use an https:// link" });
    expect(parseCommitLink("https://github.com/acme/web/commit/abc")).toEqual({ ok: false, error: "That commit ID looks too short — copy the full link" });
    expect(parseCommitLink("https://gitlab.com/org/proj/-/commit/ab12")).toEqual({ ok: false, error: "That commit ID looks too short — copy the full link" });
  });

  it("uses the PRD's error message", () => {
    expect(COMMIT_LINK_ERROR).toBe("Paste a commit link, not a branch or file link");
  });
});
