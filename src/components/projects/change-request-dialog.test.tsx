import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/planning", () => ({ applyChangeRequestAction: vi.fn(), previewChangeRequestAction: vi.fn() }));
vi.mock("./project-form", () => ({ DateChangeDialog: () => null }));
import { ChangeRequestDialog } from "./change-request-dialog";
it("explains why adding a change-request task requires a sprint", () => {
  render(<ChangeRequestDialog open onOpenChange={vi.fn()} projectId="p" items={[]} members={[]} deadline="2027-01-31" requesters={[]} adminName="Admin" />);
  expect(screen.getByRole("button", { name: "Add task" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Add task" })).toHaveAttribute("title", expect.stringMatching(/create a sprint/i));
  expect(screen.getByText(/Create a sprint before adding tasks/i)).toBeInTheDocument();
});
