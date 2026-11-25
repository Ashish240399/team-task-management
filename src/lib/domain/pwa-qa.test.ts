// @vitest-environment node
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("PWA worker QA (isolated worker simulation, not an installed browser)", () => {
  let handlers: Record<string, (event: Record<string, unknown>) => void>;
  let cache: { addAll: ReturnType<typeof vi.fn>; put: ReturnType<typeof vi.fn> };
  let caches: { open: ReturnType<typeof vi.fn>; keys: ReturnType<typeof vi.fn>; delete: ReturnType<typeof vi.fn>; match: ReturnType<typeof vi.fn> };
  let network: ReturnType<typeof vi.fn>;
  let worker: { registration: { showNotification: ReturnType<typeof vi.fn> }; clients: { claim: ReturnType<typeof vi.fn>; matchAll: ReturnType<typeof vi.fn>; openWindow: ReturnType<typeof vi.fn> }; skipWaiting: ReturnType<typeof vi.fn>; location: { origin: string }; addEventListener: (type: string, handler: (event: Record<string, unknown>) => void) => void };
  beforeEach(() => {
    handlers = {};
    cache = { addAll: vi.fn().mockResolvedValue(undefined), put: vi.fn().mockResolvedValue(undefined) };
    caches = { open: vi.fn().mockResolvedValue(cache), keys: vi.fn().mockResolvedValue(["old-cache", "teamtrack-v1"]), delete: vi.fn().mockResolvedValue(true), match: vi.fn().mockResolvedValue("offline-page") };
    network = vi.fn();
    worker = { location: { origin: "https://qa.invalid" }, addEventListener: (type, handler) => { handlers[type] = handler; }, skipWaiting: vi.fn(), registration: { showNotification: vi.fn().mockResolvedValue(undefined) }, clients: { claim: vi.fn(), matchAll: vi.fn().mockResolvedValue([]), openWindow: vi.fn() } };
    runInNewContext(readFileSync("public/sw.js", "utf8"), { self: worker, caches, fetch: network, URL });
  });
  const wait = async (type: string, values: Record<string, unknown> = {}) => {
    let pending: unknown;
    handlers[type]({ ...values, waitUntil: (promise: unknown) => { pending = promise; } });
    await pending;
  };
  const fetchPage = () => {
    let pending: unknown;
    handlers.fetch({ request: { method: "GET", url: "https://qa.invalid/projects", mode: "navigate" }, respondWith: (promise: unknown) => { pending = promise; } });
    return pending;
  };
  it("pre-caches the offline page, manifest and icons on install", async () => {
    await wait("install");
    expect(cache.addAll).toHaveBeenCalledWith(["/offline.html", "/icon.svg", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"]);
    expect(worker.skipWaiting).toHaveBeenCalledOnce();
  });
  it("cleans older caches and claims clients on activation", async () => {
    await wait("activate");
    expect(caches.delete.mock.calls).toEqual([["old-cache"]]);
    expect(worker.clients.claim).toHaveBeenCalledOnce();
  });
  it("serves an offline fallback when a page navigation loses its network", async () => {
    network.mockRejectedValue(new Error("offline"));
    expect(await fetchPage()).toBe("offline-page");
    expect(caches.match).toHaveBeenCalledWith("/offline.html");
  });
  it("uses a fresh network page when online without caching private page data", async () => {
    network.mockResolvedValue("fresh-page");
    expect(await fetchPage()).toBe("fresh-page");
    expect(cache.put).not.toHaveBeenCalled();
    expect(caches.match).not.toHaveBeenCalled();
    expect(network).toHaveBeenCalledWith(expect.objectContaining({ url: "https://qa.invalid/projects" }), { cache: "no-store" });
  });
  it("does not intercept POSTs or cross-origin requests", () => {
    const respondWith = vi.fn();
    handlers.fetch({ request: { method: "POST", url: "https://qa.invalid/projects" }, respondWith });
    handlers.fetch({ request: { method: "GET", url: "https://other.invalid/a", mode: "navigate" }, respondWith });
    expect(respondWith).not.toHaveBeenCalled();
  });
  it("shows a supplied push title, body and destination", async () => {
    await wait("push", { data: { json: () => ({ title: "QA passed", body: "Ready for prod", url: "/qa" }) } });
    expect(worker.registration.showNotification).toHaveBeenCalledWith("QA passed", expect.objectContaining({ body: "Ready for prod", data: { url: "/qa" } }));
  });
  it("uses a default notification for malformed push data", async () => {
    await wait("push", { data: { json: () => { throw new Error("malformed"); } } });
    expect(worker.registration.showNotification).toHaveBeenCalledWith("TeamTrack", expect.objectContaining({ body: "You have a new notification" }));
  });
  it("opens a notification destination when no app window exists", async () => {
    const close = vi.fn();
    await wait("notificationclick", { notification: { close, data: { url: "/qa" } } });
    expect(close).toHaveBeenCalledOnce();
    expect(worker.clients.openWindow).toHaveBeenCalledWith("/qa");
  });
  it("focuses an existing app window after navigating to the notification", async () => {
    const client = { focus: vi.fn(), navigate: vi.fn() };
    worker.clients.matchAll.mockResolvedValue([client]);
    await wait("notificationclick", { notification: { close: vi.fn(), data: { url: "/qa" } } });
    expect(client.navigate).toHaveBeenCalledWith("/qa");
    expect(client.focus).toHaveBeenCalledOnce();
    expect(worker.clients.openWindow).not.toHaveBeenCalled();
  });
});
