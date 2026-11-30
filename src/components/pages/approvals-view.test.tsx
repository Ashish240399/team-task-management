import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const a = vi.hoisted(() => ({ manual: vi.fn(), correction: vi.fn(), proposal: vi.fn(), dates: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn() }) }));
vi.mock("@/components/work/time-entry-dialog", () => ({ TimeEntryDialog: () => null }));
vi.mock("@/app/actions/time", () => ({ decideManualEntryAction: a.manual, decideCorrectionAction: a.correction, markReviewedAction: vi.fn() }));
vi.mock("@/app/actions/items", () => ({ approveProposalAction: a.proposal, decideItemDatesAction: a.dates }));

import { ApprovalsView, correctionDelta } from "./approvals-view";

const d = {
  manual: [{ id: "m1", user: "test user2", itemId: "i", projectId: "p", item: "Signup", startedAt: "2026-11-21T04:00:00Z", endedAt: "2026-11-21T05:00:00Z", durationMin: 60, reason: "meeting" }],
  corrections: [],
  proposed: [{ id: "s1", title: "Email check", description: "", user: "test user2", projectId: "p", parent: "Signup" }],
  review: [],
};

describe("Approvals", () => {
  it("lets Product Managers inspect requests without approval or editing controls", () => {
    render(<ApprovalsView d={d as never} readOnly />);
    expect(screen.getByRole("button", { name: "Signup" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Email check" })).toBeInTheDocument();
    expect(screen.getByText(/meeting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Approve|Reject|Fix time|It’s fine/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });
  it("shows current and proposed dates and approves the exact request", async () => {
    a.dates.mockResolvedValue({ ok: true });
    render(<ApprovalsView d={{ ...d, manual: [], proposed: [], dateChanges: [{ itemId: "i", requestId: "request", title: "Login", user: "Developer", projectName: "Project", sprintName: "Sprint 1", currentStart: "2026-11-30", currentFinish: "2026-12-01", requestedStart: "2026-12-01", requestedFinish: "2026-12-02", requestedAt: "2026-11-26T10:00:00Z" }] } as never} />);
    expect(screen.getByText(/Current 2026-11-30/)).toHaveTextContent(/Requested 2026-12-01 – 2026-12-02/);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(a.dates).toHaveBeenCalledWith("i", "request", true);
  });
  it("BUG-46 rejecting asks for a reason and sends it", async () => {
    a.manual.mockResolvedValue({ ok: true });
    render(<ApprovalsView d={d as never} />);
    await userEvent.click(screen.getAllByRole("button", { name: /Reject/ })[0]);
    const confirm = screen.getByRole("button", { name: "Reject" });
    expect(confirm).toBeDisabled();
    expect(a.manual).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText(/Reason/), "Already on the timer");
    await userEvent.click(confirm);
    expect(a.manual).toHaveBeenCalledWith("m1", false, "Already on the timer");
  });

  it("BUG-67 labels the estimate box and explains the disabled Approve", () => {
    render(<ApprovalsView d={d as never} />);
    expect(screen.getByLabelText("Estimate for Email check")).toHaveAttribute("placeholder", "hours");
    expect(screen.getByTitle("Set an estimate first")).toBeDisabled();
  });

  it("BUG-67 shows how much a correction changes the entry", () => {
    expect(correctionDelta("2026-11-21T04:00:00Z", "2026-11-21T05:00:00Z", "2026-11-21T04:00:00Z", "2026-11-21T06:00:00Z")).toBe("+1 h");
    expect(correctionDelta("2026-11-21T04:00:00Z", "2026-11-21T05:00:00Z", "2026-11-21T04:30:00Z", "2026-11-21T05:00:00Z")).toBe("−30 m");
  });
});

it("uses the sprint working-day picker for proposal approval and disables scheduling without a calendar", () => {
  render(<ApprovalsView d={d as never} />);
  expect(screen.getByRole("combobox", { name: "Development start for Email check" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "Development finish for Email check" })).toBeDisabled();
});
it("labels task proposals with project context without an empty parent label", () => {
  render(<ApprovalsView d={{ ...d, manual: [], proposed: [{ ...d.proposed[0], parent: "", projectName: "Search project", sprintName: "Sprint 1" }] } as never} />);
  expect(screen.getByText("Proposed tasks and subtasks")).toBeInTheDocument();
  expect(screen.getByText(/Task proposal.*Search project.*Sprint 1/)).toBeInTheDocument();
  expect(screen.queryByText(/Under “?”/)).not.toBeInTheDocument();
});
