import { parseCommitLink, shortSha, type ParsedCommit } from "./commits";

export type CommitInput = { url: string; description: string };
export type ValidCommit = ParsedCommit & { description: string };

type Input = {
  number: number;
  commits: CommitInput[];
  fixDescription?: string;
  usedCommitIds: string[];
};

const sameSha = (a: string, b: string) => {
  const x = a.toLowerCase();
  const y = b.toLowerCase();
  return x.startsWith(y) || y.startsWith(x);
};

/** SUB-1, SUB-2, SUB-4, SUB-6. */
export function validateSubmission(input: Input): { ok: true; commits: ValidCommit[] } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  if (input.commits.length === 0) errors.push("Add at least one commit link");

  const valid: ValidCommit[] = [];
  input.commits.forEach((c, i) => {
    const n = i + 1;
    const parsed = parseCommitLink(c.url);
    if (!parsed.ok) return void errors.push(`Commit ${n}: ${parsed.error}`);
    if (!c.description.trim()) return void errors.push(`Commit ${n}: describe what this commit does`);
    const id = parsed.value.commitId;
    if (input.usedCommitIds.some((u) => sameSha(u, id))) {
      return void errors.push(`Commit ${n} (${shortSha(id)}) was already submitted. Push a new commit.`);
    }
    if (valid.some((v) => sameSha(v.commitId, id))) return void errors.push(`Commit ${n} is a duplicate`);
    valid.push({ ...parsed.value, description: c.description.trim() });
  });

  if (input.number >= 2 && !input.fixDescription?.trim()) {
    errors.push("Describe what was failing and how you fixed it");
  }
  return errors.length ? { ok: false, errors } : { ok: true, commits: valid };
}
