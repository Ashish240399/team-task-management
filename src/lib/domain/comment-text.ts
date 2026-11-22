/** BUG-53: split a comment into plain text, @mentions of real users and clickable links. */
export type CommentToken = { kind: "text" | "mention" | "link"; text: string };

const PATTERN = /(https?:\/\/[^\s<>"']+|@[\w.-]+)/g;

export function commentTokens(body: string, usernames: string[]): CommentToken[] {
  const known = new Set(usernames.map((u) => u.toLowerCase()));
  const out: CommentToken[] = [];
  for (const part of body.split(PATTERN)) {
    if (!part) continue;
    if (/^https?:\/\//.test(part)) {
      // Keep trailing sentence punctuation out of the link.
      const m = /^(.*?)([.,;:!?)]*)$/.exec(part)!;
      out.push({ kind: "link", text: m[1] });
      if (m[2]) out.push({ kind: "text", text: m[2] });
    } else if (part.startsWith("@") && known.has(part.slice(1).replace(/[.,-]+$/, "").toLowerCase())) {
      const name = part.replace(/[.,-]+$/, "");
      out.push({ kind: "mention", text: name });
      if (name.length < part.length) out.push({ kind: "text", text: part.slice(name.length) });
    } else {
      out.push({ kind: "text", text: part });
    }
  }
  return out;
}
