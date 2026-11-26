import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import type { RunningTimer } from "@/server/queries";
const work = vi.hoisted(() => ({ running: [] as NonNullable<RunningTimer>[] }));
vi.mock("./work-provider", () => ({ useWork: () => ({ pending: false, isBusy: () => false, running: work.running }) }));
import { ItemActions } from "./item-actions";

const can = { work: true, qa: false, recordQa: false };
beforeEach(() => { work.running = []; });

it("explains why work is disabled before the sprint starts", () => {
  render(<ItemActions item={{ id: "work", title: "Validation", status: "todo", executionBlockedReason: "Sprint starts on 2026-11-30." }} can={can} />);
  expect(screen.getByRole("button", { name: "Start" })).toBeDisabled();
  expect(screen.getByText("Sprint starts on 2026-11-30.")).toBeInTheDocument();
});

it("shows Pause for each running item and Resume for a different item", () => {
  const running = { projectId: "app", projectCode: "APP", kind: "dev" as const, startedAt: "2026-11-24T10:00:00Z", accumulatedMs: 0 };
  work.running = [
    { ...running, itemId: "one", title: "Validation" },
    { ...running, itemId: "two", title: "Export report" },
  ];
  render(<>
    <section aria-label="Validation"><ItemActions item={{ id: "one", title: "Validation", status: "in_progress" }} can={can} /></section>
    <section aria-label="Export report"><ItemActions item={{ id: "two", title: "Export report", status: "in_progress" }} can={can} /></section>
    <section aria-label="Review"><ItemActions item={{ id: "three", title: "Review", status: "in_progress" }} can={can} /></section>
  </>);
  expect(within(screen.getByRole("region", { name: "Validation" })).getByRole("button", { name: "Pause" })).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Export report" })).getByRole("button", { name: "Pause" })).toBeInTheDocument();
  expect(within(screen.getByRole("region", { name: "Review" })).getByRole("button", { name: "Resume" })).toBeInTheDocument();
});
