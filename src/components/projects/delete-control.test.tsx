import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ project: vi.fn(), sprint: vi.fn(), item: vi.fn(), push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push, refresh: m.refresh }) }));
vi.mock("@/app/actions/projects", () => ({ deleteProjectAction: m.project }));
vi.mock("@/app/actions/sprints", () => ({ deleteSprintAction: m.sprint }));
vi.mock("@/app/actions/items", () => ({ deleteItemAction: m.item }));
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ open, title, description, children }: { open: boolean; title: string; description: string; children: React.ReactNode }) => open ? <div role="dialog" aria-label={title}><p>{description}</p>{children}</div> : null }));
import { DeleteControl } from "./delete-control";
beforeEach(() => { vi.clearAllMocks(); for (const fn of [m.project, m.sprint, m.item]) fn.mockResolvedValue({ ok: true }); });
it.each(["project", "sprint", "task", "subtask"] as const)("confirms %s deletion with its cascade and navigates after success", async (kind) => {
  render(<DeleteControl target={{ kind, id: "target", name: "Example", projectId: "project", parentId: kind === "subtask" ? "parent" : null }} />);
  await userEvent.click(screen.getByRole("button", { name: `Delete ${kind}` }));
  expect(screen.getByRole("dialog")).toHaveTextContent(/time logs, submissions, issues and comments/);
  expect(m.project).not.toHaveBeenCalled(); expect(m.sprint).not.toHaveBeenCalled(); expect(m.item).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: `Confirm delete ${kind}` }));
  await waitFor(() => expect(m.refresh).toHaveBeenCalled());
  if (kind === "project") { expect(m.project).toHaveBeenCalledWith("target"); expect(m.push).toHaveBeenCalledWith("/projects"); }
  else if (kind === "sprint") { expect(m.sprint).toHaveBeenCalledWith("project", "target"); expect(m.push).not.toHaveBeenCalled(); }
  else { expect(m.item).toHaveBeenCalledWith("target"); expect(m.push).toHaveBeenCalledWith(kind === "subtask" ? "/items/parent" : "/projects/project"); }
});
it("cancels without mutation and keeps server errors available for retry", async () => {
  m.project.mockResolvedValue({ ok: false, error: "Project changed. Refresh and retry." });
  render(<DeleteControl target={{ kind: "project", id: "p", name: "Project", projectId: "p" }} />);
  await userEvent.click(screen.getByRole("button", { name: "Delete project" }));
  await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(m.project).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Delete project" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirm delete project" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/Project changed/);
  expect(m.push).not.toHaveBeenCalled();
});
