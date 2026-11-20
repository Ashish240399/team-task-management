export const COMMIT_LINK_ERROR = "Paste a commit link, not a branch or file link";

export type Provider = "github" | "gitlab";
export type ParsedCommit = { url: string; provider: Provider; repo: string; commitId: string };
export type ParseResult = { ok: true; value: ParsedCommit } | { ok: false; error: string };

const SHA = /^[0-9a-f]{7,40}$/i;

/** SUB-2: validate a pasted GitHub/GitLab commit link and extract its details. */
export function parseCommitLink(raw: string): ParseResult {
  const fail = { ok: false as const, error: COMMIT_LINK_ERROR };
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return fail;
  }
  if (u.protocol !== "https:") return fail;
  const parts = u.pathname.split("/").filter(Boolean);
  const url = `https://${u.host}/${parts.join("/")}`;

  if (u.hostname === "github.com") {
    // owner/repo/commit/sha  OR  owner/repo/pull/n/commits/sha
    if (parts.length === 4 && parts[2] === "commit" && SHA.test(parts[3])) {
      return { ok: true, value: { url, provider: "github", repo: `${parts[0]}/${parts[1]}`, commitId: parts[3] } };
    }
    if (parts.length === 6 && parts[2] === "pull" && /^\d+$/.test(parts[3]) && parts[4] === "commits" && SHA.test(parts[5])) {
      return { ok: true, value: { url, provider: "github", repo: `${parts[0]}/${parts[1]}`, commitId: parts[5] } };
    }
    return fail;
  }

  // GitLab (gitlab.com or self-hosted): <group...>/<project>/-/commit/<sha>
  const dash = parts.indexOf("-");
  if (dash >= 2 && parts.length === dash + 3 && parts[dash + 1] === "commit" && SHA.test(parts[dash + 2])) {
    return {
      ok: true,
      value: { url, provider: "gitlab", repo: parts.slice(0, dash).join("/"), commitId: parts[dash + 2] },
    };
  }
  return fail;
}

export function shortSha(commitId: string) {
  return commitId.slice(0, 7);
}
