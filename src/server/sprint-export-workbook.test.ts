// @vitest-environment node
import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { SaxesParser } from "saxes";
import { buildSprintWorkbook, sprintExportFilename } from "./sprint-export-workbook";
import type { SprintHoursInput } from "@/lib/domain/sprint-hours";
vi.mock("server-only", () => ({}));

const headers = ["Project Name", "Project Start Date", "Project End Date", "Sprint", "Sprint Start Date", "Sprint End Date", "Tasks", "Developer worked on", "Estimated time(hr)", "Completed time(hr)", "Status of the Task"];
const input = (): SprintHoursInput => ({
  project: { id: "p", code: "APP", name: "App", status: "active", startDate: new Date("2026-11-01T00:00:00Z"), deadline: new Date("2026-12-31T00:00:00Z") },
  sprint: { id: "s", projectId: "p", name: "Sprint 1", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] },
  timezone: "Asia/Kolkata", autoPauseHours: 10, exportedAt: new Date("2026-11-30T12:00:00Z"),
  people: [{ id: "dev", name: "Developer", username: "dev" }, { id: "qa", name: "Tester", username: "qa" }],
  items: [{ id: "t", parentId: null, title: '=HYPERLINK("https://example.com")', description: "Description", status: "paused", priority: "high", assigneeId: "dev", estimateHours: 3, isProposed: false }],
  logs: [{ id: "l", itemId: "t", userId: "dev", kind: "dev", source: "manual", approvalStatus: "approved", workDate: "2026-11-30", startedAt: new Date("2026-11-30T06:00:00Z"), endedAt: new Date("2026-11-30T07:30:00Z"), durationMin: 90 }], submissions: [], events: [],
});
async function workbook(data = input()) { const book = new ExcelJS.Workbook(); await book.xlsx.load(await buildSprintWorkbook(data) as unknown as ExcelJS.Buffer); return book; }

it.each([false, true])("writes schema-ordered sheet properties for Excel (empty sprint: %s)", async empty => {
  const data = input();
  if (empty) { data.items = []; data.logs = []; }
  const zip = await JSZip.loadAsync(await buildSprintWorkbook(data));
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const children: string[] = [];
  const stack: string[] = [];
  const parser = new SaxesParser();
  parser.on("opentag", tag => {
    if (stack.at(-1) === "sheetPr") children.push(tag.name);
    stack.push(tag.name);
  });
  parser.on("closetag", () => { stack.pop(); });
  parser.write(xml).close();
  // ISO/IEC 29500 CT_SheetPr requires tabColor, outlinePr, pageSetUpPr, in that order.
  const schemaOrder = ["tabColor", "outlinePr", "pageSetUpPr"];
  expect(children).toEqual(schemaOrder.filter(name => children.includes(name)));
});

it("writes schema-ordered worksheet elements when subtasks leave a parent estimate blank", async () => {
  const data = input();
  data.items.push({ ...data.items[0], id: "child", parentId: "t", title: "Subtask" });
  const zip = await JSZip.loadAsync(await buildSprintWorkbook(data));
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const children: string[] = [];
  const stack: string[] = [];
  const parser = new SaxesParser();
  parser.on("opentag", tag => {
    if (stack.at(-1) === "worksheet") children.push(tag.name);
    stack.push(tag.name);
  });
  parser.on("closetag", () => { stack.pop(); });
  parser.write(xml).close();
  // CT_Worksheet places legacyDrawing (cell notes) before tableParts.
  const schemaOrder = ["sheetPr", "dimension", "sheetViews", "sheetFormatPr", "cols", "sheetData", "autoFilter", "mergeCells", "pageMargins", "pageSetup", "legacyDrawing", "tableParts"];
  expect(children).toEqual(schemaOrder.filter(name => children.includes(name)));
});

