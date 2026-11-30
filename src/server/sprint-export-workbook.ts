import "server-only";
import ExcelJS from "exceljs";
import { formatInTimeZone } from "date-fns-tz";
import { buildSprintHoursReport, type SprintHoursInput } from "@/lib/domain/sprint-hours";
import { sprintAllocation, sprintPhases } from "@/lib/domain/sprints";

export function sprintExportFilename(projectCode: string, sprintName: string) {
  const safe = (text: string) => text.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").trim().slice(0, 65) || "sprint";
  return `${safe(projectCode)}-${safe(sprintName)}-hours.xlsx`;
}

/** Real XLSX with literal strings: user input is never interpreted as a formula or hyperlink object. */
export async function buildSprintWorkbook(input: SprintHoursInput): Promise<Buffer> {
  const report = buildSprintHoursReport(input);
  const book = new ExcelJS.Workbook();
  book.creator = "TeamTrack"; book.created = input.exportedAt;
  const date = (at?: Date | null) => at ? new Date(formatInTimeZone(at, input.timezone, "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'")) : null;
  const day = (at?: string | null) => at ? new Date(`${at}T00:00:00Z`) : null;
  type Cell = ExcelJS.CellValue;
  const sheet = (name: string, headers: string[], rows: Cell[][]) => {
    const s = book.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }], pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    s.columns = headers.map(header => ({ header, width: /description|reason|notes|links|contributors/i.test(header) ? 45 : /title|name|by|source|status/i.test(header) ? 26 : /started|ended|completed|submitted|exported|accepted/i.test(header) ? 24 : 20 }));
    s.addRows(rows);
    s.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, s.rowCount), column: headers.length } };
    s.getRow(1).height = 32;
    s.getRow(1).eachCell(cell => { cell.font = { name: "Aptos", bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17365D" } }; cell.alignment = { vertical: "middle", wrapText: true }; });
    s.eachRow((row, index) => {
      if (index === 1) return;
      row.eachCell(cell => {
        cell.font = { name: "Aptos", size: 10 };
        cell.alignment = { vertical: "top", wrapText: true };
        if (cell.value instanceof Date) cell.numFmt = "yyyy-mm-dd hh:mm:ss";
        else if (typeof cell.value === "number") cell.numFmt = /hours|Value/i.test(headers[Number(cell.col) - 1]) ? "0.00" : "0";
        if (index % 2 === 0) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0F4F8" } };
      });
    });
    return s;
  };
  const allocation = sprintAllocation(input.sprint.workingDates.length, input.sprint);
  const phases = sprintPhases(input.sprint.workingDates, input.sprint);
  const total = report.summary;
  const summary: Cell[][] = [
    ["Project", input.project.name], ["Project code", input.project.code], ["Project status", input.project.status], ["Project ID", input.project.id],
    ["Sprint", input.sprint.name], ["Sprint ID", input.sprint.id], ["Sprint start", day(input.sprint.startDate)], ["Sprint end", day(phases.endDate)],
    ["Development days", allocation.developmentDays], ["QA days", allocation.qaDays], ["Deployment days", allocation.deploymentDays],
    ["Development start", day(phases.devStart)], ["Development end", day(phases.devEnd)], ["QA start", day(phases.qaStart)], ["QA end", day(phases.qaEnd)], ["Deployment start", day(phases.deployDate)],
    ["Exported at", date(input.exportedAt)], ["Timezone", input.timezone], ["Tasks", total.taskCount], ["Subtasks", total.subtaskCount], ["Proposals", total.proposalCount],
    ["Committed planned hours", total.plannedHours], ["Approved development hours", total.devHours], ["Approved rework hours", total.reworkHours], ["Approved QA hours", total.qaHours], ["Approved actual hours", total.actualHours],
    ["Development variance hours", total.varianceHours], ["Pending hours (not approved)", total.pendingHours], ["Rejected hours (excluded)", total.rejectedHours], ["Open timer snapshot hours (separate)", total.runningHours],
    ...Object.entries(total.statusCounts).map(([status, count]) => [`Status: ${status}`, count]),
    ["Report basis", "Current sprint work items and all surviving history, including work outside sprint calendar dates. Moving an item moves its history to its current sprint export. Deleted work and rejected proposals cannot be reconstructed."],
    ["Actual hours", "Approved closed durationMin / 60. Each source log is counted once, including historical parent logs. Overlapping concurrent timers are summed independently, as in app reports."],
    ["Planned hours and variance", "Committed non-proposed executable estimates only. Development variance = approved development + rework minus committed estimate; QA has no development estimate."],
    ["Open timers", `Snapshot at export time; capped at ${input.autoPauseHours} hours per segment. Open timer start and elapsed snapshots are separate from approved closed actual hours and recorded first/last work dates. Export does not pause or change timers.`],
    ["Parent rollups", "Approved total hours records only time logged directly on the item. Inclusive rollup hours also includes its subtasks. Never sum inclusive rollup columns into sprint totals. Parent status, plan dates and estimates follow approved subtasks, matching the project screen; stored status and latest override evidence are shown separately."],
    ["Completion evidence", "Current Done or Ready for prod transition only. Submitter, QA accepter and admin override actor are distinct. Missing or expired audit evidence is Not recorded. Parent completion is derived and its stored timestamp can change on recomputation."],
    ["Contributors", "Approved work and recorded submission/QA participation, identified by person ID. Parent contributors include subtasks. Zero-hour submitters are retained; pending/rejected-only claims appear in People totals but are not credited as actual contributors. Duplicate display names are qualified by username."],
    ["Delivery snapshots", "Stored submission and QA hour snapshots may differ from current approved logs after corrections or approvals. They are not added to actual totals."],
  ];
  const overview = sheet("Sprint summary", ["Metric", "Value"], summary);
  overview.getColumn(1).width = 42; overview.getColumn(2).width = 110;
  sheet("Work items", ["Item ID", "Parent ID", "Parent title", "Type", "Title", "Description", "Status", "Stored status", "Latest override status", "Latest override at", "Latest override by", "Priority", "Proposed", "Assignee ID", "Assigned to", "Contributors", "Planned hours", "Planned start", "Planned finish", "First work started", "Last recorded work ended", "Open timer started (snapshot)", "Completed at", "Completed by", "Completion evidence", "Latest submitted at", "Latest submitted by", "Latest QA result", "Latest QA by", "Latest QA at", "Branch", "Approved dev hours", "Approved rework hours", "Approved QA hours", "Approved total hours", "Inclusive rollup hours", "Pending hours", "Rejected hours", "Open timer snapshot hours"], report.items.map(item => [
    item.id, item.parentId, item.parentTitle, item.parentId ? "Subtask" : "Task", item.title, item.description, item.statusLabel, item.storedStatusLabel, item.lastOverrideStatus, date(item.lastOverrideAt), item.lastOverrideBy, item.priority, item.isProposed ? "Yes" : "No", item.assigneeId, item.assigneeName, item.contributors, item.estimateHours,
    day(item.plannedStartDate), day(item.plannedFinishDate), date(item.actualStart), date(item.actualEnd), date(item.runningStart), date(item.completedAt), item.completedBy, item.completionSource,
    date(item.submittedAt), item.submittedBy, item.qaResult, item.qaBy, date(item.qaAt), item.branch ?? "", item.devHours, item.reworkHours, item.qaHours, item.actualHours, item.rollupActualHours, item.pendingHours, item.rejectedHours, item.runningHours,
  ]));
  sheet("People totals", ["Person ID", "Name", "Username", "Approved dev hours", "Approved rework hours", "Approved QA hours", "Approved total hours", "Pending hours", "Rejected hours", "Open timer snapshot hours"], report.people.map(person => [person.id, person.name, person.username, person.devHours, person.reworkHours, person.qaHours, person.actualHours, person.pendingHours, person.rejectedHours, person.runningHours]));
  sheet("Time logs", ["Log ID", "Item ID", "Task title", "Parent title", "Person ID", "Person", "Work date", "Started at", "Ended at (recorded)", "Snapshot effective end", "Category", "Source", "Approval status", "Recorded hours", "Open timer snapshot hours", "Timer state", "Pause reason", "Manual reason", "Submission number", "Auto-paused flag", "Needs review"], report.logs.map(log => [log.id, log.itemId, log.itemTitle, log.parentTitle, log.userId, log.personName, day(log.workDate), date(log.startedAt), date(log.endedAt), date(log.effectiveEnd), log.kind, log.source, log.approvalStatus, log.recordedHours, log.runningHours, log.timerState, log.pauseReason ?? "", log.reason ?? "", log.submissionNumber ?? null, log.autoPaused ? "Yes" : "No", log.needsReview ? "Yes" : "No"]));
  sheet("Delivery history", ["Submission ID", "Item ID", "Task title", "Submission number", "Developer ID", "Submitted by", "Submitted at", "Stored dev hours snapshot", "QA required", "QA result", "QA person ID", "QA by", "QA at", "Stored QA hours snapshot", "QA reason", "Fix description", "Notes", "Commit links", "Commit descriptions"], report.deliveries.map(submission => [submission.id, submission.itemId, submission.itemTitle, submission.number, submission.developerId, submission.developerName, date(submission.submittedAt), submission.devHoursSinceLast, submission.qaRequired ? "Yes" : "No", submission.qa.result, submission.qa.userId ?? null, submission.qaName, date(submission.qa.at), submission.qa.qaHours ?? 0, submission.qa.reason ?? "", submission.fixDescription ?? "", submission.note ?? "", submission.commitLinks, submission.commitDescriptions]));
  return Buffer.from(await book.xlsx.writeBuffer());
}
