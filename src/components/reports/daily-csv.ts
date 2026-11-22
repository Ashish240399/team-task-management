import { toCsv } from "@/lib/csv";
import { fmtTime } from "@/lib/format";

/** BUG-50: what kind of time a segment is — manual / QA / rework (plain dev time has no tag). */
export function segmentTags(s: { kind?: string | null; source?: string | null }) {
  return [...(s.source === "manual" ? ["Manual"] : []), ...(s.kind === "qa" ? ["QA"] : s.kind === "rework" ? ["Rework"] : [])];
}

type Seg = { projectCode: string; title: string; kind?: string | null; source?: string | null; startedAt: string | Date; endedAt: string | Date; durationMin: number; pauseReason?: string | null };

/** BUG-42: the daily report CSV goes through the shared writer, so formula-like cells are neutralised. */
export function dailyCsv(data: { date: string; user: { name: string }; segments: Seg[] }) {
  const rows: (string | number)[][] = [["Date", "Person", "Project", "Task", "Kind", "Start", "End", "Minutes", "Pause reason"]];
  for (const s of data.segments) rows.push([data.date, data.user.name, s.projectCode, s.title, segmentTags(s).join(" + ") || "Dev", fmtTime(s.startedAt), fmtTime(s.endedAt), s.durationMin, s.pauseReason ?? ""]);
  return toCsv(rows);
}
