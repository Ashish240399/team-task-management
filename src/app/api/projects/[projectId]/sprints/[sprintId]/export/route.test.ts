// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ user: vi.fn(), load: vi.fn(), workbook: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ getCurrentUser: m.user }));
vi.mock("@/server/sprint-export-data", () => ({ loadSprintExport: m.load, SprintExportError: class extends Error { constructor(message: string, public status: number) { super(message); } } }));
vi.mock("@/server/sprint-export-workbook", () => ({ buildSprintWorkbook: m.workbook, sprintExportFilename: () => "APP-Sprint-1-hours.xlsx" }));
import { GET } from "./route";
import { SprintExportError } from "@/server/sprint-export-data";
const ctx = { params: Promise.resolve({ projectId: "project", sprintId: "sprint" }) };
beforeEach(() => { vi.clearAllMocks(); m.user.mockResolvedValue({ id: "pm", roles: ["product_manager"], isAdmin: false }); m.load.mockResolvedValue({ project: { code: "APP" }, sprint: { name: "Sprint 1" } }); m.workbook.mockResolvedValue(Buffer.from("xlsx-bytes")); });
it("downloads a private XLSX for a PM without using mutation or Assistant authorization", async () => {
  const response = await GET(new Request("https://example.com/export"), ctx);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  expect(response.headers.get("content-disposition")).toContain('attachment; filename="APP-Sprint-1-hours.xlsx"');
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.text()).toBe("xlsx-bytes");
});
it("returns 401 when signed out and 403 for developer/QA direct requests", async () => {
  m.user.mockResolvedValue(null);
  expect((await GET(new Request("https://example.com/export"), ctx)).status).toBe(401);
  for (const role of ["member", "qa"]) { m.user.mockResolvedValue({ roles: [role], isAdmin: false }); expect((await GET(new Request("https://example.com/export"), ctx)).status).toBe(403); }
  expect(m.load).not.toHaveBeenCalled();
});
it("returns scoped not-found errors without generating a workbook", async () => {
  m.load.mockRejectedValue(new SprintExportError("Sprint not found in this project.", 404));
  expect((await GET(new Request("https://example.com/export"), ctx)).status).toBe(404);
  expect(m.workbook).not.toHaveBeenCalled();
});
