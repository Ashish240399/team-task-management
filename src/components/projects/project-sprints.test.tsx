import { expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn() }) }));
import { ProjectSprints } from "./project-sprints";
import type { ItemRow } from "@/server/queries";
import type { SprintRow } from "@/lib/domain/sprints";
const sprints: SprintRow[] = [{ id: "s1", projectId: "p", name: "Sprint 1 — Accounts", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] }, { id: "s2", projectId: "p", name: "Sprint 2 — Payments", startDate: "2026-12-14", workingDates: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"] }];
it("offers one Excel download per sprint, including empty and future sprints, only when allowed", () => {
  const view = render(<ProjectSprints sprints={sprints} items={[]} today="2026-11-30" memberName={() => "Dev"} canExport />);
  expect(screen.getAllByRole("button", { name: /Download Excel for/ })).toHaveLength(2);
  view.unmount();
  render(<ProjectSprints sprints={sprints} items={[]} today="2026-11-30" memberName={() => "Dev"} />);
  expect(screen.queryByRole("button", { name: /Download Excel/ })).not.toBeInTheDocument();
});
it("displays the actual short duration and omits a zero-day deployment phase", () => {
  render(<ProjectSprints sprints={[{ ...sprints[0], workingDates: sprints[0].workingDates.slice(0, 5), durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 }]} items={[]} today="2026-12-04" memberName={() => "Dev"} />);
  expect(screen.getByText(/5 working days/)).toBeInTheDocument();
  expect(screen.getByText("Development · 4 days")).toBeInTheDocument();
  expect(screen.getByText("QA + bug fixes · 1 day")).toBeInTheDocument();
  expect(screen.queryByText(/Deployment/)).not.toBeInTheDocument();
});
const items = [{ id: "t", parentId: null, title: "Account setup", sprintId: "s1", estimateHours: 8, loggedMin: 0, status: "todo", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" }, { id: "sub", parentId: "t", title: "Login API", sprintId: "s1", estimateHours: 8, loggedMin: 60, status: "done", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" }, { id: "pay", parentId: null, title: "Payment gateway", sprintId: "s2", estimateHours: 4, loggedMin: 0, status: "todo" }] as ItemRow[];
it("shows each sprint with its own tasks, subtasks and fixed delivery phases", () => {
  render(<ProjectSprints sprints={sprints} items={items} today="2026-11-30" memberName={() => "Dev"} />);
  const one = screen.getByRole("region", { name: "Sprint 1 — Accounts" });
  expect(within(one).getByRole("button", { name: /Account setup/ })).toBeInTheDocument();
  expect(within(one).getByRole("button", { name: /Login API/ })).toBeInTheDocument();
  expect(within(one).queryByText("Payment gateway")).not.toBeInTheDocument();
  expect(within(one).getByText("QA + bug fixes · 3 days")).toBeInTheDocument();
  expect(within(one).getByText("Deployment · 1 day")).toBeInTheDocument();
  expect(within(one).getByText(/100%/)).toBeInTheDocument();
});
it("lets an admin create the first sprint from the empty state", async () => {
  const onCreate = vi.fn();
  render(<ProjectSprints sprints={[]} items={[]} today="2026-11-30" memberName={() => "Dev"} onCreate={onCreate} />);
  expect(screen.getByText(/create a sprint before adding tasks/i)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: /create sprint/i }));
  expect(onCreate).toHaveBeenCalledOnce();
});
it("gives non-admins a neutral no-sprints message without creation instructions", () => {
  render(<ProjectSprints sprints={[]} items={[]} today="2026-11-30" memberName={() => "QA"} />);
  expect(screen.getByText("No sprints planned yet")).toBeInTheDocument();
  expect(screen.queryByText(/create a sprint before adding tasks/i)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /create sprint/i })).not.toBeInTheDocument();
});
it.each([{ isDeveloper: false, expected: "No tasks in this sprint" }, { isDeveloper: true, expected: "No tasks in this sprint assigned to you yet" }])("describes an empty sprint for the viewer ($isDeveloper)", ({ isDeveloper, expected }) => {
  render(<ProjectSprints sprints={[sprints[0]]} items={[]} today="2026-11-30" memberName={() => "Viewer"} isDeveloper={isDeveloper} />);
  expect(screen.getByText(expected)).toBeInTheDocument();
});
it("counts a context root and its subtask with singular labels and neutral ownership", () => {
  render(<ProjectSprints sprints={[sprints[0]]} items={[{ ...items[1], parentTitle: "Private parent" }]} today="2026-11-30" memberName={() => "Unassigned"} />);
  expect(screen.getByText("1 task · 1 subtask")).toBeInTheDocument();
  expect(screen.getByText(/Parent task \(not assigned to you\)/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Private parent/ })).not.toBeInTheDocument();
});
it("counts visible proposed rows alongside approved rows", () => {
  render(<ProjectSprints sprints={[sprints[0]]} items={[items[0], items[1], { ...items[1], id: "proposal", title: "Proposed subtask", isProposed: true }]} today="2026-11-30" memberName={() => "Dev"} />);
  expect(screen.getByText("1 task · 2 subtasks")).toBeInTheDocument();
});
it("warns when forecast work exceeds its assigned range even before sprint development ends", () => {
  render(<ProjectSprints sprints={[sprints[0]]} items={[{ ...items[0], plannedFinishDate: "2026-11-30" }]} today="2026-11-30" memberName={() => "Dev"} plan={{ t: { finish: "2026-12-01" } }} />);
  expect(screen.getByRole("status")).toHaveTextContent(/capacity warning/i);
});
it("names each at-risk assignment with its forecast and highlights only actual at-risk rows", () => {
  render(<ProjectSprints sprints={[sprints[0]]} items={[
    { ...items[0], assigneeId: "lead", plannedFinishDate: "2026-12-01" },
    { ...items[1], status: "todo", assigneeId: "dev", plannedFinishDate: "2026-12-01" },
    { ...items[2], sprintId: "s1", assigneeId: null },
  ]} today="2026-11-30" memberName={(id) => id === "dev" ? "Alex" : id === "lead" ? "Lead" : "Unassigned"}
    plan={{ t: { finish: "2026-12-03" }, sub: { finish: "2026-12-03" }, pay: { finish: null } }} />);
  const warning = screen.getByRole("status");
  expect(within(warning).getByText(/Login API.*Alex.*forecast.*3 Dec.*planned.*1 Dec/i)).toBeInTheDocument();
  expect(within(warning).getByText(/Payment gateway.*Unassigned.*no available capacity.*planned.*7 Dec/i)).toBeInTheDocument();
  expect(within(warning).queryByText(/Account setup/)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Login API/ })).toHaveAccessibleDescription(/at risk/i);
  expect(screen.getByRole("button", { name: /Payment gateway/ })).toHaveAccessibleDescription(/at risk/i);
  expect(screen.getByRole("button", { name: /Account setup/ })).not.toHaveAccessibleDescription(/at risk/i);
});
it("uses neutral subtask structure instead of suggesting every item can expand", () => {
  const { container } = render(<ProjectSprints sprints={[sprints[0]]} items={items} today="2026-11-30" memberName={() => "Dev"} />);
  expect(container.querySelector(".lucide-chevron-right")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Login API/ }).querySelector(".lucide-corner-down-right")).toBeInTheDocument();
});
