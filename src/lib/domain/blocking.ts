type Node = { id: string; parentId: string | null; blockedBy: string[] };

/**
 * BUG-43: why `itemId` can't wait for `blockerIds`, or null if it can.
 * Rejects itself, its own parent/subtasks, and any loop (A waits for B waits for A).
 */
export function blockedByError(itemId: string, blockerIds: string[], nodes: Node[]): string | null {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const ancestors = new Set<string>();
  for (let p = byId.get(itemId)?.parentId; p && !ancestors.has(p); p = byId.get(p)?.parentId) ancestors.add(p);
  const isDescendant = (id: string) => {
    const seen = new Set<string>();
    for (let p = byId.get(id)?.parentId; p && !seen.has(p); p = byId.get(p)?.parentId) {
      if (p === itemId) return true;
      seen.add(p);
    }
    return false;
  };
  for (const b of blockerIds) {
    if (b === itemId) return "An item can't wait for itself.";
    if (ancestors.has(b)) return "A subtask can't wait for its own parent task.";
    if (isDescendant(b)) return "A task can't wait for its own subtasks — they're part of it.";
  }
  // Walk "waits for" edges from each new blocker; reaching the item means a loop.
  const edges = (id: string) => (id === itemId ? blockerIds : byId.get(id)?.blockedBy ?? []);
  for (const start of blockerIds) {
    const stack = [start];
    const seen = new Set<string>();
    while (stack.length) {
      const cur = stack.pop()!;
      if (cur === itemId) return "That would make a loop — an item you picked already waits for this one.";
      if (seen.has(cur)) continue;
      seen.add(cur);
      stack.push(...edges(cur));
    }
  }
  return null;
}
