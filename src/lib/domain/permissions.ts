export type Role = "admin" | "member" | "qa";
type Actor = { id: string; roles: readonly string[] };

export const isAdmin = (u: Actor) => u.roles.includes("admin");
export const isQa = (u: Actor) => u.roles.includes("qa");

export function canViewProject(u: Actor, p: { memberIds: readonly string[] }) {
  return isAdmin(u) || p.memberIds.includes(u.id);
}

export function canWorkOnItem(u: Actor, item: { assigneeId?: string | null }) {
  return isAdmin(u) || (!!item.assigneeId && item.assigneeId === u.id);
}

export function canQaItem(u: Actor, item: { assigneeId?: string | null }) {
  if (isAdmin(u)) return true;
  return isQa(u) && item.assigneeId !== u.id;
}
