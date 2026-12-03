// @vitest-environment node
import { expect, it, vi } from "vitest";
import { Children, isValidElement, type ReactNode } from "react";

const m = vi.hoisted(() => ({ me: { id: "pm", name: "Product Manager", username: "pm", roles: ["product_manager"], isAdmin: false, isQa: false }, report: vi.fn(), users: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/server/auth", () => ({ requireUser: async () => m.me, requireBusinessPage: async () => m.me, requireAdminPage: async () => { throw new Error("admin-only"); }, UserError: class extends Error {} }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`redirect:${to}`); } }));
vi.mock("@/server/queries", () => ({
  adminDashboard: async () => ({ projects: [], people: [], openDeps: [], overEstimate: [], staleDeps: [], needsReview: [], proposed: [], blocked: [], retest: [] }),
  usersAdmin: async () => [], allUsersLite: m.users, dailyWorkReport: m.report,
  qaHome: async () => ({ inQa: [], queue: [], retests: [], recentlyFailed: [] }),
}));
vi.mock("@/server/insights", () => ({ workloadNext2Weeks: async () => [], personQueues: async () => [], approvals: async () => ({}), settingsPage: async () => ({}), auditLog: async () => ({ entities: [], rows: [], pages: 1 }), scorecard: async () => ({ rows: [], prevFrom: "2026-10-01", prevTo: "2026-10-30" }), timesheet: async () => ({ rows: [] }), metricsFor: async () => ({}), userProfile: async () => ({}) }));
vi.mock("@/server/work", () => ({ getSettings: async () => ({ timezone: "Asia/Kolkata" }) }));
vi.mock("@/server/range", () => ({ readRange: async () => ({ from: "2026-11-01", to: "2026-11-30", today: "2026-11-30" }) }));
// Keep client boundaries opaque here; their read-only behavior is tested with real UI separately.
vi.mock("@/components/pages/approvals-view", () => ({ ApprovalsView: () => null }));
vi.mock("@/components/pages/settings-view", () => ({ SettingsView: () => null }));
vi.mock("@/components/pages/queue-board", () => ({ QueueBoard: () => null }));
vi.mock("@/components/users/users-view", () => ({ UsersView: () => null }));
vi.mock("@/components/work/dependency-list", () => ({ DependencyList: () => null }));
vi.mock("@/components/pages/live-now", () => ({ LiveNow: () => null }));
vi.mock("@/components/pages/open-item-button", () => ({ OpenItemButton: () => null }));
vi.mock("@/components/pages/project-card", () => ({ ProjectCard: () => null }));
vi.mock("@/components/pages/item-list", () => ({ ItemList: () => null }));
vi.mock("@/components/reports/daily-report", () => ({ DailyReportView: () => null }));
vi.mock("@/components/reports/scorecard-view", () => ({ ScorecardView: () => null }));
vi.mock("@/components/reports/timesheet-view", () => ({ TimesheetView: () => null }));
vi.mock("@/components/reports/profile-view", () => ({ ProfileView: () => null }));

import Home from "./page";
import Dashboard from "./dashboard/page";
import Approvals from "./approvals/page";
import Users from "./users/page";
import Settings from "./settings/page";
import Workload from "./workload/page";
import Audit from "./audit/page";
import Scorecard from "./reports/scorecard/page";
import Qa from "./qa/page";
import Reports from "./reports/page";
import Assistant from "./assistant/page";
import Me from "./me/page";
import { ProfileView } from "@/components/reports/profile-view";
import { SettingsView } from "@/components/pages/settings-view";
import { UsersView } from "@/components/users/users-view";
import { ApprovalsView } from "@/components/pages/approvals-view";

function propsFor(node: ReactNode, type: unknown): Record<string, unknown> | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === type) return child.props;
    const found = propsFor(child.props.children, type);
    if (found) return found;
  }
}
it("lands the PM on Dashboard and keeps the Assistant URL admin-only", async () => {
  await expect(Home()).rejects.toThrow("redirect:/dashboard");
  await expect(Assistant()).rejects.toThrow("admin-only");
});
it.each([["dashboard", () => Dashboard()], ["workload", () => Workload()], ["audit", () => Audit({ searchParams: Promise.resolve({}) })], ["scorecard", () => Scorecard({ searchParams: Promise.resolve({}) })], ["QA", () => Qa()]] as const)("opens the %s business page for a PM", async (_name, page) => {
  expect(isValidElement(await page())).toBe(true);
});
it.each([["settings", Settings, SettingsView], ["team", Users, UsersView], ["approvals", Approvals, ApprovalsView]] as const)("renders %s in read-only mode", async (_name, page, view) => {
  expect(propsFor(await page(), view)).toMatchObject({ readOnly: true });
});
it("lets the PM choose another person's daily report", async () => {
  m.users.mockResolvedValue([{ id: "dev", name: "Developer", roles: ["member"] }]);
  m.report.mockResolvedValue({});
  await Reports({ searchParams: Promise.resolve({ user: "dev", date: "2026-11-30" }) });
  expect(m.report).toHaveBeenCalledWith(m.me, "dev", "2026-11-30");
});
it("keeps the PM's direct profile page read-only", async () => {
  expect(propsFor(await Me({ searchParams: Promise.resolve({}) }), ProfileView)).toMatchObject({ isAdmin: false, readOnly: true });
});
