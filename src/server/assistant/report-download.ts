import "server-only";
import { z } from "zod";
import type { CurrentUser } from "@/server/auth";
import { dailyWorkReport } from "@/server/queries";
import { timesheet, scorecard, projectReport } from "@/server/insights";
import { dailyCsv } from "@/components/reports/daily-csv";
import { toCsv } from "@/lib/csv";
import { projectIssuesCsvRows, projectItemsCsvRows, qaLoopsCsvRows, scorecardCsvRows, timesheetCsvRows } from "@/lib/report-csv";
import { isCalendarDate } from "@/lib/domain/sprints";
import { defineOperation, type OperationDefinition } from "./operation-definition";
import { AssistantError } from "./policy";

const recordId = z.string().regex(/^[a-f\d]{24}$/i, "Choose an existing record");
const calendarDate = z.string().refine(isCalendarDate, "Choose a valid calendar date").meta({ format: "date" });
const dailyFields = z.object({ userId: recordId, date: calendarDate }).strict();
const rangeFields = z.object({ from: calendarDate, to: calendarDate }).strict().superRefine((value, ctx) => {
  if (value.to < value.from) ctx.addIssue({ code: "custom", path: ["to"], message: "The end date must be on or after the start date" });
  if (Date.parse(value.to) - Date.parse(value.from) > 365 * 86_400_000) ctx.addIssue({ code: "custom", path: ["to"], message: "Choose a report range of at most 366 days" });
});
const timesheetFields = rangeFields.safeExtend({ userId: recordId.optional() });
const projectFields = z.object({ projectId: recordId }).strict();

export const csvReportOperations: OperationDefinition[] = [
  defineOperation({ id: "exportDailyReportCsv", title: "Download daily report CSV", schema: dailyFields, mode: "browser", browser: "csv" }),
  defineOperation({ id: "exportTimesheetCsv", title: "Download timesheet CSV", schema: timesheetFields, mode: "browser", browser: "csv" }),
  defineOperation({ id: "exportTeamScorecardCsv", title: "Download team scorecard CSV", schema: rangeFields, mode: "browser", browser: "csv" }),
  defineOperation({ id: "exportProjectItemsCsv", title: "Download project items CSV", schema: projectFields, mode: "browser", browser: "csv" }),
  defineOperation({ id: "exportQaLoopsCsv", title: "Download QA loops CSV", schema: projectFields, mode: "browser", browser: "csv" }),
  defineOperation({ id: "exportProjectIssuesCsv", title: "Download project issues CSV", schema: projectFields, mode: "browser", browser: "csv" }),
];
const filename = (value: string) => value.replace(/[\\/:*?"<>|\r\n]/g, "_").slice(0, 180);

/** File bytes go only to the browser endpoint, never to a model tool or command history. */
export async function buildReportDownload(user: CurrentUser, operation: string, fields: Record<string, unknown>): Promise<{ filename: string; content: string }> {
  if (!user.isAdmin) throw new AssistantError("Admin access required.", 403);
  switch (operation) {
    case "exportDailyReportCsv": {
      const input = dailyFields.parse(fields);
      const report = await dailyWorkReport(user, input.userId, input.date);
      return { filename: filename(`daily-${report.user.name}-${report.date}.csv`), content: dailyCsv(report) };
    }
    case "exportTimesheetCsv": {
      const input = timesheetFields.parse(fields);
      const report = await timesheet(user, input.from, input.to, input.userId);
      return { filename: `timesheet-${input.from}-${input.to}.csv`, content: toCsv(timesheetCsvRows(report)) };
    }
    case "exportTeamScorecardCsv": {
      const input = rangeFields.parse(fields);
      return { filename: `scorecard-${input.from}-${input.to}.csv`, content: toCsv(scorecardCsvRows(await scorecard(input.from, input.to))) };
    }
    case "exportProjectItemsCsv": case "exportQaLoopsCsv": case "exportProjectIssuesCsv": {
      const input = projectFields.parse(fields);
      const report = await projectReport(user, input.projectId);
      const [suffix, rows]: [string, (string | number | null)[][]] = operation === "exportProjectItemsCsv" ? ["items", projectItemsCsvRows(report)] : operation === "exportQaLoopsCsv" ? ["qa-loop", qaLoopsCsvRows(report)] : ["issues", projectIssuesCsvRows(report.issues)];
      return { filename: filename(`${report.project.code}-${suffix}.csv`), content: toCsv(rows) };
    }
    default: throw new AssistantError("This CSV report is not supported.", 400);
  }
}
