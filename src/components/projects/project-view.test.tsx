import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { ComponentProps } from "react";

const nav = vi.hoisted(() => ({ params: "sprint=s1&item=keep", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(nav.params), usePathname: () => "/projects/p", useRouter: () => ({ replace: nav.replace }) }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn() }) }));
vi.mock("@/components/work/item-actions", () => ({ ItemActions: () => null }));
vi.mock("./item-form", () => ({ ItemFormDialog: () => null }));
vi.mock("./project-form", () => ({ ProjectFormDialog: () => null, DateChangeDialog: () => null }));
vi.mock("./change-request-dialog", () => ({ ChangeRequestDialog: () => null }));
vi.mock("./sprint-form", () => ({ SprintFormDialog: () => null }));
vi.mock("./project-board", () => ({ ProjectBoard: () => null }));
vi.mock("./project-timeline", () => ({ ProjectTimeline: () => null }));
vi.mock("./project-report", () => ({ ProjectReport: () => null }));
vi.mock("./project-issues", () => ({ ProjectIssues: () => null }));
vi.mock("./project-changes", () => ({ ProjectChanges: () => null }));
vi.mock("./delete-control", () => ({ DeleteControl: ({ target }: { target: { kind: string } }) => <button>Delete {target.kind}</button> }));
vi.mock("./project-api-failures", () => ({ ProjectApiFailures: ({ projectId, canDelete }: { projectId: string; canDelete?: boolean }) => <div>API failures for {projectId}{canDelete ? " (can delete)" : ""}</div> }));
vi.mock("./task-proposal-dialog", () => ({ TaskProposalDialog: () => <div role="dialog" aria-label="Create task for approval" /> }));
import { ProjectView } from "./project-view";

type Props = ComponentProps<typeof ProjectView>;
const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const child = { id: "child", projectId: "p", parentId: "private-parent", parentTitle: "Account setup", title: "API", type: "subtask", sprintId: "s1", sprintName: "Accounts", estimateHours: 6, loggedMin: 30, assigneeId: "dev", status: "todo", priority: "medium", isProposed: false, qaCycles: 3, issues: { total: 2, unresolved: 2, awaitingRetest: 0 }, plannedStartDate: dates[0], plannedFinishDate: dates[1], origin: "original", requestedBy: "Admin" };
const props = () => ({
  d: { project: { id: "p", name: "Project", code: "P", status: "planning", priority: "medium", startDate: dates[0], deadline: "2027-02-01", requestedBy: "Admin", requestedAt: dates[0], memberIds: ["dev"] }, stats: { estimateHours: 6, doneHours: 0, loggedMin: 30 }, items: [child], members: [{ id: "dev", name: "Dev", username: "dev", roles: ["member"] }], sprints: [{ id: "s1", projectId: "p", name: "Accounts", startDate: dates[0], workingDates: dates }, { id: "s2", projectId: "p", name: "Empty sprint", startDate: dates[0], workingDates: dates }], calendar: { workDays: [1, 2, 3, 4, 5], holidays: [] }, requesters: [], adminName: "Admin" },
  plan: { items: { child: { finish: dates[1], remainingHours: 6 } }, today: dates[0], finish: dates[1], health: "on_track", baselines: [], changeRequests: [] },
  report: { issues: [], rows: [], loop: [], late: { latePct: 0 } }, users: [], me: { id: "dev", isAdmin: false, isQa: false },
}) as unknown as Props;
const view = (p = props()) => <TooltipProvider><ProjectView {...p} /></TooltipProvider>;
beforeEach(() => { nav.params = "sprint=s1&item=keep"; vi.clearAllMocks(); HTMLElement.prototype.scrollIntoView = vi.fn(); });

it.each(["admin", "pm", "developer", "qa"])("exposes sprint Excel downloads only to global viewers (%s)", role => {
  const p = props(); p.me.isAdmin = role === "admin"; p.me.readOnly = role === "pm"; p.me.isQa = role === "qa";
  render(view(p));
  if (role === "admin" || role === "pm") expect(screen.getByRole("button", { name: /Download Excel for Accounts/ })).toBeInTheDocument();
  else expect(screen.queryByRole("button", { name: /Download Excel/ })).not.toBeInTheDocument();
});

it.each(["Issues", "Changes", "Report"])("shows the sprint filter only in task views, outside the project-wide %s tab", async (tab) => {
  render(view());
  expect(screen.getByLabelText("Sprint")).toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: tab }));
  expect(screen.queryByLabelText("Sprint")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "List" }));
  expect(screen.getByLabelText("Sprint")).toBeInTheDocument();
});

it("counts a contextual parent once and uses singular task/subtask labels", () => {
  render(view());
  expect(screen.getByLabelText("Sprint task counts")).toHaveTextContent("1 task · 1 subtask");
});

