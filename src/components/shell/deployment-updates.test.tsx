import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Dialog as DialogPrimitive } from "radix-ui";

const navigation = vi.hoisted(() => ({ refresh: vi.fn(), login: vi.fn(), pathname: "/projects" }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@/lib/session-navigation", () => ({ redirectToLogin: navigation.login }));
vi.mock("@/lib/build-version", () => ({ APP_VERSION: "build-a" }));
vi.mock("@/lib/deployment-refresh", async original => ({ ...await original<typeof import("@/lib/deployment-refresh")>(), refreshDeployment: navigation.refresh }));
import { DeploymentUpdates } from "./deployment-updates";

let network: ReturnType<typeof vi.fn>;
const response = (version: unknown) => Response.json({ version });
beforeEach(() => {
  vi.stubEnv("NODE_ENV", "production");
  vi.clearAllMocks();
  navigation.pathname = "/projects";
  window.history.replaceState(null, "", "/projects?status=active#sprints");
  sessionStorage.clear();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  network = vi.fn().mockImplementation(async () => response("build-a"));
  vi.stubGlobal("fetch", network);
  navigation.refresh.mockResolvedValue(undefined);
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
async function initialCheck() {
  render(<DeploymentUpdates />);
  await act(async () => {});
  expect(network).toHaveBeenCalledTimes(1);
}

it("keeps current users in place and requests an uncached authenticated version", async () => {
  await initialCheck();
  expect(network).toHaveBeenCalledWith("/api/app-version", expect.objectContaining({ cache: "no-store", credentials: "same-origin", signal: expect.any(AbortSignal) }));
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(navigation.refresh).not.toHaveBeenCalled();
});
it("leaves login accessible without making authenticated requests", () => {
  navigation.pathname = "/login";
  render(<DeploymentUpdates />);
  expect(network).not.toHaveBeenCalled();
});
it("sends an expired API session to login without showing an update popup", async () => {
  network.mockResolvedValue(new Response(null, { status: 401 }));
  await initialCheck();
  expect(navigation.login).toHaveBeenCalled();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
});
it("signs out at the reported cutoff even while idle and hidden", async () => {
  vi.useFakeTimers();
  network.mockImplementation(async () => Response.json({ version: "build-a", sessionExpiresAt: Date.now() + 10_000, serverNow: Date.now() }));
  await initialCheck();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
  expect(navigation.login).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(navigation.login).toHaveBeenCalledTimes(1);
});
it.each([-3_600_000, 3_600_000])("uses the server's cutoff delay when the device clock differs by %sms", async skew => {
  vi.useFakeTimers();
  const serverNow = new Date("2026-11-26T01:29:50Z").getTime();
  vi.setSystemTime(serverNow + skew);
  network.mockImplementation(async () => Response.json({ version: "build-a", sessionExpiresAt: new Date("2026-11-26T01:30:00Z").getTime(), serverNow }));
  await initialCheck();
  expect(navigation.login).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(9999); });
  expect(navigation.login).not.toHaveBeenCalled();
  await act(async () => { await vi.advanceTimersByTimeAsync(1); });
  expect(navigation.login).toHaveBeenCalledTimes(1);
});
it("automatically refreshes a stale initial load once", async () => {
  network.mockResolvedValue(response("build-b"));
  await initialCheck();
  await waitFor(() => expect(navigation.refresh).toHaveBeenCalledWith("build-b"));
});
it("shows the mandatory prompt instead of looping if a cache-busted initial load is still stale", async () => {
  window.history.replaceState(null, "", "/projects?_tt_build=build-b");
  network.mockResolvedValue(response("build-b"));
  await initialCheck();
  expect(await screen.findByRole("alertdialog", { name: "A new version is available" })).toBeInTheDocument();
  expect(navigation.refresh).not.toHaveBeenCalled();
});
it("prompts rather than discarding edits made while the first check is pending", async () => {
  let resolve!: (value: Response) => void;
  network.mockReturnValue(new Promise<Response>(done => { resolve = done; }));
  render(<DeploymentUpdates />);
  fireEvent.input(document);
  await act(async () => { resolve(response("build-b")); });
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  expect(navigation.refresh).not.toHaveBeenCalled();
});
it.each(["focus", "online", "pageshow", "visibilitychange"])("detects a deployment on %s after the initial check", async event => {
  await initialCheck();
  network.mockResolvedValue(response("build-b"));
  fireEvent(event === "visibilitychange" ? document : window, new Event(event));
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  expect(navigation.refresh).not.toHaveBeenCalled();
});
it("continues checking every 30 seconds even when the user already has the latest build", async () => {
  vi.useFakeTimers();
  await initialCheck();
  // An unchanged version is checked again, then a later deployment is detected.
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(network).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  network.mockResolvedValue(response("build-b"));
  await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
});
it("does not poll hidden tabs and checks immediately when they become visible", async () => {
  vi.useFakeTimers();
  await initialCheck();
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(network).toHaveBeenCalledTimes(1);
  network.mockResolvedValue(response("build-b"));
  visibility.mockReturnValue("visible");
  await act(async () => { fireEvent(document, new Event("visibilitychange")); });
  expect(screen.getByRole("alertdialog")).toBeInTheDocument();
});
it("cannot dismiss the popup with Escape, outside clicks or a close control", async () => {
  await initialCheck();
  network.mockResolvedValue(response("build-b"));
  fireEvent.focus(window);
  const dialog = await screen.findByRole("alertdialog");
  await userEvent.keyboard("{Escape}");
  fireEvent.pointerDown(document.body);
  fireEvent.click(document.body);
  expect(dialog).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /close|cancel|later/i })).not.toBeInTheDocument();
  expect(screen.getAllByRole("button")).toHaveLength(1);
  expect(dialog).toHaveTextContent(/unsaved/i);
  await userEvent.click(screen.getByRole("button", { name: "Refresh now" }));
  expect(navigation.refresh).toHaveBeenCalledWith("build-b");
  expect(dialog).toBeInTheDocument();
});
it("keeps Refresh now interactive and focused when a delayed application dialog opens afterward", async () => {
  const view = render(<><DeploymentUpdates /></>);
  await act(async () => {});
  network.mockResolvedValue(response("build-b"));
  fireEvent.focus(window);
  await screen.findByRole("alertdialog");
  view.rerender(<><DeploymentUpdates /><DialogPrimitive.Root open><DialogPrimitive.Portal>
    <DialogPrimitive.Overlay />
    <DialogPrimitive.Content><DialogPrimitive.Title>Delayed task form</DialogPrimitive.Title><DialogPrimitive.Description>Loaded from an earlier request</DialogPrimitive.Description><button>Save task</button></DialogPrimitive.Content>
  </DialogPrimitive.Portal></DialogPrimitive.Root></>);
  await waitFor(() => expect(getComputedStyle(screen.getByRole("alertdialog")).pointerEvents).toBe("auto"));
  await waitFor(() => expect(screen.getByRole("alertdialog")).toContainElement(document.activeElement as HTMLElement));
  await userEvent.click(screen.getByRole("button", { name: "Refresh now" }));
  expect(navigation.refresh).toHaveBeenCalledWith("build-b");
});
it.each([null, "", 42, "x".repeat(201)])("ignores malformed version %j", async version => {
  network.mockResolvedValue(response(version));
  await initialCheck();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  expect(navigation.refresh).not.toHaveBeenCalled();
});
it("ignores offline/error responses and retries on reconnect", async () => {
  network.mockRejectedValue(new Error("offline"));
  await initialCheck();
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  network.mockResolvedValue(new Response("offline", { status: 503 }));
  await act(async () => { fireEvent.online(window); });
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  network.mockResolvedValue(response("build-b"));
  fireEvent.online(window);
  expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
});
it("aborts pending requests and ignores late results after unmount", async () => {
  let resolve!: (value: Response) => void;
  network.mockReturnValue(new Promise<Response>(done => { resolve = done; }));
  const view = render(<DeploymentUpdates />);
  const signal = network.mock.calls[0][1].signal as AbortSignal;
  view.unmount();
  expect(signal.aborted).toBe(true);
  await act(async () => { resolve(response("build-b")); });
  expect(navigation.refresh).not.toHaveBeenCalled();
  fireEvent.focus(window);
  expect(network).toHaveBeenCalledTimes(1);
});
it("does not check deployments during local hot-reload development", () => {
  vi.stubEnv("NODE_ENV", "development");
  render(<DeploymentUpdates />);
  expect(network).not.toHaveBeenCalled();
});
