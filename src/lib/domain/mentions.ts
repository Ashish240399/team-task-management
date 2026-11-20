/** TSK-8: user ids @mentioned in a comment body. */
export function extractMentions(body: string, users: { id: string; username: string }[]): string[] {
  const found = new Set<string>();
  for (const m of body.matchAll(/(?:^|[^\w@])@([\w.-]+)/g)) {
    const name = m[1].replace(/[.,-]+$/, "").toLowerCase();
    const u = users.find((x) => x.username.toLowerCase() === name);
    if (u) found.add(u.id);
  }
  return [...found];
}
