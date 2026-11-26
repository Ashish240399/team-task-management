import type { CurrentUser } from "./auth";

/** Apply together with the authorized project IDs, never instead of them. */
export function itemVisibilityFilter(user: CurrentUser) {
  return user.isAdmin || user.isQa ? {} : { $or: [{ assigneeId: user.id }, { assigneeId: null, isProposed: false }] };
}
