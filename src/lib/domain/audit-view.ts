/** BUG-17: plain words for audit entities, and only the fields that changed. */
export const ENTITY_LABEL: Record<string, string> = {
  workItem: "Task",
  changeRequest: "Change request",
  timeLog: "Time entry",
  timer: "Timer",
  submission: "Submission",
  qa: "QA",
  issue: "Issue",
  project: "Project",
  user: "Person",
  credential: "Login",
  leave: "Leave",
  holiday: "Holiday",
  settings: "Settings",
  dependency: "Dependency",
  queue: "Queue",
  export: "Export",
};

export const entityLabel = (e: string) => ENTITY_LABEL[e] ?? e.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const show = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.map(show).join(", ");
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};

export type AuditChange = { field: string; before: string; after: string };

/** Fields whose value differs between before and after (all fields when one side is missing). */
export function auditChanges(before: unknown, after: unknown): AuditChange[] {
  const b = (before && typeof before === "object" ? before : {}) as Record<string, unknown>;
  const a = (after && typeof after === "object" ? after : {}) as Record<string, unknown>;
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  return keys
    .filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]))
    .map((k) => ({ field: k.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase(), before: k in b ? show(b[k]) : "—", after: k in a ? show(a[k]) : "—" }));
}
