import "server-only";
import ExcelJS from "exceljs";
import { buildSprintHoursReport, type SprintHoursInput } from "@/lib/domain/sprint-hours";

export function sprintExportFilename(projectCode: string, sprintName: string) {
  const safe = (text: string) => text.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").trim().slice(0, 65) || "sprint";
  return `${safe(projectCode)}-${safe(sprintName)}-hours.xlsx`;
}

/** One tracking table. Each task/subtask contributes its own recorded development hours once. */
export async function buildSprintWorkbook(input: SprintHoursInput): Promise<Buffer> {
  const report = buildSprintHoursReport(input);
  const book = new ExcelJS.Workbook(); book.creator = "TeamTrack"; book.created = input.exportedAt;
  // ExcelJS 4 writes pageSetUpPr before outlinePr when fitToPage is enabled,
  // violating CT_SheetPr's sequence and making Excel request workbook repair.
  const sheet = book.addWorksheet("Sprint Tasks", { views: [{ state: "frozen", ySplit: 1 }], properties: { outlineProperties: { summaryBelow: false, summaryRight: false } }, pageSetup: { orientation: "landscape" } });
  const headers = ["Project Name", "Project Start Date", "Project End Date", "Sprint", "Sprint Start Date", "Sprint End Date", "Tasks", "Developer worked on", "Estimated time(hr)", "Completed time(hr)", "Status of the Task"];
  const day = (value?: string | Date | null) => {
    if (!value) return null;
    const date = typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10);
    return new Date(`${date}T00:00:00Z`);
  };
  const byId = new Map(report.items.map(item => [item.id, item]));
  const names = new Map(report.people.map(person => [person.id, person.name]));
  const ordered: { item: typeof report.items[number]; depth: number }[] = [];
  const visited = new Set<string>();
  const visit = (item: typeof report.items[number], depth: number) => {
    if (visited.has(item.id)) return;
    visited.add(item.id); ordered.push({ item, depth });
    report.items.filter(child => child.parentId === item.id).forEach(child => visit(child, depth + 1));
  };
  report.items.filter(item => !item.parentId || !byId.has(item.parentId)).forEach(item => visit(item, 0));
  report.items.forEach(item => visit(item, 0)); // Preserve malformed legacy rows instead of silently losing them.
  const rows = ordered.map(({ item }) => {
    const developerIds = [...new Set([
      ...report.logs.filter(log => log.itemId === item.id && log.approvalStatus === "approved" && ["dev", "rework"].includes(log.kind)).map(log => log.userId),
      ...report.deliveries.filter(delivery => delivery.itemId === item.id).map(delivery => delivery.developerId),
    ])];
    const hasApprovedChildren = report.items.some(child => child.parentId === item.id && !child.isProposed);
    return [input.project.name, day(input.project.startDate), day(input.project.deadline), input.sprint.name, day(input.sprint.startDate), day(input.sprint.workingDates.at(-1)),
      `${item.parentId ? "↳ " : ""}${item.title}`, developerIds.map(id => names.get(id) ?? `Unavailable (${id})`).join("; "),
      hasApprovedChildren ? null : item.estimateHours, item.devHours + item.reworkHours, item.isProposed ? `Proposed — ${item.statusLabel}` : item.statusLabel];
  });
  const widths = [26, 18, 18, 25, 18, 18, 54, 30, 22, 22, 24];
  sheet.columns = headers.map((header, index) => ({ header, width: widths[index] }));
  // Excel tables cannot contain merged cells. Keep the task table in G:K,
  // alongside the combined project/sprint details in A:F.
  if (rows.length) sheet.addTable({ name: "SprintTasks", ref: "G1", headerRow: true, totalsRow: false, style: { theme: "TableStyleMedium2", showRowStripes: true }, columns: headers.slice(6).map(name => ({ name, filterButton: true })), rows: rows.map(row => row.slice(6)) });
  else sheet.autoFilter = "G1:K1";
  sheet.getRow(1).height = 34;
  sheet.getRow(1).eachCell(cell => { cell.font = { name: "Aptos", bold: true, color: { argb: "FFFFFFFF" } }; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF17365D" } }; cell.alignment = { vertical: "middle", wrapText: true }; });
  ordered.forEach(({ item, depth }, index) => {
    const row = sheet.getRow(index + 2);
    row.outlineLevel = Math.min(depth, 7);
    row.eachCell(cell => { cell.font = { name: "Aptos", size: 10, bold: depth === 0 && report.items.some(child => child.parentId === item.id) }; cell.alignment = { vertical: "top", wrapText: true }; });
    for (const column of [2, 3, 5, 6]) row.getCell(column).numFmt = "dd mmm yyyy";
    for (const column of [9, 10]) row.getCell(column).numFmt = "0.00";
    // Avoid cell notes: ExcelJS 4 emits their legacyDrawing after tableParts,
    // which violates CT_Worksheet's sequence when this sheet contains a table.
  });
  if (rows.length) for (let column = 1; column <= 6; column++) {
    if (rows.length > 1) sheet.mergeCells(2, column, rows.length + 1, column);
    const cell = sheet.getRow(2).getCell(column);
    cell.value = rows[0][column - 1];
    cell.font = { name: "Aptos", size: 10, bold: column === 1 || column === 4 };
    cell.alignment = { vertical: "middle", wrapText: true };
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}
