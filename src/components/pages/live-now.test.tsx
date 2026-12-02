import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { ComponentProps } from "react";

const { openItem } = vi.hoisted(() => ({ openItem: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem }) }));
vi.mock("@/components/work/item-actions", () => ({ PauseButton: () => null }));

import { LiveNow } from "./live-now";

afterEach(() => vi.useRealTimers());

it("labels a developer who has finished working as Offline instead of Not started", () => {
  render(<LiveNow people={[{ id: "dev", name: "Developer", capacityMin: 480, todayMin: 120, state: "offline", current: [] }]} />);
  expect(screen.getByText("Offline")).toBeInTheDocument();
  expect(screen.queryByText("On break")).not.toBeInTheDocument();
});

it("shows each running task's elapsed time and opens the selected task", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-26T10:55:00Z"));
  const people: ComponentProps<typeof LiveNow>["people"] = [{
    id: "developer", name: "Developer", capacityMin: 480, todayMin: 55, state: "working",
    current: [
      { itemId: "search", title: "Search", kind: "dev", startedAt: "2026-11-26T10:30:00Z" },
      { itemId: "checkout", title: "Checkout", kind: "qa", startedAt: "2026-11-26T10:45:00Z" },
    ],
  }];
  render(<LiveNow people={people} />);

  fireEvent.click(screen.getByRole("button", { name: "On Search · 25 m" }));
  expect(openItem).toHaveBeenLastCalledWith("search");
  fireEvent.click(screen.getByRole("button", { name: "Testing Checkout · 10 m" }));
  expect(openItem).toHaveBeenLastCalledWith("checkout");
});
