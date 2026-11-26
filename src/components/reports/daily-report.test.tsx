import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { DailyReportView } from "./daily-report";
import { TooltipProvider } from "@/components/ui/tooltip";

const { openItem } = vi.hoisted(() => ({ openItem: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/components/work/work-provider", () => ({ useWork: () => ({ openItem }) }));

it("keeps simultaneous task segments in separate inspectable timeline rows", () => {
  const data: ComponentProps<typeof DailyReportView>["data"] = {
    user: { id: "dev", name: "Developer" }, date: "2026-11-26", dayStart: "2026-11-25T18:30:00.000Z",
    report: { firstStart: "2026-11-26T04:00:00.000Z", lastStop: "2026-11-26T05:00:00.000Z", workedMin: 120, breakMin: 0, breakCount: 0, breaksByReason: {}, breaks: [], capacityMin: 480, utilizationPct: 25,
      perTask: [{ workItemId: "a", title: "Search", minutes: 60, projectId: "project", projectCode: "NSA" }, { workItemId: "b", title: "Checkout", minutes: 60, projectId: "project", projectCode: "NSA" }],
    },
    segments: [
      { workItemId: "a", title: "Search", projectId: "project", projectCode: "NSA", startedAt: "2026-11-26T04:00:00.000Z", endedAt: "2026-11-26T05:00:00.000Z", durationMin: 60, kind: "dev", source: "timer", running: false, pauseReason: null },
      { workItemId: "b", title: "Checkout", projectId: "project", projectCode: "NSA", startedAt: "2026-11-26T04:00:00.000Z", endedAt: "2026-11-26T05:00:00.000Z", durationMin: 60, kind: "dev", source: "timer", running: false, pauseReason: null },
    ],
  };
  render(<TooltipProvider><DailyReportView data={data} people={[]} today="2026-11-26" /></TooltipProvider>);
  fireEvent.click(within(screen.getByRole("group", { name: "Timeline: Search" })).getByRole("button", { name: "Search" }));
  expect(openItem).toHaveBeenLastCalledWith("a");
  fireEvent.click(within(screen.getByRole("group", { name: "Timeline: Checkout" })).getByRole("button", { name: "Checkout" }));
  expect(openItem).toHaveBeenLastCalledWith("b");
});
