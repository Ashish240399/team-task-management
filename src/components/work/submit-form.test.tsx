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

  it("can add another commit row", async () => {
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /add another commit/i }));
    expect(screen.getByLabelText("Commit link 2")).toBeInTheDocument();
  });

  it("keeps submit disabled until every row is valid, then sends the payload", async () => {
    const onSubmit = vi.fn();
    render(<SubmitForm submissionNumber={1} qaRequiredDefault onSubmit={onSubmit} />);
    const submit = screen.getByRole("button", { name: /submit/i });
    expect(submit).toBeDisabled();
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
});
