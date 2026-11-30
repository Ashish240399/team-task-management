// @vitest-environment node
import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import { buildSprintWorkbook, sprintExportFilename } from "./sprint-export-workbook";
import type { SprintHoursInput } from "@/lib/domain/sprint-hours";
vi.mock("server-only", () => ({}));
const input = (): SprintHoursInput => ({ project: { id: "p", code: "APP", name: "App", status: "active" }, sprint: { id: "s", projectId: "p", name: "Sprint 1", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] }, timezone: "Asia/Kolkata", autoPauseHours: 10, exportedAt: new Date("2026-11-30T12:00:00Z"), people: [{ id: "dev", name: "Developer", username: "dev" }], items: [{ id: "t", parentId: null, title: '=HYPERLINK("https://example.com")', description: "Description", status: "paused", priority: "high", assigneeId: "dev", estimateHours: 3, isProposed: false }], logs: [{ id: "l", itemId: "t", userId: "dev", kind: "dev", source: "manual", approvalStatus: "approved", workDate: "2026-11-30", startedAt: new Date("2026-11-30T06:00:00Z"), endedAt: new Date("2026-11-30T07:30:00Z"), durationMin: 90, reason: "Meeting" }], submissions: [], events: [] });
function cell(sheet: ExcelJS.Worksheet, header: string, row = 2) {
  const column = (sheet.getRow(1).values as string[]).indexOf(header);
  expect(column, `Missing workbook column: ${header}`).toBeGreaterThan(0);
  return sheet.getRow(row).getCell(column);
}
it("writes five usable XLSX sheets with numeric hours, local Excel dates and literal user text", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await buildSprintWorkbook(input()) as unknown as ExcelJS.Buffer);
  expect(book.worksheets.map(sheet => sheet.name)).toEqual(["Sprint summary", "Work items", "People totals", "Time logs", "Delivery history"]);
  const items = book.getWorksheet("Work items")!;
  expect(cell(items, "Title").value).toBe('=HYPERLINK("https://example.com")');
  expect(cell(items, "Title").type).toBe(ExcelJS.ValueType.String);
  expect(cell(items, "Status").value).toBe("Paused");
  expect(cell(items, "Approved total hours").value).toBe(1.5);
  expect(cell(items, "First work started").value).toEqual(new Date("2026-11-30T11:30:00Z"));
  expect(cell(items, "Completed at").value).toBeNull();
  expect(cell(book.getWorksheet("Time logs")!, "Manual reason").value).toBe("Meeting");
  for (const sheet of book.worksheets) {
    expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(sheet.autoFilter).toBeTruthy();
  }
  const values = book.getWorksheet("Sprint summary")!.getSheetValues();
  expect(values).toContainEqual([undefined, "Timezone", "Asia/Kolkata"]);
  expect(values).toContainEqual([undefined, "Approved actual hours", 1.5]);
});
it("produces an empty sprint workbook with all sheet headings and zero totals", async () => {
  const data = input(); data.items = []; data.logs = [];
  const book = new ExcelJS.Workbook(); await book.xlsx.load(await buildSprintWorkbook(data) as unknown as ExcelJS.Buffer);
  expect(book.getWorksheet("Work items")!.rowCount).toBe(1);
  expect(book.getWorksheet("Sprint summary")!.getSheetValues()).toContainEqual([undefined, "Approved actual hours", 0]);
});
it("uses a bounded ASCII filename without path or header injection", () => {
  const name = sprintExportFilename('P/\r\n"', "Sprint / 1 — Accounts");
  expect(name).toMatch(/\.xlsx$/);
  expect(name).not.toMatch(/[\\/\r\n"\u0080-\uffff]/);
  expect(name.length).toBeLessThan(180);
});
it("keeps open timer dates separate and exposes stored status and override evidence", async () => {
  const data = input(); data.logs[0].endedAt = null; data.logs[0].source = "timer"; data.logs[0].durationMin = 0;
  const at = new Date("2026-11-30T10:00:00Z");
  data.events = [{ itemId: "t", actorId: "dev", action: "status_override", at, toStatus: "paused" }];
  const book = new ExcelJS.Workbook(); await book.xlsx.load(await buildSprintWorkbook(data) as unknown as ExcelJS.Buffer);
  const items = book.getWorksheet("Work items")!;
  expect(cell(items, "First work started").value).toBeNull();
  expect(cell(items, "Open timer started (snapshot)").value).toEqual(new Date("2026-11-30T11:30:00Z"));
  expect(cell(items, "Stored status").value).toBe("Paused");
  expect(cell(items, "Latest override by").value).toBe("Developer");
});
