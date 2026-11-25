import { useState } from "react";
import { beforeAll, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { initialSchedule, SprintFields, type ScheduleValue } from "./sprint-fields";
import type { SprintRow } from "@/lib/domain/sprints";

beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
export const sprints: SprintRow[] = [
  { id: "s1", projectId: "p", name: "Accounts", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] },
  { id: "s2", projectId: "p", name: "Payments", startDate: "2026-12-14", workingDates: ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"] },
];
it("restricts custom sprint task choices to its four Development days", async () => {
  const custom = { ...sprints[0], workingDates: sprints[0].workingDates.slice(0, 5), durationDays: 5, developmentDays: 4, qaDays: 1, deploymentDays: 0 };
  expect(initialSchedule([custom])).toEqual({ sprintId: "s1", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-03" });
  render(<SprintFields sprints={[custom]} value={initialSchedule([custom])} onChange={vi.fn()} />);
  await userEvent.click(screen.getByRole("combobox", { name: "Development finish" }));
  expect(screen.getAllByRole("option")).toHaveLength(4);
  expect(screen.queryByRole("option", { name: /4 Dec/ })).not.toBeInTheDocument();
});
it("disables development scheduling for a QA-only sprint", () => {
  const custom = { ...sprints[0], workingDates: sprints[0].workingDates.slice(0, 5), durationDays: 5, developmentDays: 0, qaDays: 5, deploymentDays: 0 };
  render(<SprintFields sprints={[custom]} value={initialSchedule([custom])} onChange={vi.fn()} />);
  expect(screen.getByRole("combobox", { name: "Development start" })).toBeDisabled();
  expect(screen.getByRole("alert")).toHaveTextContent(/development/i);
});
function Form({ initial = { sprintId: "s1", plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-03" } }: { initial?: ScheduleValue }) {
  const [value, setValue] = useState(initial);
  return <><SprintFields sprints={sprints} value={value} onChange={setValue} /><output>{JSON.stringify(value)}</output></>;
}
it("keeps the selected working-day positions when moving a schedule to another sprint", async () => {
  render(<Form />);
  const sprint = screen.getByRole("combobox", { name: "Sprint" });
  if (sprint.tagName === "SELECT") await userEvent.selectOptions(sprint, "s2");
  else { await userEvent.click(sprint); await userEvent.click(screen.getByRole("option", { name: /Payments/ })); }
  expect(screen.getByRole("status")).toHaveTextContent('"plannedStartDate":"2026-12-15","plannedFinishDate":"2026-12-17"');
});
it("offers only development working days and excludes dates before the selected start from finish", async () => {
  render(<Form />);
  await userEvent.click(screen.getByRole("combobox", { name: "Development start" }));
  expect(screen.getAllByRole("option")).toHaveLength(6);
  expect(screen.queryByRole("option", { name: /8 Dec/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("option", { name: /7 Dec/ }));
  await userEvent.click(screen.getByRole("combobox", { name: "Development finish" }));
  expect(screen.getAllByRole("option")).toHaveLength(1);
  expect(screen.getByRole("option", { name: /7 Dec/ })).toBeInTheDocument();
});
it("explains invalid and missing sprint schedules without crashing", () => {
  render(<SprintFields sprints={[{ ...sprints[0], workingDates: [] }]} value={{ sprintId: "s1", plannedStartDate: "", plannedFinishDate: "" }} onChange={vi.fn()} />);
  expect(screen.getByRole("alert")).toHaveTextContent(/sprint.*working dates/i);
  expect(screen.getByRole("combobox", { name: "Development start" })).toBeDisabled();
});

it("keeps a subtask's inherited sprint disabled while allowing its working-day range to be edited", async () => {
  const onChange = vi.fn();
  render(<SprintFields inherited sprints={sprints} value={{ sprintId: "s1", plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-03" }} onChange={onChange} />);
  expect(screen.getByRole("combobox", { name: "Sprint" })).toBeDisabled();
  await userEvent.click(screen.getByRole("combobox", { name: "Development finish" }));
  await userEvent.click(screen.getByRole("option", { name: /7 Dec/ }));
  expect(onChange).toHaveBeenCalledWith({ sprintId: "s1", plannedStartDate: "2026-12-01", plannedFinishDate: "2026-12-07" });
});
