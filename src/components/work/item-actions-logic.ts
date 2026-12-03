import type { Status } from "@/lib/domain/workflow";

export type ItemActionKind = "start" | "resume" | "pause" | "partial" | "complete" | "raiseDependency" | "startRework" | "startQa" | "resumeQa" | "logIssue" | "finishTesting";

/** Which buttons an item shows, in priority order (first = primary). */
export function availableActions(
  item: { status: Status; hasSubtasks?: boolean; isProposed?: boolean },
  /** raise: may raise a dependency (own items only — BUG-11). Defaults to `work`. */
  can: { work: boolean; qa: boolean; recordQa: boolean; raise?: boolean },
  runningHere: boolean,
): ItemActionKind[] {
  if (item.hasSubtasks || item.isProposed) return [];
  const out: ItemActionKind[] = [];
  const s = item.status;
  if (can.recordQa && s === "in_qa") return runningHere ? ["logIssue", "finishTesting", "pause"] : ["resumeQa"];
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
