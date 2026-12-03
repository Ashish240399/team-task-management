import type { Status } from "@/lib/domain/workflow";

export type ItemActionKind = "start" | "resume" | "pause" | "partial" | "complete" | "raiseDependency" | "startRework" | "startQa" | "resumeQa" | "logIssue" | "qaDone" | "sendBack";

/** Which buttons an item shows, in priority order (first = primary). */
export function availableActions(
  item: { status: Status; hasSubtasks?: boolean; isProposed?: boolean },
  /** raise: may raise a dependency (own items only — BUG-11). Defaults to `work`. */
  can: { work: boolean; qa: boolean; recordQa: boolean; raise?: boolean },
  runningHere: boolean,
  /** The task's issue counts; QA sees Done when nothing is left, Send back when issues are open. */
  issues: { unresolved: number; awaitingRetest: number } = { unresolved: 0, awaitingRetest: 0 },
): ItemActionKind[] {
  if (item.hasSubtasks || item.isProposed) return [];
  const out: ItemActionKind[] = [];
  const s = item.status;
  if (can.recordQa && s === "in_qa") {
    if (!runningHere) return ["resumeQa"];
    const finish: ItemActionKind[] = issues.unresolved ? ["sendBack"] : issues.awaitingRetest ? [] : ["qaDone"];
    return ["logIssue", ...finish, "pause"];
  }
  if (can.qa && ["ready_for_qa", "ready_for_prod", "done"].includes(s)) out.push("startQa");
  if (!can.work) return out;
  const dep: ItemActionKind[] = (can.raise ?? true) ? ["raiseDependency"] : [];
  if (s === "todo") out.push("start", ...dep);
  if (s === "paused" || (s === "in_progress" && !runningHere)) out.push("resume", "complete", "partial", ...dep);
  if (s === "partial") out.push("resume", "complete", ...dep);
  if (s === "in_progress" && runningHere) out.push("pause", "complete", "partial", ...dep);
  if (s === "qa_failed") out.push("startRework");
  return out;
}
