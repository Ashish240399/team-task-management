export const BRANCH_REQUIRED = "Enter the branch you're working on";
export const BRANCH_INVALID = "That isn't a valid git branch name";

export type BranchResult = { ok: true; value: string } | { ok: false; error: string };

/** Pull the branch out of a pasted GitHub (…/tree/<branch>) or GitLab (…/-/tree/<branch>) link. */
function fromLink(raw: string): string | null | undefined {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return undefined; // not a link
  }
  const parts = u.pathname.split("/").filter(Boolean);
  const t = parts.indexOf("tree");
  if (t >= 2 && parts.length > t + 1) return decodeURIComponent(parts.slice(t + 1).join("/"));
  return null; // a link, but not a branch link
}

/** Validate a branch name the developer gives when starting a task (git check-ref-format rules). */
export function parseBranch(raw: string): BranchResult {
  let name = raw.trim();
  if (!name) return { ok: false, error: BRANCH_REQUIRED };
  const linked = fromLink(name);
  if (linked === null) return { ok: false, error: "Paste the branch name, or a link to the branch (…/tree/<branch>)" };
  if (linked) name = linked;
  if (name.length > 200) return { ok: false, error: "That branch name is too long" };
  const bad =
    /[\s~^:?*[\\\x00-\x1f\x7f]/.test(name) ||
    name.includes("..") ||
    name.includes("@{") ||
    name === "@" ||
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.endsWith(".") ||
    name.endsWith(".lock") ||
    name.includes("//") ||
    name.split("/").some((p) => p.startsWith("."));
  return bad ? { ok: false, error: BRANCH_INVALID } : { ok: true, value: name };
}
