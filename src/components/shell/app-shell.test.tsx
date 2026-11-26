import { afterEach, expect, it, vi } from "vitest";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ unread: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/notifications" }));
vi.mock("@/app/actions/notifications", () => ({ unreadCountAction: m.unread }));
vi.mock("@/app/actions/auth", () => ({ logoutAction: vi.fn() }));
vi.mock("./push-toggle", () => ({ PushToggle: () => null }));
vi.mock("./account-dialog", () => ({ AccountDialog: () => null }));
vi.mock("@/components/work/timer-bar", () => ({ TimerBar: () => null }));
vi.mock("./link-pending", () => ({ LinkIcon: () => null }));
import { AppShell } from "./app-shell";

it("includes My work in the admin sidebar and mobile More menu", async () => {
  render(<AppShell me={{ name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false }} unread={0}>Admin</AppShell>);
  const sidebar = within(screen.getByRole("complementary"));
  const more = screen.getByRole("button", { name: "More" });
  const tabs = within(more.closest("nav")!);
  expect(sidebar.getByRole("link", { name: "My work" })).toHaveAttribute("href", "/my-work");
  expect(tabs.getAllByRole("link").map(link => link.getAttribute("href"))).toEqual(["/dashboard", "/projects", "/qa", "/approvals"]);
  await userEvent.click(more);
  expect(within(screen.getByRole("dialog", { name: "Menu" })).getByRole("link", { name: "My work" })).toHaveAttribute("href", "/my-work");
});

it("offers an explicit admin Change password action in the account menu", async () => {
  render(<AppShell me={{ name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false }} unread={0}>Admin</AppShell>);
  await userEvent.click(screen.getByRole("button", { name: "Account menu" }));
  expect(screen.getByRole("menuitem", { name: "Change password" })).toBeInTheDocument();
});
it("exposes theme selection in the shared header for members", () => {
  render(<AppShell me={{ name: "Dev", username: "dev", roles: ["member"], isAdmin: false, isQa: false }} unread={0}>Member</AppShell>);
  expect(screen.getByRole("button", { name: "Change theme" })).toBeInTheDocument();
});
afterEach(() => vi.useRealTimers());
it("shows the Assistant navigation only to Admins", () => {
  const { unmount } = render(<AppShell me={{ name: "Admin", username: "admin", roles: ["admin"], isAdmin: true, isQa: false }} unread={0}>Admin</AppShell>);
  expect(screen.getByRole("link", { name: "Assistant" })).toHaveAttribute("href", "/assistant");
  unmount();
  render(<AppShell me={{ name: "Dev", username: "dev", roles: ["member"], isAdmin: false, isQa: false }} unread={0}>Member</AppShell>);
  expect(screen.queryByRole("link", { name: "Assistant" })).not.toBeInTheDocument();
});
it("clears the bell immediately and ignores an older poll that finishes after a read", async () => {
  vi.useFakeTimers();
  let finish: (result: { ok: true; data: number }) => void = () => {};
  m.unread.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<AppShell me={{ name: "Dev", username: "dev", roles: ["member"], isAdmin: false, isQa: false }} unread={1}>Notifications</AppShell>);
  expect(screen.getByRole("link", { name: "Notifications (1 unread)" })).toBeInTheDocument();
  await act(async () => { vi.advanceTimersByTime(45000); });
  act(() => { window.dispatchEvent(new CustomEvent("teamtrack:notifications-read", { detail: 0 })); });
  expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument();
  await act(async () => { finish({ ok: true, data: 1 }); });
  expect(screen.getByRole("link", { name: "Notifications" })).toBeInTheDocument();
});
