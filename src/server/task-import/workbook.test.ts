// @vitest-environment node
import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip";
import { buildTaskTemplate, parseTaskWorkbook } from "./workbook";
vi.mock("server-only", () => ({}));
const headers = ["Title", "Sprint", "Assignee Username", "Estimate Hours", "Development Start", "Development Finish", "Description", "Priority", "QA Required", "Origin", "Requested By", "Requested At"];
const row = ["Build login", "Sprint 1", "dev.one", 2.25, "2026-11-30", "2026-12-01", "Acceptance criteria", "high", "yes", "original", "Admin", "2026-11-20"];
async function file(rows: unknown[][] = [row], columns = headers) {
  const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet("Tasks");
  sheet.addRow(columns); rows.forEach(r => sheet.addRow(r));
  return Buffer.from(await book.xlsx.writeBuffer());
}
it("reads the standard workbook into normalized task fields with physical Excel row numbers", async () => {
  expect(await parseTaskWorkbook(await file())).toEqual([{ row: 2, title: "Build login", sprint: "Sprint 1", assigneeUsername: "dev.one", estimateHours: 2.25, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01", description: "Acceptance criteria", priority: "high", qaRequired: true, origin: "original", requestedBy: "Admin", requestedAt: "2026-11-20T00:00:00.000Z" }]);
});
it("accepts blank assignee cells", async () => {
  const cells = [...row]; cells[2] = "";
  expect(await parseTaskWorkbook(await file([cells]))).toEqual([expect.objectContaining({ assigneeUsername: "" })]);
});
it("downloads an empty input template with instructions, separate examples and project references", async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load((await buildTaskTemplate({ projectName: "Demo", sprints: [{ name: "Sprint 1", developmentDates: ["2026-11-30", "2026-12-01"] }], developers: [{ name: "Developer", username: "dev.one" }] })) as unknown as ExcelJS.Buffer);
  expect(book.worksheets.map(s => s.name)).toEqual(["Tasks", "Instructions", "Examples", "References"]);
  expect(book.getWorksheet("Tasks")!.getRow(1).values).toEqual([undefined, ...headers]);
  expect(book.getWorksheet("Tasks")!.getRow(2).getCell(1).value).toBeNull();
  expect(book.getWorksheet("Tasks")!.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
  expect(book.getWorksheet("References")!.getCell("A2").value).toBe("Sprint 1");
  expect(book.getWorksheet("References")!.getCell("D2").value).toBe("dev.one");
  await expect(parseTaskWorkbook(Buffer.from(await book.xlsx.writeBuffer()))).rejects.toThrow(/at least one task/i);
});
it("normalizes Excel date cells without a local timezone shift and ignores blank formatted rows", async () => {
  const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet("Tasks");
  sheet.addRow(headers); sheet.addRow([]); sheet.addRow([...row.slice(0, 4), new Date("2026-11-30T00:00:00Z"), new Date("2026-12-01T00:00:00Z")]);
  sheet.getCell("A5000").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFF" } };
  const result = await parseTaskWorkbook(Buffer.from(await book.xlsx.writeBuffer()));
  expect(result[0]).toMatchObject({ row: 3, plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01", priority: "medium", qaRequired: true, origin: "original" });
  expect(result).toHaveLength(1);
});
it.each([
  [0, "", /row 2.*title/i], [3, 0, /row 2.*estimate/i], [3, 1.1, /0.25/], [3, "two", /estimate/i],
  [4, "2026-02-30", /development start/i], [5, "2026-11-29", /finish/i], [7, "urgent", /priority/i], [8, "maybe", /qa required/i], [9, "unknown", /origin/i], [11, "2100-01-01", /requested/i],
])("rejects invalid field %s with row and field guidance", async (index, value, message) => {
  const cells: unknown[] = [...row]; cells[index as number] = value;
  await expect(parseTaskWorkbook(await file([cells]))).rejects.toThrow(message as RegExp);
});
it("rejects missing, duplicate or unknown headers instead of shifting task columns", async () => {
  await expect(parseTaskWorkbook(await file([row], headers.slice(1)))).rejects.toThrow(/header/i);
  await expect(parseTaskWorkbook(await file([row], [...headers, "Title"]))).rejects.toThrow(/header/i);
  await expect(parseTaskWorkbook(await file([row], [...headers, "Status"]))).rejects.toThrow(/header/i);
});
it("rejects formulas even when a cached value looks valid", async () => {
  await expect(parseTaskWorkbook(await file([[...row.slice(0, 3), { formula: "1+1", result: 2 }, ...row.slice(4)]]))).rejects.toThrow(/row 2.*formula/i);
});
it("rejects duplicate task keys and preserves the first and duplicate row numbers", async () => {
  await expect(parseTaskWorkbook(await file([row, [...row]]))).rejects.toThrow(/row 3.*duplicate.*2/i);
});
it("accepts exactly 200 tasks and rejects a 201st task", async () => {
  const rows = Array.from({ length: 200 }, (_, i) => [`Task ${i}`, ...row.slice(1)]);
  expect(await parseTaskWorkbook(await file(rows))).toHaveLength(200);
  await expect(parseTaskWorkbook(await file([...rows, ["Task 201", ...row.slice(1)]]))).rejects.toThrow(/200/);
});
it("rejects corrupt, non-XLSX and oversized inputs", async () => {
  await expect(parseTaskWorkbook(Buffer.from("not a workbook"))).rejects.toThrow(/xlsx/i);
  await expect(parseTaskWorkbook(Buffer.alloc(2 * 1024 * 1024 + 1))).rejects.toThrow(/2 MiB/);
});
it("rejects meaningful values outside the template columns", async () => {
  await expect(parseTaskWorkbook(await file([[...row, "hidden extra task data"]]))).rejects.toThrow(/row 2.*column/i);
});
it("rejects compressed expansion beyond the allowed size before parsing workbook XML", async () => {
  const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet("Tasks"); sheet.addRow(headers);
  for (let i = 0; i < 600; i++) sheet.addRow([`${i}:` + "x".repeat(30000)]);
  const bytes = Buffer.from(await book.xlsx.writeBuffer());
  expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
  await expect(parseTaskWorkbook(bytes)).rejects.toThrow(/expanded|archive/i);
});

it.each(["whitespace", "single quotes", "encoded digits", "huge column"])("enforces coordinate bounds with XML %s before ExcelJS reads rows", async kind => {
  const zip = await JSZip.loadAsync(await file());
  let xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  if (kind === "whitespace") xml = xml.replace(/r="2"/g, 'r = "10001"').replace(/r="([A-L])2"/g, 'r = "$110001"');
  if (kind === "single quotes") xml = xml.replace(/r="2"/g, "r='10001'").replace(/r="([A-L])2"/g, "r='$110001'");
  if (kind === "encoded digits") xml = xml.replace(/r="2"/g, 'r="&#49;0001"').replace(/r="([A-L])2"/g, 'r="$1&#49;0001"');
  if (kind === "huge column") xml = xml.replace('r="A2"', "r = 'AG2'");
  zip.file("xl/worksheets/sheet1.xml", xml);
  await expect(parseTaskWorkbook(await zip.generateAsync({ type: "nodebuffer" }))).rejects.toThrow(/10,000|32 columns/);
});
it.each(["mergeCell", "dataValidation"])("bounds %s ranges that could expand into excessive cell allocations", async tag => {
  const zip = await JSZip.loadAsync(await file()); let xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  const node = tag === "mergeCell" ? `<mergeCells count="1"><mergeCell ref = 'A3:A10001'/></mergeCells>` : `<dataValidations count="1"><dataValidation type="list" sqref = 'A3:A10001'><formula1>"yes,no"</formula1></dataValidation></dataValidations>`;
  xml = xml.replace('</worksheet>', node + '</worksheet>'); zip.file("xl/worksheets/sheet1.xml", xml);
  await expect(parseTaskWorkbook(await zip.generateAsync({ type: "nodebuffer" }))).rejects.toThrow(/10,000|32 columns/);
});
it("bounds workbook named ranges before ExcelJS allocates their cell matrix", async () => {
  const zip = await JSZip.loadAsync(await file()); const xml = await zip.file("xl/workbook.xml")!.async("string");
  zip.file("xl/workbook.xml", xml.replace('</workbook>', '<definedNames><definedName name="Oversized">Tasks!$A$1:$A$10001</definedName></definedNames></workbook>'));
  await expect(parseTaskWorkbook(await zip.generateAsync({ type: "nodebuffer" }))).rejects.toThrow(/10,000|32 columns/);
});
