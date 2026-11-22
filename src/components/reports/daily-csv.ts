import { toCsv } from "@/lib/csv";
import { fmtTime } from "@/lib/format";

type Seg = { projectCode: string; title: string; kind?: string | null; startedAt: string | Date; endedAt: string | Date; durationMin: number; pauseReason?: string | null };

/** BUG-42: the daily report CSV goes through the shared writer, so formula-like cells are neutralised. */
export function dailyCsv(data: { date: string; user: { name: string }; segments: Seg[] }) {
  const rows: (string | number)[][] = [["Date", "Person", "Project", "Task", "Kind", "Start", "End", "Minutes", "Pause reason"]];
  for (const s of data.segments) rows.push([data.date, data.user.name, s.projectCode, s.title, s.kind ?? "", fmtTime(s.startedAt), fmtTime(s.endedAt), s.durationMin, s.pauseReason ?? ""]);
  return toCsv(rows);
}
