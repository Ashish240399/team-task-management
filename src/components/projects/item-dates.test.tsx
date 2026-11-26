import { beforeAll, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { SprintRow } from "@/lib/domain/sprints";
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ open, children, title, description }: { open: boolean; children: React.ReactNode; title: string; description: string }) => open ? <div role="dialog" aria-label={title}><p>{description}</p>{children}</div> : null }));
vi.mock("@/app/actions/items", () => ({ updateItemDatesAction: vi.fn() }));
import { updateItemDatesAction } from "@/app/actions/items";
import { ItemDatesButton } from "./item-dates";
beforeAll(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLElement.prototype.hasPointerCapture = () => false;
  HTMLElement.prototype.releasePointerCapture = vi.fn();
});
const sprint: SprintRow = { id: "s", projectId: "p", name: "Sprint 1", startDate: "2026-11-30", workingDates: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"] };
const item = { id: "i", sprintId: "s", plannedStartDate: "2026-11-30", plannedFinishDate: "2026-12-01" };
it("submits only requested dates and explains approval", async () => {
  vi.mocked(updateItemDatesAction).mockResolvedValue({ ok: true, data: { pendingApproval: true } });
  const done = vi.fn(); render(<ItemDatesButton item={item} sprint={sprint} onDone={done} requiresApproval />);
  await userEvent.click(screen.getByRole("button", { name: "Request date change" }));
  expect(screen.getByText(/An admin must approve/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Submit request" }));
  expect(updateItemDatesAction).toHaveBeenCalledWith("i", { plannedStartDate: item.plannedStartDate, plannedFinishDate: item.plannedFinishDate });
  expect(done).toHaveBeenCalled();
});
it("offers only development working days within the existing sprint", async () => {
  render(<ItemDatesButton item={item} sprint={sprint} onDone={vi.fn()} requiresApproval />);
  await userEvent.click(screen.getByRole("button", { name: "Request date change" }));
  await userEvent.click(screen.getByRole("combobox", { name: "Development start" }));
  expect(screen.getAllByRole("option")).toHaveLength(6);
  expect(screen.queryByRole("option", { name: /8 Dec/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("combobox", { name: "Sprint" })).not.toBeInTheDocument();
});
