import { expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
vi.mock("./work-provider", () => ({ useWork: () => ({ pending: false, isBusy: () => false, running: null }) }));
import { ItemActions } from "./item-actions";
it("explains why work is disabled before the sprint starts", () => {
  render(<ItemActions item={{ id: "work", title: "Validation", status: "todo", executionBlockedReason: "Sprint starts on 2026-11-30." } as never} can={{ work: true, qa: false, recordQa: false }} />);
  expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  expect(screen.getByText("Sprint starts on 2026-11-30.")).toBeInTheDocument();
});
