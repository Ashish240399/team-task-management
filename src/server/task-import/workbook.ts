import "server-only";
import ExcelJS from "exceljs";
import { validateTaskArchive } from "./archive";
import { z } from "zod";
import { isCalendarDate } from "@/lib/domain/sprints";
import { itemSchema, ORIGIN_VALUES, PRIORITIES } from "@/lib/validation";
import { ImportValidationError, TASK_IMPORT_HEADERS as HEADERS, TASK_IMPORT_MAX_BYTES, TASK_IMPORT_MAX_ROWS, type ImportIssue, type ImportRow, type TemplateReferences } from "@/lib/task-import";

const fail = (message: string): never => { throw new ImportValidationError([{ field: "Workbook", message }]); };

const text = (value: unknown) => typeof value === "string" ? value.trim() : value == null ? "" : String(value);
const calendar = (value: unknown) => value instanceof Date && Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : text(value);
const dateSchema = z.string().refine(isCalendarDate, "Use a valid YYYY-MM-DD date");
const rowSchema = z.object({
  row: z.number(), title: itemSchema.shape.title, sprint: z.string().min(1, "Choose a sprint name").max(100),
  assigneeUsername: z.string().max(32), estimateHours: itemSchema.shape.estimateHours,
  plannedStartDate: dateSchema, plannedFinishDate: dateSchema, description: z.string().max(10000),
  priority: z.enum(PRIORITIES), qaRequired: z.boolean(), origin: z.enum(ORIGIN_VALUES),
  requestedBy: itemSchema.shape.requestedBy, requestedAt: itemSchema.shape.requestedAt,
}).refine(value => value.plannedFinishDate >= value.plannedStartDate, { path: ["plannedFinishDate"], message: "Development finish must be on or after its start" });
const fieldLabels: Record<string, string> = { title: "Title", sprint: "Sprint", assigneeUsername: "Assignee Username", estimateHours: "Estimate Hours", plannedStartDate: "Development Start", plannedFinishDate: "Development Finish", description: "Description", priority: "Priority", qaRequired: "QA Required", origin: "Origin", requestedBy: "Requested By", requestedAt: "Requested At" };

export async function parseTaskWorkbook(bytes: Buffer): Promise<ImportRow[]> {
  if (bytes.length > TASK_IMPORT_MAX_BYTES) fail("The XLSX file must be at most 2 MiB.");
  const book = new ExcelJS.Workbook();
  try { await validateTaskArchive(bytes); await book.xlsx.load(bytes as unknown as ExcelJS.Buffer); }
  catch (error) { if (error instanceof ImportValidationError) throw error; fail("Could not read this XLSX file. Download the template and save an unencrypted .xlsx workbook."); }
  if (book.worksheets.length > 20) fail("Use a workbook with at most 20 sheets.");
  const sheet = book.getWorksheet("Tasks");
  if (!sheet) return fail("The workbook must contain a Tasks sheet.");
  const header = sheet.getRow(1);
  if (header.cellCount !== HEADERS.length || HEADERS.some((name, i) => header.getCell(i + 1).value !== name)) fail(`Use the exact template headers in row 1: ${HEADERS.join(", ")}.`);
  const rows: ImportRow[] = []; const issues: ImportIssue[] = []; const keys = new Map<string, number>();
  let dataRows = 0;
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells: unknown[] = [];
    let meaningful = false;
    row.eachCell({ includeEmpty: false }, (cell, col) => {
      if (cell.value === null || typeof cell.value === "string" && !cell.value.trim()) return;
      meaningful = true;
      if (col > HEADERS.length) issues.push({ row: rowNumber, field: "Columns", message: "Remove values outside the template columns." });
      if (cell.type === ExcelJS.ValueType.Formula) issues.push({ row: rowNumber, field: HEADERS[col - 1] ?? "Cell", message: "Formulas are not allowed. Paste values instead." });
      else if (typeof cell.value === "object" && !(cell.value instanceof Date)) issues.push({ row: rowNumber, field: HEADERS[col - 1] ?? "Cell", message: "Use plain text, numbers or dates; remove links and special cell values." });
      cells[col - 1] = cell.value;
    });
    if (!meaningful) return;
    if (++dataRows > TASK_IMPORT_MAX_ROWS) return;
    const requested = cells[11] instanceof Date ? cells[11].toISOString() : text(cells[11]);
    const requestedAt = requested && (isCalendarDate(requested) ? `${requested}T00:00:00.000Z` : /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(requested) && isCalendarDate(requested.slice(0, 10)) ? requested : "invalid");
    const qa = cells[8] == null || text(cells[8]) === "" ? true : ["true", "yes"].includes(text(cells[8]).toLowerCase()) ? true : ["false", "no"].includes(text(cells[8]).toLowerCase()) ? false : cells[8];
    const parsed = rowSchema.safeParse({ row: rowNumber, title: text(cells[0]), sprint: text(cells[1]), assigneeUsername: text(cells[2]).toLowerCase(), estimateHours: cells[3], plannedStartDate: calendar(cells[4]), plannedFinishDate: calendar(cells[5]), description: text(cells[6]), priority: text(cells[7]).toLowerCase() || "medium", qaRequired: qa, origin: text(cells[9]).toLowerCase() || "original", ...(text(cells[10]) ? { requestedBy: text(cells[10]) } : {}), ...(requestedAt ? { requestedAt } : {}) });
    if (!parsed.success) { issues.push(...parsed.error.issues.map(issue => ({ row: rowNumber, field: fieldLabels[String(issue.path[0])] ?? "Row", message: issue.message }))); return; }
    const key = JSON.stringify([parsed.data.sprint.toLowerCase(), parsed.data.title.toLowerCase()]);
    if (keys.has(key)) issues.push({ row: rowNumber, field: "Title", message: `Duplicate task in this sprint; first appears on row ${keys.get(key)}.` });
    else keys.set(key, rowNumber);
    rows.push(parsed.data);
  });
  if (dataRows > TASK_IMPORT_MAX_ROWS) fail("Import at most 200 tasks at a time.");
  if (issues.length) throw new ImportValidationError(issues.slice(0, 100));
  if (!rows.length) fail("Add at least one task to the Tasks sheet. Examples are not imported.");
  return rows;
}

