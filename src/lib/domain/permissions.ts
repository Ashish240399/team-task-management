export type Role = "admin" | "member" | "qa";
type Actor = { id: string; roles: readonly string[] };

export const isAdmin = (u: Actor) => u.roles.includes("admin");
export const isQa = (u: Actor) => u.roles.includes("qa");
export const canDevelop = (u: { roles: readonly string[] }) => u.roles.includes("admin") || u.roles.includes("member");

export function canViewProject(u: Actor, p: { memberIds: readonly string[] }) {
  return isAdmin(u) || p.memberIds.includes(u.id);
}

export function canWorkOnItem(u: Actor, item: { assigneeId?: string | null }) {
  return isAdmin(u) || (canDevelop(u) && !!item.assigneeId && item.assigneeId === u.id);
}

/** Project membership is checked separately at the server boundary. */
export function canViewItem(u: Actor, item: { assigneeId?: string | null }) {
  return isAdmin(u) || isQa(u) || canWorkOnItem(u, item) || (canDevelop(u) && !item.assigneeId);
}

/** Callers must also verify project membership and executable leaf scope. */
export function canTakeItem(u: Actor, item: { assigneeId?: string | null; status: string; isProposed?: boolean }) {
  return canDevelop(u) && !item.assigneeId && item.status === "todo" && !item.isProposed;
}

/** WF-3 / D5: nobody — admin included — may QA work they submitted. */
export function canQaItem(u: Actor, item: { assigneeId?: string | null; developerIds?: readonly string[] }) {
  if (item.developerIds?.includes(u.id)) return false;
  if (isAdmin(u)) return true;
  return isQa(u) && item.assigneeId !== u.id;
}
