import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ approve: vi.fn(), propose: vi.fn(), task: vi.fn() }));
vi.mock("@/app/actions/items", () => ({ approveProposalAction: m.approve, proposeSubtaskAction: m.propose, proposeTaskAction: m.task }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { ProposalReview, ProposalForm } from "./proposal-forms";
const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"];
const request = { title: "Validation", description: "Extra checks", estimateHours: 12, plannedStartDate: dates[0], plannedFinishDate: dates[5], reason: "New edge cases" };
it("shows original requests and scope impact to a read-only PM without approval inputs", () => {
  render(<ProposalReview proposal={{ id: "p", ...request, request, workingDates: dates, parentPlan: { estimateHours: 8, plannedStartDate: dates[0], plannedFinishDate: dates[5] }, approvedChildren: [] }} readOnly onDone={vi.fn()} />);
  expect(screen.getByText("New edge cases")).toBeInTheDocument();
  expect(screen.getByText(/8 h.*12 h/)).toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Approve|Reject/ })).not.toBeInTheDocument();
});
beforeEach(() => { vi.clearAllMocks(); m.approve.mockResolvedValue({ ok: true }); m.propose.mockResolvedValue({ ok: true }); });
it.each(["task", "subtask"])("allows a %s proposal without a reason", async (kind) => {
  m.task.mockResolvedValue({ ok: true });
  const onDone = vi.fn();
  render(kind === "task"
    ? <ProposalForm projectId="project" sprints={[{ id: "sprint", projectId: "project", name: "Future sprint", startDate: dates[0], workingDates: dates }]} onDone={onDone} />
    : <ProposalForm parentId="parent" workingDates={dates} onDone={onDone} />);
  await userEvent.type(screen.getByLabelText(kind === "task" ? "Task title" : "Subtask title"), "Documentation");
  await userEvent.type(screen.getByLabelText("Estimated hours"), "4");
  const submit = screen.getByRole("button", { name: kind === "task" ? "Send for approval" : "Send proposal" });
  expect(submit).toBeEnabled();
  await userEvent.click(submit);
  await waitFor(() => expect(onDone).toHaveBeenCalledOnce());
  expect(kind === "task" ? m.task : m.propose).toHaveBeenCalledWith(kind === "task" ? "project" : "parent", expect.objectContaining({ reason: "" }));
});
it("supports proposing and approving within a custom sprint's Development allocation", async () => {
  const allocation = { developmentDays: 4, qaDays: 1, deploymentDays: 0 };
  const view = render(<ProposalForm parentId="parent" workingDates={dates.slice(0, 5)} allocation={allocation} onDone={vi.fn()} />);
  await userEvent.type(screen.getByLabelText("Subtask title"), "Short task");
  await userEvent.type(screen.getByLabelText("Estimated hours"), "4");
  await userEvent.type(screen.getByLabelText("Reason for proposal"), "Needed");
  await userEvent.click(screen.getByRole("button", { name: "Send proposal" }));
  await waitFor(() => expect(m.propose).toHaveBeenCalledWith("parent", expect.objectContaining({ plannedFinishDate: "2026-12-03" })));
  view.unmount();
  render(<ProposalReview proposal={{ id: "p", title: "Short task", description: "", estimateHours: 4, plannedStartDate: dates[0], plannedFinishDate: "2026-12-03", workingDates: dates.slice(0, 5), allocation }} onDone={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Approve" })).toBeEnabled();
});
it("shows the developer request and requires an explicit scope decision before approval", async () => {
  render(<ProposalReview proposal={{ id: "p", ...request, request, workingDates: dates, parentPlan: { estimateHours: 8, plannedStartDate: dates[0], plannedFinishDate: dates[5] }, approvedChildren: [] }} onDone={vi.fn()} />);
  expect(screen.getByLabelText("Estimate for Validation")).toHaveValue(12);
  expect(screen.getByText(/8 h.*12 h/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve" })).toBeDisabled();
  await userEvent.click(screen.getByRole("checkbox", { name: /approve.*scope/i }));
  await userEvent.type(screen.getByLabelText(/Decision reason/), "Accept additional validation work");
  await userEvent.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(m.approve).toHaveBeenCalledWith("p", 12, true, expect.anything(), expect.objectContaining({ plannedStartDate: dates[0] }), expect.objectContaining({ scopeConfirmed: true, scopeReason: "Accept additional validation work" })));
});
it("lets the admin edit the requested estimate before approving within budget", async () => {
  render(<ProposalReview proposal={{ id: "p", ...request, request, workingDates: dates, parentPlan: { estimateHours: 8, plannedStartDate: dates[0], plannedFinishDate: dates[5] }, approvedChildren: [] }} onDone={vi.fn()} />);
  const hours = screen.getByLabelText("Estimate for Validation");
  await userEvent.clear(hours); await userEvent.type(hours, "4");
  await userEvent.click(screen.getByRole("button", { name: /approve/i }));
  await waitFor(() => expect(m.approve).toHaveBeenCalledWith("p", 4, true, expect.anything(), expect.anything(), expect.objectContaining({ title: "Validation" })));
  expect(screen.getByText(/Requested: 12 h/)).toBeInTheDocument();
});
it("submits the estimate and optional reason when developers propose work", async () => {
  render(<ProposalForm parentId="parent" workingDates={dates} onDone={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Send proposal" })).toBeDisabled();
  await userEvent.type(screen.getByLabelText("Subtask title"), "Validation");
  await userEvent.type(screen.getByLabelText("Estimated hours"), "12");
  await userEvent.type(screen.getByLabelText("Reason for proposal"), "New edge cases");
  await userEvent.click(screen.getByRole("button", { name: "Send proposal" }));
  await waitFor(() => expect(m.propose).toHaveBeenCalledWith("parent", expect.objectContaining({ estimateHours: 12, plannedStartDate: dates[0], plannedFinishDate: dates[5], reason: "New edge cases" })));
});
it("submits a task to the selected project sprint for approval", async () => {
  m.task.mockResolvedValue({ ok: true });
  render(<ProposalForm projectId="project" sprints={[{ id: "sprint", projectId: "project", name: "Sprint 1", startDate: dates[0], workingDates: dates }]} onDone={vi.fn()} />);
  await userEvent.type(screen.getByLabelText("Task title"), "Build search");
  await userEvent.type(screen.getByLabelText("Estimated hours"), "4");
  await userEvent.type(screen.getByLabelText("Reason for proposal"), "PRD search requirement");
  await userEvent.click(screen.getByRole("button", { name: "Send for approval" }));
  await waitFor(() => expect(m.task).toHaveBeenCalledWith("project", expect.objectContaining({ sprintId: "sprint", title: "Build search", estimateHours: 4 })));
  expect(m.propose).not.toHaveBeenCalled();
});
it("shows approved sibling details and competing allocation warnings in the review", () => {
  render(<ProposalReview proposal={{ id: "p", ...request, request, workingDates: dates, parentPlan: { estimateHours: 8, plannedStartDate: dates[0], plannedFinishDate: dates[5] }, approvedChildren: [{ title: "Existing validation", estimateHours: 8, plannedStartDate: dates[0], plannedFinishDate: dates[5] }], capacity: { assigneeName: "Alex", workDays: [1, 2, 3, 4, 5], hoursPerDay: 8, leaves: [], includeRemainder: false, allocations: [{ estimateHours: 48, plannedStartDate: dates[0], plannedFinishDate: dates[5] }] } } as never} onDone={vi.fn()} />);
  expect(screen.getByText(/Existing validation/)).toBeInTheDocument();
  expect(screen.getByRole("alert")).toHaveTextContent(/60 h.*48 h/);
});
