import { expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ children, title }: { children: React.ReactNode; title: string }) => <div role="dialog" aria-label={title}>{children}</div> }));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/actions/sprints", () => ({ saveSprintAction: vi.fn(), deleteSprintAction: vi.fn() }));
import { SprintFormDialog } from "./sprint-form";
it("previews 6/3/1 dates and prevents saving a non-working start", async () => {
  render(<SprintFormDialog open onOpenChange={vi.fn()} projectId="p" projectStart="2026-11-30" deadline="2027-01-31" calendar={{ workDays: [1, 2, 3, 4, 5], holidays: [] }} />);
  await userEvent.type(screen.getByLabelText("Sprint name"), "Sprint 1");
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent("7 Dec");
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent("11 Dec");
  await userEvent.clear(screen.getByLabelText("Sprint start"));
  await userEvent.type(screen.getByLabelText("Sprint start"), "2026-12-05");
  expect(screen.getByRole("button", { name: "Create sprint" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(/working day/i);
});

const existing = { id: "s1", projectId: "p", name: "Accounts", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] };
const props = { open: true, onOpenChange: vi.fn(), projectId: "p", projectStart: "2026-11-30", deadline: "2027-01-31", calendar: { workDays: [1, 2, 3, 4, 5], holidays: [{ from: "2026-12-14", to: "2026-12-14" }] } };
it("previews and submits a five-day 4/1/0 sprint with no deployment", async () => {
  const { saveSprintAction } = await import("@/app/actions/sprints");
  vi.mocked(saveSprintAction).mockResolvedValue({ ok: true, data: { id: "short" } });
  render(<SprintFormDialog {...props} />);
  fireEvent.change(screen.getByLabelText("Sprint name"), { target: { value: "Short" } });
  fireEvent.change(screen.getByLabelText("Duration (working days)"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("Development days"), { target: { value: "4" } });
  fireEvent.change(screen.getByLabelText("QA days"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Deployment / DevOps days"), { target: { value: "0" } });
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent(/Development · 4 days/);
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent(/QA \+ bug fixes · 1 day/);
  expect(screen.getByLabelText("Sprint phase preview")).not.toHaveTextContent("Deployment");
  await userEvent.click(screen.getByRole("button", { name: "Create sprint" }));
  await waitFor(() => expect(saveSprintAction).toHaveBeenCalledWith("p", { name: "Short", startDate: "2026-11-30", durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0, rescheduleWork: false }, undefined));
});
it("blocks incorrect totals and resets the standard split when returning to ten days", () => {
  render(<SprintFormDialog {...props} />);
  fireEvent.change(screen.getByLabelText("Sprint name"), { target: { value: "Short" } });
  fireEvent.change(screen.getByLabelText("Duration (working days)"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("Development days"), { target: { value: "5" } });
  fireEvent.change(screen.getByLabelText("QA days"), { target: { value: "1" } });
  fireEvent.change(screen.getByLabelText("Deployment / DevOps days"), { target: { value: "0" } });
  expect(screen.getByRole("alert")).toHaveTextContent(/add up/);
  expect(screen.getByRole("button", { name: "Create sprint" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Duration (working days)"), { target: { value: "10" } });
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent(/Development · 6 days/);
  expect(screen.getByLabelText("Sprint phase preview")).toHaveTextContent(/Deployment · 1 day/);
  expect(screen.queryByLabelText("Development days")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Create sprint" })).toBeEnabled();
});
it("initializes custom edits and starts the next sprint after the actual final working day", () => {
  const custom = { ...existing, workingDates: existing.workingDates.slice(0, 5), durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
  const view = render(<SprintFormDialog {...props} initial={custom} existingSprints={[custom]} />);
  expect(screen.getByLabelText("Duration (working days)")).toHaveValue(5);
  expect(screen.getByLabelText("Development days")).toHaveValue(4);
  expect(screen.getByRole("button", { name: "Save sprint" })).toBeEnabled();
  view.unmount();
  render(<SprintFormDialog {...props} existingSprints={[custom]} />);
  expect(screen.getByLabelText("Sprint start")).toHaveValue("2026-12-07");
});
it("defaults the next sprint after the last deployment, skipping weekends and shared holidays", () => {
  render(<SprintFormDialog {...props} existingSprints={[existing]} />);
  expect(screen.getByLabelText("Sprint start")).toHaveValue("2026-12-15");
});
it("blocks an overlapping preview while allowing an edited sprint to keep its own dates", async () => {
  const view = render(<SprintFormDialog {...props} existingSprints={[existing]} />);
  await userEvent.type(screen.getByLabelText("Sprint name"), "Sprint 2");
  fireEvent.change(screen.getByLabelText("Sprint start"), { target: { value: "2026-12-07" } });
  expect(screen.getByRole("alert")).toHaveTextContent(/overlap.*Accounts/i);
  expect(screen.getByRole("button", { name: "Create sprint" })).toBeDisabled();
  view.unmount();
  render(<SprintFormDialog {...props} initial={existing} existingSprints={[existing]} />);
  expect(screen.getByRole("button", { name: "Save sprint" })).toBeEnabled();
});
it("requires explicit deletion confirmation and keeps an actionable server error in the dialog", async () => {
  const { deleteSprintAction } = await import("@/app/actions/sprints");
  vi.mocked(deleteSprintAction).mockResolvedValue({ ok: false, error: "Move its tasks before deleting this sprint." });
  render(<SprintFormDialog {...props} initial={existing} existingSprints={[existing]} />);
  await userEvent.click(screen.getByRole("button", { name: "Delete sprint" }));
  expect(deleteSprintAction).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Confirm delete sprint" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Move its tasks/));
  expect(deleteSprintAction).toHaveBeenCalledWith("p", "s1");
});

it("closes and refreshes after successfully deleting an empty sprint", async () => {
  const { deleteSprintAction } = await import("@/app/actions/sprints");
  vi.mocked(deleteSprintAction).mockResolvedValue({ ok: true, data: undefined });
  const onOpenChange = vi.fn();
  render(<SprintFormDialog {...props} onOpenChange={onOpenChange} initial={existing} existingSprints={[existing]} />);
  await userEvent.click(screen.getByRole("button", { name: "Delete sprint" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirm delete sprint" }));
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(router.refresh).toHaveBeenCalled();
});
it("shows a deletion refusal even when the sprint editor has invalid unsaved dates", async () => {
  const { deleteSprintAction } = await import("@/app/actions/sprints");
  vi.mocked(deleteSprintAction).mockResolvedValue({ ok: false, error: "Move its tasks before deleting this sprint." });
  render(<SprintFormDialog {...props} initial={existing} existingSprints={[existing]} />);
  fireEvent.change(screen.getByLabelText("Sprint start"), { target: { value: "2026-12-05" } });
  await userEvent.click(screen.getByRole("button", { name: "Delete sprint" }));
  await userEvent.click(screen.getByRole("button", { name: "Confirm delete sprint" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Move its tasks/));
});
