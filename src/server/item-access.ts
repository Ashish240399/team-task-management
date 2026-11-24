import type { CurrentUser } from "./auth";

/** Apply together with the authorized project IDs, never instead of them. */
export function itemVisibilityFilter(user: CurrentUser): { assigneeId?: string } {
  return user.isAdmin || user.isQa ? {} : { assigneeId: user.id };
}
