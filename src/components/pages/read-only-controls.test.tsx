import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SettingsView } from "./settings-view";
import { QueueBoard } from "./queue-board";
import { DependencyList } from "@/components/work/dependency-list";

vi.mock("@/app/actions/admin", () => ({ updateSettingsAction: vi.fn(), addLeaveAction: vi.fn(), deleteLeaveAction: vi.fn(), setWorkDaysAction: vi.fn(), convertDependencyAction: vi.fn() }));
vi.mock("@/app/actions/work", () => ({ dependencyAction: vi.fn() }));
vi.mock("@/app/actions/sprints", () => ({ sprintChoicesAction: vi.fn() }));
vi.mock("@/app/actions/planning", () => ({ reorderQueueAction: vi.fn() }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn() }), ResponsiveDialog: () => null }));
vi.mock("@/components/shell/push-toggle", () => ({ PushToggle: () => null }));

it("shows settings and holidays without saving, editing or exporting controls", () => {
  const d = { settings: { timezone: "Asia/Kolkata", autoPauseHours: 10, deadlineBufferDays: 1, overEstimateRemainderPct: 25, withinEstimateTolerancePct: 10, defaultHoursPerDay: 8, defaultWorkDays: [1, 2, 3, 4, 5] }, holidays: [{ id: "h", from: "2026-12-25", to: "2026-12-25", note: "Christmas" }], leaves: [], people: [] };
  render(<SettingsView d={d} readOnly />);
  expect(screen.getByText(/Christmas/)).toBeInTheDocument();
  expect(screen.getByLabelText("Timer auto-pause after (hours)")).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Save settings|Add holiday|Export all/ })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mon" })).toBeDisabled();
});

it("keeps workload queue details available without drag handles", () => {
  const queues = [{ id: "dev", name: "Developer", items: [{ id: "i", projectId: "p", queueOrder: 0, estimateHours: 3, title: "Search", projectCode: "P", priority: "high", status: "todo", remainingHours: 3, start: null, finish: null, overEstimate: false }] }];
  render(<QueueBoard queues={queues} readOnly />);
  expect(screen.getByRole("button", { name: /Search/ })).toBeInTheDocument();
  expect(screen.queryByLabelText("Reorder Search")).not.toBeInTheDocument();
});

it("prevents dependency actions even for a historical requester or provider", () => {
  const deps = [{ id: "dep", requesterId: "pm", providerId: "pm", requesterName: "PM", providerName: "PM", workItemId: "i", itemTitle: "Search", projectId: "p", description: "Need access", status: "open" as const, neededBy: null, keepWorking: false, providerItemId: null, createdAt: "2026-11-30T00:00:00Z", events: [] }];
  render(<DependencyList deps={deps} me="pm" readOnly />);
  expect(screen.getByText("Need access")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Acknowledge|Mark delivered|Withdraw request|Make it a task/ })).not.toBeInTheDocument();
});
