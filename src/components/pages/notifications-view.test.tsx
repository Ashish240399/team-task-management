import { beforeEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ read: vi.fn(), push: vi.fn(), error: vi.fn() }));
vi.mock("@/app/actions/notifications", () => ({ markReadAction: m.read }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: m.push }) }));
vi.mock("sonner", () => ({ toast: { error: m.error } }));
import { NotificationsView } from "./notifications-view";
const item = { id: "one", type: "assigned", text: "Assigned to you", href: "/items/one", isRead: false, createdAt: "2026-11-24T10:00:00Z" };
beforeEach(() => { vi.clearAllMocks(); m.read.mockResolvedValue({ ok: true, data: 0 }); });
it("leaves notifications readable without triggering read mutations in read-only mode", async () => {
  render(<NotificationsView items={[item]} readOnly />);
  await act(async () => {});
  expect(screen.getByRole("link", { name: /Assigned/ })).toHaveAttribute("href", "/items/one");
  expect(screen.queryByRole("button", { name: "Mark all as read" })).not.toBeInTheDocument();
  expect(m.read).not.toHaveBeenCalled();
});
it("marks displayed unread notifications when shown and clears their unread styling", async () => {
  render(<NotificationsView items={[item]} />);
  await waitFor(() => expect(m.read).toHaveBeenCalledWith(["one"]));
  await waitFor(() => expect(screen.getByText(item.text)).not.toHaveClass("font-medium"));
});
it("reports a failed read and keeps the notification unread", async () => {
  m.read.mockResolvedValue({ ok: false, error: "Connection lost" });
  render(<NotificationsView items={[item]} />);
  await waitFor(() => expect(m.error).toHaveBeenCalledWith("Connection lost"));
  expect(screen.getByText(item.text)).toHaveClass("font-medium");
});
it("does not navigate away from an unread notification until its read is saved", async () => {
  m.read.mockResolvedValue({ ok: false, error: "Connection lost" });
  render(<NotificationsView items={[item]} />);
  await userEvent.click(screen.getByRole("link", { name: /Assigned/ }));
  expect(m.push).not.toHaveBeenCalled();
  expect(m.error).toHaveBeenCalled();
});
it("reports a network failure without clearing the unread state", async () => {
  m.read.mockRejectedValue(new Error("Network unavailable"));
  render(<NotificationsView items={[item]} />);
  await waitFor(() => expect(m.error).toHaveBeenCalledWith(expect.stringMatching(/read|connection|again/i)));
  expect(screen.getByText(item.text)).toHaveClass("font-medium");
});
it("keeps mark all available after the newest 100 are read so older unread notifications can be cleared", async () => {
  m.read.mockResolvedValue({ ok: true, data: 1 });
  const newest = Array.from({ length: 100 }, (_, index) => ({ ...item, id: String(index), isRead: true }));
  render(<NotificationsView items={newest} />);
  await userEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  expect(m.read).toHaveBeenCalledWith(undefined);
});
it("serializes overlapping reads so older responses cannot restore a stale unread count", async () => {
  let finish: (result: { ok: true; data: number }) => void = () => {};
  m.read.mockReturnValueOnce(new Promise(resolve => { finish = resolve; })).mockResolvedValue({ ok: true, data: 0 });
  render(<NotificationsView items={[item]} />);
  await waitFor(() => expect(m.read).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole("link", { name: /Assigned/ }));
  await act(async () => {});
  expect(m.read).toHaveBeenCalledTimes(1);
  await act(async () => { finish({ ok: true, data: 1 }); });
  await waitFor(() => expect(m.read).toHaveBeenCalledTimes(2));
});
