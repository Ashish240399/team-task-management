import type { CurrentUser } from "./auth";
import { canViewAll } from "@/lib/domain/permissions";

/** Apply together with the authorized project IDs, never instead of them. */
export function itemVisibilityFilter(user: CurrentUser) {
  return canViewAll(user) || user.isQa ? {} : { $or: [{ assigneeId: user.id }, { assigneeId: null, isProposed: false }] };
}
