import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ fetch: vi.fn(), error: vi.fn(), click: vi.fn(), createUrl: vi.fn(), revokeUrl: vi.fn() }));
vi.mock("@/lib/api-client", () => ({ authenticatedFetch: m.fetch }));
vi.mock("sonner", () => ({ toast: { error: m.error } }));
import { SprintExportButton } from "./sprint-export-button";
beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(m.click);
  URL.createObjectURL = m.createUrl.mockReturnValue("blob:test"); URL.revokeObjectURL = m.revokeUrl;
  m.fetch.mockResolvedValue(new Response("xlsx", { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": 'attachment; filename="APP-Sprint-1-hours.xlsx"' } }));
});
afterEach(() => vi.restoreAllMocks());
it("downloads the selected sprint's XLSX and releases its blob URL", async () => {
  render(<SprintExportButton projectId="p" sprintId="s" sprintName="Sprint 1" />);
  await userEvent.click(screen.getByRole("button", { name: "Download Excel for Sprint 1" }));
  await waitFor(() => expect(m.click).toHaveBeenCalledOnce());
  expect(m.fetch).toHaveBeenCalledWith("/api/projects/p/sprints/s/export", expect.any(Object));
  expect(m.click.mock.instances[0]).toMatchObject({ download: "APP-Sprint-1-hours.xlsx" });
  expect(m.revokeUrl).toHaveBeenCalledWith("blob:test");
});
it("shows progress and prevents duplicate requests", async () => {
  let finish: (response: Response) => void = () => {};
  m.fetch.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<SprintExportButton projectId="p" sprintId="s" sprintName="Sprint 1" />);
  const button = screen.getByRole("button", { name: "Download Excel for Sprint 1" });
  await userEvent.click(button);
  expect(button).toBeDisabled(); expect(screen.getByText(/Preparing/)).toBeInTheDocument();
  await userEvent.click(button); expect(m.fetch).toHaveBeenCalledOnce();
  await act(async () => { finish(new Response("failure", { status: 500 })); });
  await waitFor(() => expect(button).toBeEnabled());
});
it("reports failed downloads without saving an error page as Excel", async () => {
  m.fetch.mockResolvedValue(Response.json({ error: "Sprint not found in this project." }, { status: 404 }));
  render(<SprintExportButton projectId="p" sprintId="s" sprintName="Sprint 1" />);
  await userEvent.click(screen.getByRole("button", { name: "Download Excel for Sprint 1" }));
  await waitFor(() => expect(m.error).toHaveBeenCalledWith("Sprint not found in this project."));
  expect(m.click).not.toHaveBeenCalled();
});
