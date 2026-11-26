import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SubmitForm } from "./submit-form";

const GH = "https://github.com/acme/web-app/commit/a1b2c3d4e5";

describe("SubmitForm (screen 8)", () => {
  it("shows the parsed provider, repo and short SHA after pasting a link", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    expect(screen.getByText("GitHub · acme/web-app · a1b2c3d")).toBeInTheDocument();
  });

  it("shows the PRD error for a branch link", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Commit link 1"), "https://github.com/acme/web/tree/main");
    expect(screen.getByText("Paste a commit link, not a branch or file link")).toBeInTheDocument();
  });

  it("only asks for a fix description from submission #2", () => {
    const { rerender } = render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    expect(screen.queryByLabelText(/What was failing/)).not.toBeInTheDocument();
    rerender(<SubmitForm submissionNumber={2} qaRequiredDefault lastFailReason="500 on wrong password" onSubmit={vi.fn()} />);
    expect(screen.getByLabelText(/What was failing/)).toBeInTheDocument();
    expect(screen.getByText(/500 on wrong password/)).toBeInTheDocument();
  });

  it("BUG-03 a QA-failed item can't pick No QA needed", () => {
    render(<SubmitForm submissionNumber={2} qaRequiredDefault={false} qaLocked onSubmit={vi.fn()} />);
    expect(screen.getByLabelText("No QA needed")).toBeDisabled();
    expect(screen.getByLabelText("Yes, QA can start")).toBeChecked();
    expect(screen.getByText(/goes back to QA/)).toBeInTheDocument();
  });

  it("BUG-14 says which required fields are still missing", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    expect(screen.queryByText(/Still needed/)).toBeNull();
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    expect(screen.getByText("Still needed: what the commit does")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("What does commit 1 do?"), "Signup");
    expect(screen.queryByText(/Still needed/)).toBeNull();
  });

  it("BUG-58 warns when no time is logged", () => {
    const { rerender } = render(<SubmitForm submissionNumber={1} qaRequiredDefault loggedMin={0} onSubmit={vi.fn()} />);
    expect(screen.getByText(/No time is logged on this item/)).toBeInTheDocument();
    rerender(<SubmitForm submissionNumber={1} qaRequiredDefault loggedMin={30} onSubmit={vi.fn()} />);
    expect(screen.queryByText(/No time is logged/)).toBeNull();
  });

  it("BUG-19 flags a commit that was already submitted, before submit", async () => {
    render(<SubmitForm submissionNumber={2} qaRequiredDefault usedCommitIds={["a1b2c3d4e5"]} onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    expect(screen.getByText("This commit was already submitted on this item")).toBeInTheDocument();
  });

  it("can add another commit row", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /add another commit/i }));
    expect(screen.getByLabelText("Commit link 2")).toBeInTheDocument();
  });

  it("requires each filled commit row to be valid, then sends the payload", async () => {
    const onSubmit = vi.fn();
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={onSubmit} />);
    const submit = screen.getByRole("button", { name: /submit/i });
    expect(submit).toBeEnabled();
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText("What does commit 1 do?"), "Login API integration");
    expect(submit).toBeEnabled();
    await userEvent.click(screen.getByLabelText(/No QA needed/));
    await userEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith({
      commits: [{ url: GH, description: "Login API integration" }],
      fixDescription: undefined,
      note: undefined,
      qaReady: false,
    });
  });

  it("submits without commits when the optional row is blank", async () => {
    const onSubmit = vi.fn();
    render(<SubmitForm submissionNumber={1} qaRequiredDefault={false} onSubmit={onSubmit} />);
    await userEvent.click(screen.getByRole("button", { name: "Submit #1" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ commits: [], qaReady: false }));
  });

  it("requires a link for a commit row containing only a description", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("What does commit 1 do?"), "Updated docs");
    expect(screen.getByRole("button", { name: "Submit #1" })).toBeDisabled();
    expect(screen.getByText("Still needed: commit link")).toBeInTheDocument();
  });

  it("ignores blank optional rows alongside a valid commit", async () => {
    const onSubmit = vi.fn();
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    await userEvent.type(screen.getByLabelText("What does commit 1 do?"), "Signup");
    await userEvent.click(screen.getByRole("button", { name: /add another commit/i }));
    await userEvent.click(screen.getByRole("button", { name: "Submit #1" }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ commits: [{ url: GH, description: "Signup" }] }));
  });

  it("asks for the branch when the task has none, and sends it", async () => {
    const onSubmit = vi.fn();
    render(<SubmitForm submissionNumber={1} qaRequiredDefault needsBranch onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("Commit link 1"), GH);
    await userEvent.type(screen.getByLabelText("What does commit 1 do?"), "Signup form");
    const submit = screen.getByRole("button", { name: /Submit #1/ });
    expect(submit).toBeDisabled();
    expect(screen.getByText(/Still needed: the branch name/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/Branch name/), "feature/signup");
    await userEvent.click(submit);
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ branch: "feature/signup" }));
  });

  it("doesn't show the branch field when the task already has one", () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    expect(screen.queryByLabelText(/Branch name/)).not.toBeInTheDocument();
  });
});
