import { beforeAll, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SprintRow } from "@/lib/domain/sprints";
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ children, title }: { children: React.ReactNode; title: string }) => <div role="dialog" aria-label={title}>{children}</div> }));
vi.mock("@/app/actions/items", () => ({ createItemAction: vi.fn(), updateItemAction: vi.fn() }));
import { createItemAction, updateItemAction } from "@/app/actions/items";
import { ItemFormDialog } from "./item-form";
beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
const sprints: SprintRow[] = [
  { id: "s1", projectId: "p", name: "Accounts", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] },
  { id: "s2", projectId: "p", name: "Payments", startDate: "2026-12-14", workingDates: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"] },
];
const initial = { id: "i", title: "Task", assigneeId: "u", estimateHours: 2, sprintId: "s1", plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-03" };
const props = { open: true, onOpenChange: vi.fn(), projectId: "p", members: [{ id: "u", name: "Dev", roles: ["member"] }] as never };
it("creates work without selecting a developer", async () => {
  vi.mocked(createItemAction).mockResolvedValue({ ok: true, data: { id: "new", remainderHours: 0 } });
  render(<ItemFormDialog {...props} members={[]} initial={{ title: "Available task", estimateHours: 2, sprintId: "s1", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-11-30" }} sprints={sprints} />);
  await userEvent.click(screen.getByRole("button", { name: "Add task" }));
  expect(createItemAction).toHaveBeenCalledWith("p", null, expect.objectContaining({ assigneeId: "", title: "Available task" }));
});
it("offers developers but excludes QA-only members from task assignments", async () => {
  render(<ItemFormDialog {...props} members={[{ id: "dev", name: "Developer", roles: ["member"] }, { id: "qa", name: "Tester", roles: ["qa"] }] as never} sprints={sprints} />);
  await userEvent.click(screen.getByRole("combobox", { name: "Assignee" }));
  expect(screen.getByRole("option", { name: "Developer" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: "Tester" })).not.toBeInTheDocument();
});
it("shows the original and shifted development dates before saving a task moved to another sprint", async () => {
  vi.mocked(updateItemAction).mockResolvedValue({ ok: true, data: undefined });
  render(<ItemFormDialog {...props} initial={initial} sprints={sprints} />);
  const sprint = screen.getByRole("combobox", { name: "Sprint" });
  if (sprint.tagName === "SELECT") await userEvent.selectOptions(sprint, "s2");
  else { await userEvent.click(sprint); await userEvent.click(screen.getByRole("option", { name: /Payments/ })); }
  expect(screen.getByRole("status")).toHaveTextContent(/1 Dec 2026.*3 Dec 2026.*15 Dec 2026.*17 Dec 2026/);
  await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(updateItemAction).toHaveBeenCalledWith("i", expect.objectContaining({ sprintId: "s2", plannedStartDate: "2026-12-15", plannedFinishDate: "2026-12-17" }));
});
it("explains the missing sprint on a disabled task submit", () => {
  render(<ItemFormDialog {...props} initial={{ ...initial, sprintId: null, plannedStartDate: null, plannedFinishDate: null }} />);
  expect(screen.getByRole("button", { name: "Save changes" })).toHaveAttribute("title", expect.stringMatching(/sprint/i));
  expect(screen.getByText(/Still needed/)).toHaveTextContent(/sprint/);
});
it("blocks invalid development dates and explains how to fix them", () => {
  render(<ItemFormDialog {...props} initial={{ ...initial, plannedFinishDate: "2026-12-06" }} sprints={sprints} />);
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  expect(screen.getByText(/Still needed/)).toHaveTextContent(/development dates/);
});
it("explains the required approval for shifting subtasks", async () => {
  render(<ItemFormDialog {...props} initial={initial} sprints={sprints} parentHasSubtasks />);
  const sprint = screen.getByRole("combobox", { name: "Sprint" });
  if (sprint.tagName === "SELECT") await userEvent.selectOptions(sprint, "s2");
  else { await userEvent.click(sprint); await userEvent.click(screen.getByRole("option", { name: /Payments/ })); }
  expect(screen.getByRole("button", { name: "Save changes" })).toHaveAttribute("title", expect.stringMatching(/shift.*subtask/i));
  expect(screen.getByText(/Still needed/)).toHaveTextContent(/shift.*subtask/i);
});
