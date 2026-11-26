// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import ExcelJS from "exceljs";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ service: vi.fn(), preview: vi.fn(), confirm: vi.fn(), cancel: vi.fn() }));
vi.mock("@/server/task-import/runtime", () => ({ taskImportService: m.service }));
import { POST, PATCH } from "./route";
import { ImportError } from "@/server/task-import/service";
import { AssistantError } from "@/server/assistant/policy";
const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa", draftId = "11111111-1111-4111-8111-111111111111";
async function workbook() { const book = new ExcelJS.Workbook(); const sheet = book.addWorksheet("Tasks"); sheet.addRow(["Title", "Sprint", "Assignee Username", "Estimate Hours", "Development Start", "Development Finish", "Description", "Priority", "QA Required", "Origin", "Requested By", "Requested At"]); sheet.addRow(["Login", "Sprint 1", "dev", 2, "2026-11-30", "2026-11-30"]); return Buffer.from(await book.xlsx.writeBuffer()); }
async function upload(options: { origin?: string; name?: string; bytes?: Buffer; project?: string } = {}) { const form = new FormData(); form.set("projectId", options.project ?? projectId); form.set("file", new Blob([new Uint8Array(options.bytes ?? await workbook())]), options.name ?? "tasks.xlsx"); return new Request("http://localhost/api/task-import", { method: "POST", headers: { origin: options.origin ?? "http://localhost" }, body: form }); }
const decide = (body: unknown) => new Request("http://localhost/api/task-import", { method: "PATCH", headers: { origin: "http://localhost", "content-type": "application/json" }, body: JSON.stringify(body) });
beforeEach(() => { vi.resetAllMocks(); m.service.mockResolvedValue({ preview: m.preview, confirm: m.confirm, cancel: m.cancel }); m.preview.mockResolvedValue({ id: draftId, rows: [] }); m.confirm.mockResolvedValue({ id: draftId, count: 1 }); });
it("parses multipart XLSX into task fields before creating a review preview", async () => {
  const response = await POST(await upload()); expect(response.status).toBe(200);
  expect(m.preview).toHaveBeenCalledWith(projectId, [expect.objectContaining({ title: "Login", estimateHours: 2 })], undefined);
  expect(m.confirm).not.toHaveBeenCalled();
});
it("rejects corrupt workbooks with actionable issues and no preview or task writes", async () => {
  const response = await POST(await upload({ bytes: Buffer.from("broken") })); expect(response.status).toBe(422); expect((await response.json()).issues[0].field).toBe("Workbook"); expect(m.preview).not.toHaveBeenCalled();
});
it("enforces same-origin multipart requests, filename type and project selectors", async () => {
  expect((await POST(await upload({ origin: "https://evil.test" }))).status).toBe(403);
  expect((await POST(await upload({ name: "tasks.csv" }))).status).toBe(400);
  expect((await POST(await upload({ project: "bad" }))).status).toBe(400);
  expect(m.preview).not.toHaveBeenCalled();
});
it("bounds actual request bytes as well as declared content length", async () => {
  const request = new Request("http://localhost/api/task-import", { method: "POST", headers: { origin: "http://localhost", "content-type": "multipart/form-data; boundary=xx" }, body: new Uint8Array(2 * 1024 * 1024 + 40000) });
  expect((await POST(request)).status).toBe(413);
  const declared = new Request("http://localhost/api/task-import", { method: "POST", headers: { origin: "http://localhost", "content-type": "multipart/form-data; boundary=xx", "content-length": "9999999" }, body: "short" });
  expect((await POST(declared)).status).toBe(413);
});
it("keeps authentication and session clearing at the HTTP boundary", async () => {
  m.service.mockRejectedValueOnce(new AssistantError("Session ended", 401)); const r = await POST(await upload()); expect(r.status).toBe(401); expect(r.headers.get("set-cookie")).toContain("tt_session=");
  m.service.mockRejectedValueOnce(new AssistantError("Admin only", 403)); expect((await POST(await upload())).status).toBe(403);
});
it("confirms only an owned draft ID and cancels without invoking confirmation", async () => {
  const confirmed = await PATCH(decide({ draftId, decision: "confirm" })); expect(await confirmed.json()).toEqual({ receipt: { id: draftId, count: 1 } }); expect(m.confirm).toHaveBeenCalledWith(draftId);
  expect((await PATCH(decide({ draftId, decision: "cancel" }))).status).toBe(200); expect(m.cancel).toHaveBeenCalledWith(draftId);
  expect((await PATCH(decide({ draftId, decision: "confirm", rows: [{ title: "tampered" }] }))).status).toBe(400);
});
it("uses uncached safe errors and does not leak raw database failures", async () => {
  m.confirm.mockRejectedValueOnce(new ImportError("Preview expired", 409)); expect((await PATCH(decide({ draftId, decision: "confirm" }))).status).toBe(409);
  m.confirm.mockRejectedValueOnce(new Error("mongodb://secret_password@host")); const response = await PATCH(decide({ draftId, decision: "confirm" })); expect(response.status).toBe(502); expect(await response.text()).not.toContain("secret_password"); expect(response.headers.get("cache-control")).toBe("no-store");
});

it("uses the browser-facing Host when Next constructs an internal localhost request URL", async () => {
  const original = await upload();
  const forwarded = new Request(original.url, { method: "POST", headers: { origin: "http://127.0.0.1", host: "127.0.0.1", "content-type": original.headers.get("content-type")! }, body: await original.arrayBuffer() });
  expect((await POST(forwarded)).status).toBe(200);
  const attack = new Request("http://localhost/api/task-import", { method: "POST", headers: { origin: "https://evil.test", host: "127.0.0.1", "content-type": "application/json" }, body: "{}" });
  expect((await POST(attack)).status).toBe(403);
});
