import type { buildTimesheet } from "@/lib/domain/timesheet";
import type { projectReport, scorecard } from "@/server/insights";
import type { IssueView } from "@/server/queries";
import { METRICS } from "@/components/reports/metrics-grid";
import { STATUS_LABEL, type Status } from "@/lib/domain/workflow";
import { ORIGIN_LABEL } from "@/lib/domain/origin";
import { ISSUE_LABEL } from "@/lib/domain/issues";
import { csvDateTime, labelOf } from "@/lib/format";

type CsvRows = (string | number | null)[][];
type ProjectReport = Awaited<ReturnType<typeof projectReport>>;

/** Shared by the existing report buttons and authenticated in-chat downloads. */
export function timesheetCsvRows(ts: ReturnType<typeof buildTimesheet>): CsvRows {
  return [["Person", ...ts.days, "Total (h)", "Capacity (h)"], ...ts.rows.map(r => [r.name, ...r.cells.map(c => +(c.minutes / 60).toFixed(2)), +(r.totalMin / 60).toFixed(2), r.capacityMin / 60]), ["Total", ...ts.dayTotals.map(m => +(m / 60).toFixed(2)), +(ts.grandTotal / 60).toFixed(2), ""]];
}
export function scorecardCsvRows(sc: Awaited<ReturnType<typeof scorecard>>): CsvRows {
  return [["Person", ...METRICS.map(m => m.label), "Sample (items done)"], ...sc.rows.map(r => [r.name, ...METRICS.map(m => m.value(r.current)), r.current.throughput.items])];
}
export function projectItemsCsvRows(r: ProjectReport): CsvRows {
  return [["Item", "Sprint", "Assignee", "Status", "Branch", "Type", "Requested by", "Requested on", "Estimate (h)", "Dev (h)", "Rework (h)", "QA (h)", "Actual (h)", "Variance %", "QA fails"], ...r.rows.map(x => [x.title, x.sprintName, x.assignee, STATUS_LABEL[x.status as Status], x.branch, ORIGIN_LABEL[x.origin], x.requestedBy, x.requestedAt, x.estimateMin / 60, +(x.devMin / 60).toFixed(2), +(x.reworkMin / 60).toFixed(2), +(x.qaMin / 60).toFixed(2), +(x.actualMin / 60).toFixed(2), x.variancePct, x.qaFails])];
}
export function qaLoopsCsvRows(r: ProjectReport): CsvRows {
  return [["Item", "Sprint", "Branch", "Submission", "Developer", "Submitted", "Commits", "Fix description", "QA result", "QA reason", "QA by"], ...r.loop.map(l => [l.itemTitle, l.sprintName, l.branch, l.number, l.developer, csvDateTime(l.submittedAt), l.commits.map(c => `${c.url} (${c.description})`).join(" | "), l.fixDescription, labelOf(l.qaResult), l.qaReason, l.qaBy])];
}
export function projectIssuesCsvRows(issues: IssueView[]): CsvRows {
  return [
    ["Task", "#", "Title", "Severity", "Status", "Logged by", "Logged at", "Description", "Latest fix comment", "History"],
    ...issues.map(i => [i.itemTitle ?? "", i.number, i.title, labelOf(i.severity), ISSUE_LABEL[i.status], i.createdByName, csvDateTime(i.createdAt), i.description, [...i.events].reverse().find(e => e.status === "fixed")?.comment ?? "", i.events.map(e => `${csvDateTime(e.at)} ${e.byName}: ${e.kind === "comment" ? "comment" : e.status ? ISSUE_LABEL[e.status] : ""}${e.comment ? ` — ${e.comment}` : ""}`).join(" | ")]),
  ];
}
