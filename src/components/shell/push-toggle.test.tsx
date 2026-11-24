import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "dGVzdA";
  return { save: vi.fn(), remove: vi.fn(), getSubscription: vi.fn(), subscribe: vi.fn(), unsubscribe: vi.fn(), permission: vi.fn() };
});
vi.mock("@/app/actions/admin", () => ({ savePushSubscriptionAction: m.save, deletePushSubscriptionAction: m.remove }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { PushToggle } from "./push-toggle";

const subscription = { endpoint: "https://fake.test", unsubscribe: m.unsubscribe, toJSON: () => ({ endpoint: "https://fake.test", keys: { p256dh: "fake", auth: "fake" } }) };
beforeEach(() => {
  vi.resetAllMocks();
  m.save.mockResolvedValue({ ok: true }); m.remove.mockResolvedValue({ ok: true });
  m.unsubscribe.mockResolvedValue(true); m.permission.mockResolvedValue("granted");
  m.getSubscription.mockResolvedValue(null); m.subscribe.mockResolvedValue(subscription);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: m.getSubscription, subscribe: m.subscribe } }) } });
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { requestPermission: m.permission });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("push state bound to approval", () => {
  it.each([true, false])("waits for the browser subscription before allowing desired state %s", async desiredState => {
    let resolve!: (value: null) => void;
    m.getSubscription.mockReturnValue(new Promise<null>(done => { resolve = done; }));
    render(<PushToggle desiredState={desiredState} />);
    const toggle = await screen.findByRole("switch");
    expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(m.save).not.toHaveBeenCalled(); expect(m.remove).not.toHaveBeenCalled();
    await act(async () => resolve(null));
  });

  it("cannot enable notifications after approval to disable an already disabled browser", async () => {
    render(<PushToggle desiredState={false} />);
    await screen.findByText("Push notifications are already off for this device.");
    const toggle = screen.getByRole("switch");
    expect(toggle).not.toBeChecked(); expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(m.subscribe).not.toHaveBeenCalled(); expect(m.save).not.toHaveBeenCalled();
  });

  it("cannot disable notifications after approval to enable an already enabled browser", async () => {
    m.getSubscription.mockResolvedValue(subscription);
    render(<PushToggle desiredState />);
    await screen.findByText("Push notifications are already on for this device.");
    const toggle = screen.getByRole("switch");
    expect(toggle).toBeChecked(); expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(m.remove).not.toHaveBeenCalled(); expect(m.unsubscribe).not.toHaveBeenCalled();
  });

  it("enables only once for an enable approval and then locks the resulting state", async () => {
    render(<PushToggle desiredState />);
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(toggle).toBeDisabled();
    fireEvent.click(toggle);
    expect(m.save).toHaveBeenCalledExactlyOnceWith({ endpoint: "https://fake.test", keys: { p256dh: "fake", auth: "fake" } });
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("disables only once for a disable approval and never offers to enable afterward", async () => {
    m.getSubscription.mockResolvedValue(subscription);
    render(<PushToggle desiredState={false} />);
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(toggle).toBeDisabled();
    expect(m.remove).toHaveBeenCalledExactlyOnceWith("https://fake.test");
    expect(m.unsubscribe).toHaveBeenCalledExactlyOnceWith();
    fireEvent.click(toggle);
    expect(m.subscribe).not.toHaveBeenCalled();
  });

  it("does not unsubscribe or claim disabled when the authenticated deletion fails", async () => {
    m.getSubscription.mockResolvedValue(subscription); m.remove.mockResolvedValue({ ok: false, error: "Session ended" });
    render(<PushToggle desiredState={false} />);
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(m.remove).toHaveBeenCalledTimes(1));
    expect(toggle).toBeChecked(); expect(m.unsubscribe).not.toHaveBeenCalled();
  });

  it("preserves the ordinary two-way toggle when desiredState is absent", async () => {
    render(<PushToggle />);
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    expect(toggle).toBeEnabled();
    m.getSubscription.mockResolvedValue(subscription);
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(m.remove).toHaveBeenCalledExactlyOnceWith("https://fake.test");
  });
});