it("exports one table with the requested columns, project/sprint dates and numeric hours", async () => {
  const book = await workbook();
  expect(book.worksheets.map(sheet => sheet.name)).toEqual(["Sprint Tasks"]);
  const sheet = book.worksheets[0];
  expect(sheet.getRow(1).values).toEqual([undefined, ...headers]);
  expect(sheet.columnCount).toBe(11); expect(sheet.rowCount).toBe(2);
  expect(sheet.getRow(2).values).toEqual([undefined, "App", new Date("2026-11-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z"), "Sprint 1", new Date("2026-11-30T00:00:00Z"), new Date("2026-12-11T00:00:00Z"), '=HYPERLINK("https://example.com")', "Developer", 3, 1.5, "Paused"]);
  expect(sheet.getCell("G2").type).toBe(ExcelJS.ValueType.String);
  expect(sheet.getCell("J2").type).toBe(ExcelJS.ValueType.Number);
  expect(sheet.getTable("SprintTasks").name).toBe("SprintTasks");
  expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
});
it("combines project and sprint details once while keeping task rows independently filterable", async () => {
  const data = input();
  data.items.push({ ...data.items[0], id: "child", parentId: "t", title: "Subtask" }, { ...data.items[0], id: "other", title: "Another task" });
  const buffer = await buildSprintWorkbook(data);
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  const sheet = book.worksheets[0];
  for (const column of ["A", "B", "C", "D", "E", "F"]) {
    expect(sheet.getCell(`${column}3`).isMerged).toBe(true);
    expect(sheet.getCell(`${column}4`).master.address).toBe(`${column}2`);
  }
  expect(sheet.getCell("A2").value).toBe("App");
  expect(sheet.getCell("D2").value).toBe("Sprint 1");
  expect(sheet.getCell("B2").value).toEqual(new Date("2026-11-01T00:00:00Z"));
  expect(sheet.getCell("F2").value).toEqual(new Date("2026-12-11T00:00:00Z"));
  expect(sheet.getCell("G3").isMerged).toBe(false);
  expect(sheet.getCell("G3").value).toBe("↳ Subtask");
  const zip = await JSZip.loadAsync(buffer);
  const tableXml = await zip.file("xl/tables/table1.xml")!.async("string");
  // Native Excel tables cannot contain merged cells: filter only the task columns.
  expect(tableXml).toContain('ref="G1:K4"');
});
it("shows subtasks beneath their parent and counts parent history and child hours once", async () => {
  const data = input(); const parent = { ...data.items[0], title: "Feature" };
  const child = { ...parent, id: "child", parentId: "t", title: "API", estimateHours: 2 };
  data.items = [child, { ...parent, id: "other", title: "Other task" }, parent];
  data.logs.push({ ...data.logs[0], id: "child-log", itemId: "child", durationMin: 60 });
  const sheet = (await workbook(data)).worksheets[0];
  const rows = [2, 3, 4].map(index => sheet.getRow(index));
  const parentRow = rows.find(row => row.getCell(7).value === "Feature")!;
  const childRow = sheet.getRow(parentRow.number + 1);
  expect(childRow.getCell(7).value).toBe("↳ API");
  expect(childRow.outlineLevel).toBe(1);
  expect(sheet.properties.outlineProperties.summaryBelow).toBe(false);
  expect(parentRow.getCell(9).value).toBeNull();
  expect(parentRow.getCell(10).value).toBe(1.5);
  expect(childRow.getCell(9).value).toBe(2);
  expect(childRow.getCell(10).value).toBe(1);
  expect(rows.reduce((sum, row) => sum + Number(row.getCell(10).value ?? 0), 0)).toBe(2.5);
});
it("uses actual developers and development/rework hours without attributing QA or unapproved time", async () => {
  const data = input(); data.items[0].assigneeId = "someone-else";
  data.logs.push({ ...data.logs[0], id: "qa-log", userId: "qa", kind: "qa", durationMin: 120 }, { ...data.logs[0], id: "rework", kind: "rework", durationMin: 30 }, { ...data.logs[0], id: "pending", userId: "qa", approvalStatus: "pending", durationMin: 180 }, { ...data.logs[0], id: "running", endedAt: null, durationMin: 0 });
  const sheet = (await workbook(data)).worksheets[0];
  expect(sheet.getCell("H2").value).toBe("Developer");
  expect(sheet.getCell("J2").value).toBe(2);
});
it("keeps a missing-parent subtask visible without grouping it beneath an unrelated task", async () => {
  const data = input(); data.items[0].title = "Parent";
  data.items.push({ ...data.items[0], id: "child", parentId: "t", title: "Child" }, { ...data.items[0], id: "orphan", parentId: "outside-sprint", title: "Other sprint subtask" });
  const sheet = (await workbook(data)).worksheets[0];
  expect(sheet.getCell("G3").value).toBe("↳ Child");
  expect(sheet.getRow(3).outlineLevel).toBe(1);
  expect(sheet.getCell("G4").value).toBe("↳ Other sprint subtask");
  expect(sheet.getRow(4).outlineLevel).toBe(0);
  expect(sheet.getRow(4).hidden).toBe(false);
});
it("preserves unstarted tasks, zero-hour handover submitters and proposal status", async () => {
  const data = input(); data.logs = []; data.items[0].status = "todo";
  data.items.push({ ...data.items[0], id: "proposal", title: "Suggestion", isProposed: true });
  data.submissions = [{ id: "submission", itemId: "t", number: 1, developerId: "dev", submittedAt: new Date("2026-11-30T10:00:00Z"), devHoursSinceLast: 0, qaRequired: false, qa: { result: "not_required" } }];
  const sheet = (await workbook(data)).worksheets[0];
  expect(sheet.getCell("H2").value).toBe("Developer");
  expect(sheet.getCell("J2").value).toBe(0);
  expect(sheet.getCell("K2").value).toBe("To Do");
  expect(sheet.getCell("K3").value).toMatch(/Proposed/);
});
it("returns just the same table headings for an empty sprint", async () => {
  const data = input(); data.items = []; data.logs = [];
  const book = await workbook(data);
  expect(book.worksheets).toHaveLength(1);
  expect(book.worksheets[0].getRow(1).values).toEqual([undefined, ...headers]);
  expect(book.worksheets[0].rowCount).toBe(1);
});
it("uses a bounded ASCII filename without path or header injection", () => {
  const name = sprintExportFilename('P/\r\n"', "Sprint / 1 — Accounts");
  expect(name).toMatch(/\.xlsx$/); expect(name).not.toMatch(/[\\/\r\n"\u0080-\uffff]/); expect(name.length).toBeLessThan(180);
});
