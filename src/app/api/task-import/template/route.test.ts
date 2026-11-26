// @vitest-environment node
import { expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ identity: vi.fn(), references: vi.fn() }));
vi.mock("@/server/assistant/identity", () => ({ assistantIdentity: m.identity, verifyAssistantIdentity: vi.fn() }));
vi.mock("@/server/task-import/context", () => ({ importTemplateReferences: m.references }));
import { GET } from "./route";
it("returns a real XLSX template containing the selected project's reference list", async () => {
  m.references.mockResolvedValue({ projectName: "Demo", sprints: [], developers: [{ name: "Dev", username: "dev" }] });
  const response = await GET(new Request("http://localhost/api/task-import/template?projectId=aaaaaaaaaaaaaaaaaaaaaaaa"));
  expect(response.status).toBe(200); expect(response.headers.get("content-disposition")).toContain(".xlsx"); expect(response.headers.get("cache-control")).toBe("no-store");
  const book = new ExcelJS.Workbook(); await book.xlsx.load(await response.arrayBuffer()); expect(book.getWorksheet("References")!.getCell("D2").value).toBe("dev");
});
