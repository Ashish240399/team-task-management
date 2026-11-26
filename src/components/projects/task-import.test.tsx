import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TaskImportPanel } from "./task-import";
const m = vi.hoisted(() => ({ fetch: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ authenticatedFetch: m.fetch }));
const projectId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const preview = { id: "11111111-1111-4111-8111-111111111111", projectId, projectName: "Demo", expiresAt: "2030-01-01T00:00:00Z", rows: [{ row: 2, sprint: "Sprint 1", assigneeUsername: "dev", input: { title: "Build login", estimateHours: 2, description: "Accept valid logins", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30", qaRequired: true, priority: "medium", origin: "original", requestedBy: "Admin", requestedAt: "2026-11-26T00:00:00Z" } }] };
const response = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body });
async function upload() { await userEvent.upload(screen.getByLabelText("Task workbook (.xlsx)"), new File(["xlsx"], "tasks.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); await userEvent.click(screen.getByRole("button", { name: "Review workbook" })); }
beforeEach(() => { vi.resetAllMocks(); });
it("shows all workbook headers before upload and labels unassigned preview rows", async () => {
  render(<TaskImportPanel projectId={projectId} />);
  expect(screen.getAllByRole("columnheader")).toHaveLength(12);
  expect(screen.getByText(/Assignee Username is optional/)).toBeInTheDocument();
  m.fetch.mockResolvedValueOnce(response({ preview: { ...preview, rows: [{ ...preview.rows[0], assigneeUsername: "" }] } }));
  await upload();
  expect(await screen.findByText(/Row 2 · Sprint 1 · Unassigned/)).toBeInTheDocument();
});
it("shows task review and waits for explicit confirmation before importing", async () => {
  m.fetch.mockResolvedValueOnce(response({ preview })); const done = vi.fn(); render(<TaskImportPanel projectId={projectId} onComplete={done} />);
  await upload(); expect(await screen.findByText("Build login")).toBeInTheDocument(); expect(screen.getByText("Accept valid logins", { selector: "p" })).toBeInTheDocument(); expect(m.fetch).toHaveBeenCalledTimes(1);
  const [url, request] = m.fetch.mock.calls[0]; expect(url).toBe("/api/task-import"); expect(request.body).toBeInstanceOf(FormData); expect(request.body.get("projectId")).toBe(projectId);
  m.fetch.mockResolvedValueOnce(response({ receipt: { id: preview.id, projectId, count: 1, itemIds: ["task1"], href: `/projects/${projectId}` } })); await userEvent.click(screen.getByRole("button", { name: /Confirm import/ }));
  expect(await screen.findByRole("status")).toHaveTextContent("1 task imported"); expect(done).toHaveBeenCalledOnce();
  expect(JSON.parse(m.fetch.mock.calls[1][1].body)).toEqual({ draftId: preview.id, decision: "confirm" });
});
it("shows row errors and never enables confirmation for an invalid workbook", async () => {
  m.fetch.mockResolvedValueOnce(response({ error: "Fix the workbook errors", issues: [{ row: 3, field: "Assignee Username", message: "Unknown developer" }] }, 422)); render(<TaskImportPanel projectId={projectId} />); await upload();
  expect(await screen.findByRole("alert")).toHaveTextContent("Row 3 · Assignee Username: Unknown developer"); expect(screen.queryByRole("button", { name: /Confirm import/ })).not.toBeInTheDocument();
});
it("invalidates the preview when a different file is selected", async () => {
  m.fetch.mockResolvedValueOnce(response({ preview })); render(<TaskImportPanel projectId={projectId} />); await upload(); await screen.findByText("Build login");
  await userEvent.upload(screen.getByLabelText("Task workbook (.xlsx)"), new File(["next"], "next.xlsx")); expect(screen.queryByRole("button", { name: /Confirm import/ })).not.toBeInTheDocument();
});
it("cancels the reviewed draft without creating tasks", async () => {
  m.fetch.mockResolvedValueOnce(response({ preview })).mockResolvedValueOnce(response({ cancelled: true })); const done = vi.fn(); render(<TaskImportPanel projectId={projectId} onComplete={done} />); await upload(); await screen.findByText("Build login"); await userEvent.click(screen.getByRole("button", { name: "Cancel import" }));
  expect(JSON.parse(m.fetch.mock.calls[1][1].body)).toEqual({ draftId: preview.id, decision: "cancel" }); expect(await screen.findByRole("status")).toHaveTextContent("cancelled");
  expect(screen.getByLabelText("Task workbook (.xlsx)")).toHaveValue("");
});
it("includes the Assistant command reference on upload without sending file content to chat", async () => {
  m.fetch.mockResolvedValueOnce(response({ preview })); render(<TaskImportPanel projectId={projectId} assistant={{ conversationId: projectId, commandId: preview.id }} />); await upload(); await screen.findByText("Build login");
  const body = m.fetch.mock.calls[0][1].body as FormData; expect(body.get("conversationId")).toBe(projectId); expect(body.get("commandId")).toBe(preview.id);
});
it("prevents duplicate upload requests while one is pending", async () => {
  let finish!: (value: unknown) => void; m.fetch.mockReturnValue(new Promise(resolve => { finish = resolve; })); render(<TaskImportPanel projectId={projectId} />);
  await userEvent.upload(screen.getByLabelText("Task workbook (.xlsx)"), new File(["xlsx"], "tasks.xlsx")); const button = screen.getByRole("button", { name: "Review workbook" }); fireEvent.click(button); fireEvent.click(button); expect(m.fetch).toHaveBeenCalledTimes(1);
  finish(response({ preview })); await waitFor(() => expect(screen.getByText("Build login")).toBeInTheDocument());
});
