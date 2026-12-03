import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IssueSheet } from "./issue-sheet";
import type { IssueView } from "@/server/queries";

const mk = (n: number, status: IssueView["status"], title = `Bug ${n}`): IssueView => ({
  id: `i${n}`, number: n, title, description: "Steps to reproduce", severity: "high", status,
  createdBy: "q", createdByName: "Priya QA", createdAt: "2026-11-21T08:00:00.000Z", workItemId: "w",
  events: [{ kind: "status", status: "open", by: "q", byName: "Priya QA", at: "2026-11-21T08:00:00.000Z", comment: null }],
});
const issues = [mk(1, "open", "500 on wrong password"), mk(2, "fixed", "Toast missing"), mk(3, "verified"), mk(4, "reopened")];
const dev = { fixIssues: true, qaIssues: false, logIssue: false };
const qa = { fixIssues: false, qaIssues: true, logIssue: true };
const noop = { onAction: vi.fn(), onComment: vi.fn(), onCreate: vi.fn() };

describe("IssueSheet", () => {
  it("shows issue descriptions and history without comments or mutation controls for read-only viewers", () => {
    render(<IssueSheet issues={[issues[0]]} can={{ fixIssues: false, qaIssues: false, logIssue: false }} readOnly {...noop} />);
    expect(screen.getByText("Steps to reproduce")).toBeInTheDocument();
    expect(screen.getByText(/logged it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Comment" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mark fixed|Done|Log issue/ })).not.toBeInTheDocument();
  });
  it("shows how much is left to fix", () => {
    render(<IssueSheet issues={issues} can={dev} {...noop} />);
    expect(screen.getByText("2 open · 1 to retest · 1 verified")).toBeInTheDocument();
  });

  it("developer marks an issue fixed only with a comment", async () => {
    const onAction = vi.fn();
    render(<IssueSheet issues={issues} can={dev} {...noop} onAction={onAction} />);
    const row = screen.getByRole("listitem", { name: /#1 500 on wrong password/ });
    await userEvent.click(within(row).getByRole("button", { name: "Mark fixed" }));
    const save = within(row).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.type(within(row).getByLabelText("What did you change?"), "Return 401");
    await userEvent.click(save);
    expect(onAction).toHaveBeenCalledWith("i1", "fix", "Return 401");
  });

  it("never offers Done to the developer", () => {
    render(<IssueSheet issues={issues} can={dev} {...noop} />);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
  });

  it("QA verifies a fixed issue in one tap, and reopening asks why", async () => {
    const onAction = vi.fn();
    render(<IssueSheet issues={issues} can={qa} {...noop} onAction={onAction} />);
    const row = screen.getByRole("listitem", { name: /#2 Toast missing/ });
    await userEvent.click(within(row).getByRole("button", { name: "Done" }));
    expect(onAction).toHaveBeenCalledWith("i2", "verify", undefined);
    await userEvent.click(within(row).getByRole("button", { name: "Reopen" }));
    const save = within(row).getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    await userEvent.type(within(row).getByLabelText("What's still wrong?"), "Toast still missing");
    await userEvent.click(save);
    expect(onAction).toHaveBeenCalledWith("i2", "reopen", "Toast still missing");
  });

  it("BUG-39 hides Done from whoever marked the issue fixed", () => {
    const fixedByAdmin: IssueView = { ...mk(2, "fixed", "Toast missing"), events: [...mk(2, "open").events, { kind: "status", status: "fixed", by: "a", byName: "Admin", at: "2026-11-21T09:00:00.000Z", comment: "done" }] };
    const { unmount } = render(<IssueSheet issues={[fixedByAdmin]} can={qa} me="a" {...noop} />);
    expect(screen.queryByRole("button", { name: "Done" })).toBeNull();
    unmount();
    render(<IssueSheet issues={[fixedByAdmin]} can={qa} me="q" {...noop} />);
    expect(screen.getByRole("button", { name: "Done" })).toBeInTheDocument();
  });

  it("QA logs a new issue", async () => {
    const onCreate = vi.fn();
    render(<IssueSheet issues={[]} can={qa} {...noop} onCreate={onCreate} />);
    await userEvent.click(screen.getByRole("button", { name: /log issue/i }));
    await userEvent.type(screen.getByLabelText("Title"), "Logout button missing");
    await userEvent.click(screen.getByRole("button", { name: "Add issue" }));
    expect(onCreate).toHaveBeenCalledWith({ title: "Logout button missing", description: "", severity: "medium" });
  });
});

describe("IssueSheet log-issue flow (BUG-11 / BUG-12)", () => {
  it("opens the new-issue form straight away from the Log issue button", () => {
    render(<IssueSheet issues={[]} can={qa} autoAdd {...noop} />);
    expect(screen.getByLabelText("Title")).toBeInTheDocument();
  });
  it("keeps the form and its text when saving fails", async () => {
    const onCreate = vi.fn().mockResolvedValue(false);
    render(<IssueSheet issues={[]} can={qa} autoAdd {...noop} onCreate={onCreate} />);
    await userEvent.type(screen.getByLabelText("Title"), "Crash on save");
    await userEvent.click(screen.getByRole("button", { name: "Add issue" }));
    expect(onCreate).toHaveBeenCalled();
    expect(screen.getByLabelText("Title")).toHaveValue("Crash on save");
  });
});
