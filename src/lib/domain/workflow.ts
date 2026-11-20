export const STATUSES = ["todo", "in_progress", "paused", "blocked", "ready_for_qa", "in_qa", "qa_failed", "done"] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  todo: "To Do",
  in_progress: "In Progress",
  paused: "Paused",
  blocked: "Blocked",
  ready_for_qa: "Ready for QA",
  in_qa: "In QA",
  qa_failed: "QA Failed",
  done: "Done",
};

export type Action =
  | { type: "start" }
  | { type: "pause" }
  | { type: "block" }
  | { type: "unblock" }
  | { type: "complete"; qaReady: boolean }
  | { type: "startQa" }
  | { type: "qaPass" }
  | { type: "qaFail" }
  | { type: "startRework" };

export type TransitionResult = { ok: true; status: Status } | { ok: false; error: string };

const ACTION_LABEL: Record<Action["type"], string> = {
  start: "start",
  pause: "pause",
  block: "block",
  unblock: "unblock",
  complete: "mark complete",
  startQa: "start QA on",
  qaPass: "pass",
  qaFail: "fail",
  startRework: "start rework on",
};

/** §5.5 status workflow. Pure: it only decides the next status. */
export function transition(from: Status, action: Action): TransitionResult {
  const to = next(from, action);
  if (to) return { ok: true, status: to };
  return { ok: false, error: `You can't ${ACTION_LABEL[action.type]} an item that is ${STATUS_LABEL[from]}.` };
}

function next(from: Status, a: Action): Status | null {
  switch (a.type) {
    case "start":
      return from === "todo" || from === "paused" ? "in_progress" : null;
    case "pause":
      return from === "in_progress" ? "paused" : null;
    case "block":
      return from === "todo" || from === "in_progress" || from === "paused" ? "blocked" : null;
    case "unblock":
      return from === "blocked" ? "paused" : null;
    case "complete":
      return from === "in_progress" || from === "paused" ? (a.qaReady ? "ready_for_qa" : "done") : null;
    case "startQa":
      return from === "ready_for_qa" ? "in_qa" : null;
    case "qaPass":
      return from === "in_qa" ? "done" : null;
    case "qaFail":
      return from === "in_qa" ? "qa_failed" : null;
    case "startRework":
      return from === "qa_failed" ? "in_progress" : null;
  }
}

/** WF-10: derived status of a task from its subtasks. */
export function deriveParentStatus(children: Status[]): Status {
  if (children.length === 0) return "todo";
  const has = (s: Status) => children.includes(s);
  if (children.every((s) => s === "done")) return "done";
  if (children.every((s) => s === "todo")) return "todo";
  if (has("in_progress") || has("in_qa")) return "in_progress";
  if (has("blocked")) return "blocked";
  if (has("qa_failed")) return "qa_failed";
  if (children.every((s) => s === "done" || s === "ready_for_qa")) return "ready_for_qa";
  return "in_progress";
}
