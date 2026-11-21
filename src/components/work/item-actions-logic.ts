import type { Status } from "@/lib/domain/workflow";

export type ItemActionKind = "start" | "resume" | "pause" | "complete" | "raiseDependency" | "startRework" | "startQa" | "resumeQa" | "logIssue" | "finishTesting";

/** Which buttons an item shows, in priority order (first = primary). */
export function availableActions(
  item: { status: Status; hasSubtasks?: boolean; isProposed?: boolean },
  can: { work: boolean; qa: boolean; recordQa: boolean },
  runningHere: boolean,
): ItemActionKind[] {
  if (item.hasSubtasks || item.isProposed) return [];
  const out: ItemActionKind[] = [];
  const s = item.status;
  if (can.recordQa && s === "in_qa") return ["logIssue", "finishTesting", runningHere ? "pause" : "resumeQa"];
  if (can.qa && s === "ready_for_qa") out.push("startQa");
  if (!can.work) return out;
  if (s === "todo") out.push("start", "raiseDependency");
  if (s === "paused" || (s === "in_progress" && !runningHere)) out.push("resume", "complete", "raiseDependency");
  if (s === "in_progress" && runningHere) out.push("pause", "complete", "raiseDependency");
  if (s === "qa_failed") out.push("startRework");
  return out;
}
