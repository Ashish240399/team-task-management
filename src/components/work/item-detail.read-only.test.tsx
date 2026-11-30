import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ItemPage } from "./item-detail";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("tab=comments") }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem: vi.fn(), version: 0, running: [], isBusy: () => false }), ResponsiveDialog: () => null }));
vi.mock("@/app/actions/work", () => ({ getItemDetailAction: vi.fn(), overrideStatusAction: vi.fn(), setBranchAction: vi.fn() }));
vi.mock("@/app/actions/items", () => ({ addCommentAction: vi.fn(), editCommentAction: vi.fn(), deleteCommentAction: vi.fn() }));
vi.mock("@/app/actions/admin", () => ({ fixCommitLinkAction: vi.fn() }));
vi.mock("@/app/actions/time", () => ({ markReviewedAction: vi.fn() }));
vi.mock("@/app/actions/planning", () => ({ setBlockedByAction: vi.fn() }));
vi.mock("@/app/actions/issues", () => ({ createIssueAction: vi.fn(), issueAction: vi.fn(), issueCommentAction: vi.fn() }));

it("lets a PM view task comments and time without comment forms or historical-owner corrections", async () => {
  const detail = {
    item: { id: "i", title: "Search", type: "task", projectId: "p", projectCode: "P", projectName: "Project", status: "todo", assigneeId: "pm", estimateHours: 3, loggedMin: 60, priority: "medium", hasSubtasks: false, origin: "original", requestedBy: "Admin", requestedAt: "2026-11-30T00:00:00Z", branch: "", submissionCount: 0 },
    sprints: [], subtasks: [], dependencies: [], issues: [], submissions: [], pendingTime: [], blockedBy: [], projectItems: [], plan: null, members: [], activity: [], users: [{ id: "pm", username: "pm", name: "Product Manager", roles: ["product_manager"] }],
    comments: [{ id: "c", authorId: "pm", body: "Existing project discussion", createdAt: "2026-11-30T00:00:00Z" }],
    segments: [{ id: "l", userId: "pm", kind: "dev", startedAt: "2026-11-30T04:00:00Z", endedAt: "2026-11-30T05:00:00Z", durationMin: 60 }],
    report: { devMin: 60, reworkMin: 0, qaMin: 0, actualMin: 60, estimateMin: 180, variancePct: 0, calendarDays: 1 },
    can: { readOnly: true, admin: false, work: false, qa: false, recordQa: false, raise: false, propose: false, reschedule: false, fixIssues: false, qaIssues: false, logIssue: false },
  };
  render(<TooltipProvider><ItemPage initial={detail as never} me="pm" /></TooltipProvider>);
  expect(screen.getByText("Existing project discussion")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Edit comment|Delete comment/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("tab", { name: /Time/ }));
  expect(screen.getAllByText(/1 h/).length).toBeGreaterThan(0);
  expect(screen.queryByRole("button", { name: /Correct|Edit time entry|Add time manually/ })).not.toBeInTheDocument();
});
