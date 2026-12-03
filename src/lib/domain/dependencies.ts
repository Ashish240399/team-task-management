export const DEP_STATUSES = ["open", "acknowledged", "delivered", "resolved"] as const;
export type DepStatus = (typeof DEP_STATUSES)[number];
export type DepAction = "acknowledge" | "deliver" | "resolve" | "reject" | "withdraw";

export const DEP_LABEL: Record<DepStatus, string> = {
  open: "Open",
  acknowledged: "Acknowledged",
  delivered: "Delivered",
  resolved: "Resolved",
};

type Dep = { status: DepStatus; requesterId: string; providerId: string | null };

const RULES: Record<DepAction, { from: DepStatus[]; to: DepStatus; who: "provider" | "requester" }> = {
  acknowledge: { from: ["open"], to: "acknowledged", who: "provider" },
  deliver: { from: ["open", "acknowledged"], to: "delivered", who: "provider" },
  resolve: { from: ["delivered"], to: "resolved", who: "requester" },
  reject: { from: ["delivered"], to: "acknowledged", who: "requester" },
  // BUG-57: the requester can take back a request raised by mistake.
  withdraw: { from: ["open", "acknowledged"], to: "resolved", who: "requester" },
};

/** DEP-3: Open → Acknowledged → Delivered → Resolved (reject → Acknowledged). */
export function dependencyTransition(dep: Dep, action: DepAction, actorId: string, actorIsAdmin = false) {
  const rule = RULES[action];
  const owner = rule.who === "provider" ? dep.providerId ?? dep.requesterId : dep.requesterId;
  if (!actorIsAdmin && actorId !== owner) {
    return { ok: false as const, error: `Only the ${rule.who} can ${action} this dependency.` };
  }
  if (!rule.from.includes(dep.status)) {
    return { ok: false as const, error: `This dependency is ${DEP_LABEL[dep.status]} and can't be ${action}d.` };
  }
  return { ok: true as const, status: rule.to };
}