export async function buildTaskTemplate(references: TemplateReferences): Promise<Buffer> {
  const book = new ExcelJS.Workbook(); book.creator = "TeamTrack";
  const tasks = book.addWorksheet("Tasks", { views: [{ state: "frozen", ySplit: 1 }] });
  const instructions = book.addWorksheet("Instructions"); const examples = book.addWorksheet("Examples"); const refs = book.addWorksheet("References");
  tasks.addRow([...HEADERS]); examples.addRow([...HEADERS]);
  const widths = [38, 24, 24, 18, 22, 22, 55, 16, 18, 24, 24, 28];
  for (const sheet of [tasks, examples]) {
    widths.forEach((width, i) => { sheet.getColumn(i + 1).width = width; });
    sheet.getRow(1).height = 32; sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
    sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
    sheet.autoFilter = `A1:L${sheet === tasks ? 201 : 2}`;
  }
  const choices = (formulae: string[]): ExcelJS.DataValidation => ({ type: "list", allowBlank: true, formulae, showErrorMessage: true, errorTitle: "Choose a listed value", error: "Use a value from the dropdown or References sheet." });
  for (let i = 2; i <= 201; i++) {
    tasks.getCell(`D${i}`).numFmt = "0.00";
    for (const col of ["E", "F", "L"]) tasks.getCell(`${col}${i}`).numFmt = "yyyy-mm-dd";
    tasks.getCell(`H${i}`).dataValidation = choices(['"low,medium,high,critical"']);
    tasks.getCell(`I${i}`).dataValidation = choices(['"yes,no"']);
    tasks.getCell(`J${i}`).dataValidation = choices(['"original,late_stakeholder,late_missed"']);
    if (references.sprints.length) tasks.getCell(`B${i}`).dataValidation = choices([`'References'!$A$2:$A$${references.sprints.length + 1}`]);
    if (references.developers.length) tasks.getCell(`C${i}`).dataValidation = choices([`'References'!$D$2:$D$${references.developers.length + 1}`]);
  }
  instructions.columns = [{ width: 28 }, { width: 105 }];
  const guidance = [
    ["Task import — " + references.projectName, "Fill the Tasks sheet; keep every header in its original order. One row creates one new top-level task. Other sheets are never imported."],
    ["Required values", "Title, Sprint, Estimate Hours, Development Start, Development Finish. Keep all 12 column headers, including optional columns."],
    ["Sprint / assignee", "Copy the exact sprint name from References. Assignee Username is optional. Leave it blank for a project developer to take and start the task, or copy an active developer username from References."],
    ["Estimate Hours", "Positive number in 0.25-hour steps, at most 500. Assigned tasks must fit the assignee's capacity for the development dates. Capacity is checked when taking unassigned work."],
    ["Development dates", "YYYY-MM-DD (or Excel date cells). Both dates must be within the sprint's Development working days. Finish must be on/after start."],
    ["Optional values", "Assignee Username, Description, Priority, QA Required, Origin, Requested By, Requested At. Leave blank to use defaults."],
    ["Priority / QA Required", "Priority: low, medium (default), high, critical. QA Required: yes/true (default) or no/false."],
    ["Origin", "original (default), late_stakeholder, late_missed"],
    ["Requested By / At", "Defaults to the uploading admin and upload time. Requested At: YYYY-MM-DD or ISO timestamp with timezone; cannot be in the future."],
    ["Limits", "200 tasks per upload, 2 MiB XLSX file, 16 MiB expanded archive. No formulas, links, macros, extra columns or duplicate titles in the same sprint."],
    ["Review and confirm", "Upload, fix all row errors, review the preview, then confirm. Invalid imports create no tasks. Existing tasks are never overwritten."],
    ["File storage", "The uploaded XLSX is read in memory and discarded. The file is never saved to the database or file storage."],
  ];
  guidance.forEach(values => { const row = instructions.addRow(values); row.alignment = { wrapText: true, vertical: "top" }; row.height = 46; row.getCell(1).font = { bold: true }; });
  refs.addRow(["Sprint", "Development start", "Development finish", "Assignee Username", "Developer name"]);
  for (let i = 0; i < Math.max(references.sprints.length, references.developers.length); i++) {
    const sprint = references.sprints[i]; const developer = references.developers[i];
    refs.addRow([sprint?.name, sprint?.developmentDates[0], sprint?.developmentDates.at(-1), developer?.username, developer?.name]);
  }
  [28, 24, 24, 28, 32].forEach((width, i) => { refs.getColumn(i + 1).width = width; }); refs.getRow(1).font = { bold: true };
  const sprint = references.sprints.find(s => s.developmentDates.length);
  examples.addRow(["Example only — build login", sprint?.name ?? "Sprint 1", "", 0.25, sprint?.developmentDates[0] ?? "2026-11-30", sprint?.developmentDates[0] ?? "2026-11-30", "Copy your own tasks into the empty Tasks sheet", "medium", "yes", "original"]);
  return Buffer.from(await book.xlsx.writeBuffer());
}
