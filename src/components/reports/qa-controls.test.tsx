import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { DateRangePicker, presets } from "../date-range";
import { ScorecardView } from "./scorecard-view";
import { METRICS } from "./metrics-grid";
import type { Metrics } from "@/lib/domain/metrics";

const routing = vi.hoisted(() => ({ push: vi.fn(), path: "/reports/timesheet" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: routing.push }), usePathname: () => routing.path, useSearchParams: () => new URLSearchParams("user=qa-user") }));

describe("report range controls (rendered components, not live pages)", () => {
  beforeEach(() => { routing.push.mockReset(); });
  const expected = [
    ["This week", "2026-11-16", "2026-11-22"],
    ["Last week", "2026-11-09", "2026-11-15"],
    ["This month", "2026-11-01", "2026-11-21"],
    ["Last 30 days", "2026-10-23", "2026-11-21"],
  ];
  for (const path of ["/reports/timesheet", "/reports/scorecard", "/users/qa-user"]) {
    it.each(expected)(`${path}: %s preserves existing person filter`, (label, from, to) => {
      routing.path = path;
      render(<DateRangePicker from="2026-11-01" to="2026-11-21" today="2026-11-21" />);
      fireEvent.click(screen.getByRole("button", { name: label }));
      expect(routing.push).toHaveBeenCalledWith(`${path}?user=qa-user&from=${from}&to=${to}`);
    });
  }
  it("custom date edits preserve the other boundary and constrain reversed ranges", () => {
    routing.path = "/reports/timesheet";
    render(<DateRangePicker from="2026-11-01" to="2026-11-21" today="2026-11-21" />);
    expect(screen.getByLabelText("From")).toHaveAttribute("max", "2026-11-21");
    expect(screen.getByLabelText("To")).toHaveAttribute("min", "2026-11-01");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-05" } });
    expect(routing.push).toHaveBeenLastCalledWith("/reports/timesheet?user=qa-user&from=2026-11-05&to=2026-11-21");
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-18" } });
    expect(routing.push).toHaveBeenLastCalledWith("/reports/timesheet?user=qa-user&from=2026-11-01&to=2026-11-18");
  });
  it("handles leap-day and year boundaries in presets", () => {
    expect(presets("2028-03-01")[3]).toEqual({ label: "Last 30 days", from: "2028-02-01", to: "2028-03-01" });
    expect(presets("2027-01-01")[0]).toEqual({ label: "This week", from: "2026-12-28", to: "2027-01-03" });
    expect(presets("2026-11-22")[0]).toEqual({ label: "This week", from: "2026-11-16", to: "2026-11-22" });
  });
});

const metrics = (n: number): Metrics => ({ estimateAccuracy: { value: n, sample: 3 }, withinEstimateRate: { value: n, sample: 3 }, qaFirstPassRate: { value: n, sample: 3 }, avgSubmissionsToPass: { value: n, sample: 3 }, reworkHours: n, blockedHours: n, responsiveness: { ackHours: n, deliverHours: n, sample: 3 }, timesCausedBlock: n, utilization: n, throughput: { items: n, hours: n } });

describe("all nine scorecard column sorts", () => {
  it.each(METRICS.map((m) => [m.label]))("sorts %s in both directions", (label) => {
    const sc = { prevFrom: "2026-10-01", prevTo: "2026-10-31", rows: [2, 1, 3].map((n) => ({ id: `user-${n}`, name: `Person ${n}`, roles: ["member"], current: metrics(n), previous: metrics(n) })) };
    render(<ScorecardView sc={sc} from="2026-11-01" to="2026-11-21" />);
    const order = () => screen.getAllByRole("row").slice(1).map((row) => within(row).getByRole("link").textContent);
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(order()).toEqual(["Person 3", "Person 2", "Person 1"]);
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(order()).toEqual(["Person 1", "Person 2", "Person 3"]);
  });
});