it("uses sprint-specific empty List copy and follows URL changes on back/forward", async () => {
  const result = render(view());
  await userEvent.click(screen.getByRole("tab", { name: "List" }));
  expect(screen.getByRole("tabpanel")).toHaveTextContent("Account setup");
  nav.params = "sprint=s2&item=keep";
  result.rerender(view());
  expect(screen.getByText("No tasks in this sprint")).toBeInTheDocument();
  expect(screen.queryByText("Account setup")).not.toBeInTheDocument();
});

it("writes the selected sprint to the URL while retaining other parameters", async () => {
  render(view());
  const picker = screen.getByLabelText("Sprint");
  if (picker.tagName === "SELECT") await userEvent.selectOptions(picker, "s2");
  else { await userEvent.click(picker); await userEvent.click(screen.getByRole("option", { name: "Empty sprint" })); }
  expect(nav.replace).toHaveBeenCalledWith("/projects/p?sprint=s2&item=keep", { scroll: false });
});

it("removes the sprint parameter for All sprints", async () => {
  render(view());
  const picker = screen.getByLabelText("Sprint");
  if (picker.tagName === "SELECT") await userEvent.selectOptions(picker, "all");
  else { await userEvent.click(picker); await userEvent.click(screen.getByRole("option", { name: "All sprints" })); }
  expect(nav.replace).toHaveBeenCalledWith("/projects/p?item=keep", { scroll: false });
});

it("labels List context parents without leaf metadata or forecast", async () => {
  render(view());
  await userEvent.click(screen.getByRole("tab", { name: "List" }));
  const title = screen.getByText("Account setup");
  const line = title.closest("div.flex")! as HTMLElement;
  expect(within(line).getByText("Parent task (not assigned to you)")).toBeInTheDocument();
  expect(line).not.toHaveTextContent(/QA fail|finish|Unassigned|30 m/);
  expect(within(line).queryByRole("button", { name: /issues/i })).not.toBeInTheDocument();
});

it("explains why Add task is disabled without any sprints", () => {
  const p = props(); p.me.isAdmin = true; p.d.sprints = [];
  render(view(p));
  expect(screen.getByRole("button", { name: "Add task" })).toHaveAttribute("title", "Create a sprint first");
});
it("offers direct original-scope task entry on an active project", () => {
  const p = props(); p.me.isAdmin = true; p.d.project.status = "active";
  render(view(p));
  expect(screen.getAllByRole("button", { name: "Add task" }).length).toBeGreaterThan(0);
});
it("lets a developer create a task for approval in a project sprint", async () => {
  render(view());
  await userEvent.click(screen.getAllByRole("button", { name: "Create task" })[0]);
  expect(screen.getByRole("dialog", { name: "Create task for approval" })).toBeInTheDocument();
});
it("does not offer task creation to a QA-only member", () => {
  const p = props(); p.me.isQa = true; p.d.members[0].roles = ["qa"];
  render(view(p));
  expect(screen.queryByRole("button", { name: "Create task" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add task" })).not.toBeInTheDocument();
});

it("shows full project views without task creation for read-only PMs with historical membership", () => {
  const p = props();
  p.me = { ...p.me, readOnly: true };
  render(view(p));
  expect(screen.getByRole("tab", { name: "Board" })).toBeInTheDocument();
  expect(screen.getByRole("tab", { name: "Report" })).toBeInTheDocument();
  expect(screen.queryByText(/Task views and work totals show the assignments/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Create task|Add task|Import XLSX|Edit|Delete project/ })).not.toBeInTheDocument();
});

it("offers XLSX import only to admins on live projects", async () => {
  const p = props(); p.me.isAdmin = true; render(view(p));
  await userEvent.click(screen.getByRole("button", { name: "Import XLSX" }));
  expect(screen.getByLabelText("Task workbook (.xlsx)")).toBeInTheDocument();
});

it("shows the API Failures tab only to viewers allowed to read failures and loads it only when opened", async () => {
  const p = props(); p.me.canViewApiFailures = true;
  render(view(p));
  expect(screen.queryByText("API failures for p")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: "API Failures" }));
  expect(screen.getByText("API failures for p")).toBeInTheDocument();
});
it.each([false, undefined])("hides the API Failures tab when canViewApiFailures is %s", (allowed) => {
  const p = props(); p.me.canViewApiFailures = allowed;
  render(view(p));
  expect(screen.queryByRole("tab", { name: "API Failures" })).not.toBeInTheDocument();
});

it.each([[true, true], [false, false]])("lets only admins delete API failures (admin: %s)", async (admin, canDelete) => {
  const p = props(); p.me.canViewApiFailures = true; p.me.isAdmin = admin;
  render(view(p));
  await userEvent.click(screen.getByRole("tab", { name: "API Failures" }));
  expect(screen.getByText(`API failures for p${canDelete ? " (can delete)" : ""}`)).toBeInTheDocument();
});
