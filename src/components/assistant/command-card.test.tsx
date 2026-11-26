import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CommandPreview } from "@/lib/assistant/command-contracts";

const m = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "dGVzdA";
  return { savePush: vi.fn(), deletePush: vi.fn(), copy: vi.fn(), fetch: vi.fn(), createUrl: vi.fn(), revokeUrl: vi.fn(), generatePassword: vi.fn() };
});
vi.mock("@/app/actions/admin", () => ({ savePushSubscriptionAction: m.savePush, deletePushSubscriptionAction: m.deletePush }));
vi.mock("@/app/actions/users", () => ({ generatePasswordAction: m.generatePassword }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { CommandCard, SensitiveResult } from "./command-card";

const preview = (patch: Partial<CommandPreview> = {}): CommandPreview => ({
  id: "b8d76ea3-27d0-4ed8-9a32-8dad58a8ef70", operation: "setActiveAction", title: "Change teammate",
  revision: 1, status: "ready", fields: { isActive: false, hours: 0, memberIds: [] },
  missing: [], display: [{ label: "Active", value: "false" }, { label: "Hours", value: "0" }, { label: "Members", value: "None" }],
  secretFields: [], secureInputs: [], expiresAt: "2030-01-01T00:00:00.000Z", ...patch,
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", m.fetch);
  vi.stubGlobal("URL", { createObjectURL: m.createUrl, revokeObjectURL: m.revokeUrl });
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: m.copy.mockResolvedValue(undefined) } });
  m.createUrl.mockReturnValue("blob:private-backup");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("command confirmation", () => {
  it("shows missing field questions without enabling confirmation", async () => {
    const decision = vi.fn();
    render(<CommandCard command={preview({ status: "needs_input", missing: [{ field: "name", message: "Name: enter a project name" }] })} onDecision={decision} />);
    expect(screen.getByText("Name: enter a project name")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /confirm/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(decision).toHaveBeenCalledExactlyOnceWith("cancel"));
  });

  it("shows the exact false, zero and empty collection preview before confirming", async () => {
    const decision = vi.fn();
    render(<CommandCard command={preview()} onDecision={decision} />);
    expect(screen.getByText("false")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await waitFor(() => expect(decision).toHaveBeenCalledExactlyOnceWith("confirm"));
  });

  it("keeps secret inputs masked and clears them before dedicated confirmation", async () => {
    const decision = vi.fn();
    const command = preview({ operation: "resetPasswordAction", secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] });
    const { container } = render(<CommandCard command={command} onDecision={decision} />);
    const password = screen.getByLabelText("Password");
    expect(password).toHaveAttribute("type", "password");
    expect(password).toBeRequired();
    fireEvent.change(password, { target: { value: "fake-password-123" } });
    expect(container.textContent).not.toContain("fake-password-123");
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await waitFor(() => expect(decision).toHaveBeenCalledExactlyOnceWith("confirm", { password: "fake-password-123" }));
    expect(password).toHaveValue("");
  });

  it("does not submit when a required secure field is empty and never sends secrets on cancel", async () => {
    const decision = vi.fn();
    render(<CommandCard command={preview({ secretFields: ["currentPassword", "newPassword"], secureInputs: [{ name: "currentPassword", label: "Current password", required: true }, { name: "newPassword", label: "New password", required: false }] })} onDecision={decision} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    expect(decision).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "fake-current" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(decision).toHaveBeenCalledExactlyOnceWith("cancel"));
    expect(screen.getByLabelText("Current password")).toHaveValue("");
  });

  it("drops secret input state when the preview revision changes", () => {
    const command = preview({ secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] });
    const { rerender } = render(<CommandCard command={command} onDecision={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fake-password-123" } });
    rerender(<CommandCard command={{ ...command, revision: 2 }} onDecision={vi.fn()} />);
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("excludes secret fields from ordinary preview text", () => {
    const { container } = render(<CommandCard command={preview({ secretFields: ["password"], fields: { password: "fake-private" }, display: [{ label: "Password", value: "fake-private" }] })} onDecision={vi.fn()} />);
    expect(container.textContent).not.toContain("fake-private");
  });

  it("omits blank optional preview rows while preserving meaningful false and zero values", () => {
    render(<CommandCard command={preview({ display: [...preview().display, { label: "Description", value: "  " }, { label: "Email", value: "" }] })} onDecision={vi.fn()} />);
    expect(screen.queryByText("Description")).not.toBeInTheDocument();
    expect(screen.queryByText("Email")).not.toBeInTheDocument();
    expect(screen.getByText("false")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("None")).toBeInTheDocument();
  });

  it("generates a masked password in the secure input and submits it only on confirmation", async () => {
    m.generatePassword.mockResolvedValueOnce({ ok: true, data: "generated-private-123" });
    const decision = vi.fn();
    const { container } = render(<CommandCard command={preview({ secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] })} onDecision={decision} />);
    expect(screen.getByText(/enter.*password.*card.*confirm action/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate password" }));
    await waitFor(() => expect(screen.getByLabelText("Password")).toHaveValue("generated-private-123"));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    expect(container.textContent).not.toContain("generated-private-123");
    expect(decision).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    await waitFor(() => expect(decision).toHaveBeenCalledExactlyOnceWith("confirm", { password: "generated-private-123" }));
    expect(screen.getByLabelText("Password")).toHaveValue("");
  });

  it("generates only a new password and blocks confirmation while generation is pending", async () => {
    let finish!: (value: { ok: true; data: string }) => void;
    m.generatePassword.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const decision = vi.fn();
    render(<CommandCard command={preview({ secretFields: ["currentPassword", "newPassword"], secureInputs: [{ name: "currentPassword", label: "Current password", required: true }, { name: "newPassword", label: "New password", required: false }] })} onDecision={decision} />);
    fireEvent.change(screen.getByLabelText("Current password"), { target: { value: "current-private" } });
    expect(screen.getAllByRole("button", { name: /generate/i })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Generate new password" }));
    expect(screen.getByRole("button", { name: "Confirm action" })).toBeDisabled();
    await act(async () => finish({ ok: true, data: "new-private" }));
    expect(screen.getByLabelText("Current password")).toHaveValue("current-private");
    expect(screen.getByLabelText("New password")).toHaveValue("new-private");
    expect(decision).not.toHaveBeenCalled();
  });

  it("discards a generated password if the command revision changes before generation finishes", async () => {
    let finish!: (value: { ok: true; data: string }) => void;
    m.generatePassword.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const command = preview({ secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] });
    const { rerender } = render(<CommandCard command={command} onDecision={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate password" }));
    rerender(<CommandCard command={{ ...command, revision: 2 }} onDecision={vi.fn()} />);
    await act(async () => finish({ ok: true, data: "old-revision-private" }));
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Confirm action" })).toBeDisabled();
  });

  it.each(["rejected", "failed"])("keeps generation %s errors generic and allows retry without submitting", async failure => {
    if (failure === "rejected") m.generatePassword.mockRejectedValueOnce(new Error("private-error"));
    else m.generatePassword.mockResolvedValueOnce({ ok: false, error: "private-error" });
    const decision = vi.fn();
    render(<CommandCard command={preview({ secretFields: ["password"], secureInputs: [{ name: "password", label: "Password", required: true }] })} onDecision={decision} />);
    fireEvent.click(screen.getByRole("button", { name: "Generate password" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/could not.*generate|could not be generated/i);
    expect(alert).not.toHaveTextContent("private-error");
    expect(screen.getByLabelText("Password")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Generate password" })).toBeEnabled();
    expect(decision).not.toHaveBeenCalled();
  });

  it("blocks double submissions while the parent decision is pending", async () => {
    let finish!: () => void;
    const decision = vi.fn(() => new Promise<void>(resolve => { finish = resolve; }));
    render(<CommandCard command={preview()} onDecision={decision} />);
    const button = screen.getByRole("button", { name: "Confirm action" });
    fireEvent.click(button); fireEvent.click(button);
    expect(decision).toHaveBeenCalledTimes(1);
    expect(button).toBeDisabled();
    await act(async () => finish());
  });

  it("uses a generic local error if a decision rejects, without printing secret-bearing errors", async () => {
    render(<CommandCard command={preview()} onDecision={async () => { throw new Error("fake-private"); }} />);
    fireEvent.click(screen.getByRole("button", { name: "Confirm action" }));
    expect(await screen.findByRole("alert")).not.toHaveTextContent("fake-private");
  });

  it.each(["running", "succeeded", "failed", "cancelled", "stale", "unknown"] as const)("renders %s without a replay button", status => {
    render(<CommandCard command={preview({ status, result: { text: "Server-owned outcome" } })} onDecision={vi.fn()} />);
    expect(screen.getByText("Server-owned outcome")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm action" })).not.toBeInTheDocument();
  });

  it("validates result links before making them clickable", () => {
    const { rerender } = render(<CommandCard command={preview({ status: "succeeded", result: { text: "Done", href: "/users/123" } })} onDecision={vi.fn()} />);
    expect(screen.getByRole("link", { name: "Open result" })).toHaveAttribute("href", "/users/123");
    rerender(<CommandCard command={preview({ status: "succeeded", result: { text: "Done", href: "//evil.test" } })} onDecision={vi.fn()} />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

describe("browser controls", () => {
  it.each([
    ["savePushSubscriptionAction", true], ["deletePushSubscriptionAction", false],
  ])("binds %s approval to its exact push state", async (operation, enabled) => {
    const subscription = { endpoint: "https://fake.test", unsubscribe: vi.fn(), toJSON: vi.fn() };
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => enabled ? subscription : null } }) } });
    vi.stubGlobal("PushManager", class {});
    render(<CommandCard command={preview({ operation, browser: "push", status: "awaiting_browser" })} onDecision={vi.fn()} />);
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeDisabled());
    expect(toggle).toHaveAttribute("aria-checked", String(enabled));
    fireEvent.click(toggle);
    expect(m.savePush).not.toHaveBeenCalled(); expect(m.deletePush).not.toHaveBeenCalled();
  });

  it("downloads approved CSV through its fixed authorized endpoint and safe filename", async () => {
    const blob = new Blob(["fake,report"], { type: "text/csv" });
    m.fetch.mockResolvedValue({ ok: true, blob: async () => blob, headers: new Headers({ "content-disposition": 'attachment; filename="team-timesheet.csv"' }) });
    let filename = "";
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
    const conversationId = "64b7f0c2a1b2c3d4e5f60718";
    const command = preview({ browser: "csv", operation: "timesheet", status: "awaiting_browser" });
    render(<CommandCard command={command} conversationId={conversationId} onDecision={vi.fn()} />);
    expect(screen.queryByText("CSV report downloaded.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download CSV report" }));
    expect(await screen.findByText("CSV report downloaded.")).toBeInTheDocument();
    expect(m.fetch).toHaveBeenCalledExactlyOnceWith(`/api/admin-assistant/report?conversationId=${conversationId}&commandId=b8d76ea3-27d0-4ed8-9a32-8dad58a8ef70`, { cache: "no-store", credentials: "same-origin" });
    expect(filename).toBe("team-timesheet.csv");
    expect(m.createUrl).toHaveBeenCalledExactlyOnceWith(blob);
    expect(screen.queryByText("fake,report")).not.toBeInTheDocument();
    download.mockRestore();
  });

  it("rejects unsafe CSV filenames and does not fetch without conversation ownership context", async () => {
    m.fetch.mockResolvedValue({ ok: true, blob: async () => new Blob(), headers: new Headers({ "content-disposition": 'attachment; filename="../../unsafe.csv"' }) });
    let filename = "";
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { filename = this.download; });
    const command = preview({ browser: "csv", status: "awaiting_browser" });
    const { rerender } = render(<CommandCard command={command} onDecision={vi.fn()} />);
    expect(screen.getByRole("button", { name: "Download CSV report" })).toBeDisabled();
    expect(m.fetch).not.toHaveBeenCalled();
    rerender(<CommandCard command={command} conversationId="64b7f0c2a1b2c3d4e5f60718" onDecision={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Download CSV report" }));
    await screen.findByText("CSV report downloaded.");
    expect(filename).toBe("report.csv");
    download.mockRestore();
  });

  it("does not report CSV success or expose endpoint errors after a failed download", async () => {
    m.fetch.mockResolvedValue({ ok: false });
    render(<CommandCard command={preview({ browser: "csv", status: "awaiting_browser" })} conversationId="64b7f0c2a1b2c3d4e5f60718" onDecision={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Download CSV report" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The CSV report could not be downloaded.");
    expect(m.createUrl).not.toHaveBeenCalled();
  });

  it("requires approval before allowing a backup download", () => {
    render(<CommandCard command={preview({ browser: "export", operation: "exportData" })} onDecision={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Download backup" })).not.toBeInTheDocument();
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it("downloads backup bytes locally and reports success only after the authenticated endpoint succeeds", async () => {
    const blob = new Blob(["fake-backup"], { type: "application/json" });
    m.fetch.mockResolvedValue({ ok: true, blob: async () => blob });
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    render(<CommandCard command={preview({ browser: "export", operation: "exportData", status: "awaiting_browser", result: { text: "Export completed." } })} onDecision={vi.fn()} />);
    expect(screen.getByText("Ready for browser action")).toBeInTheDocument();
    expect(screen.queryByText("Export completed.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Download backup" }));
    expect(await screen.findByText("Backup downloaded.")).toBeInTheDocument();
    expect(m.fetch).toHaveBeenCalledExactlyOnceWith("/api/export", { cache: "no-store", credentials: "same-origin" });
    expect(m.createUrl).toHaveBeenCalledExactlyOnceWith(blob);
    expect(download).toHaveBeenCalledTimes(1);
    expect(m.revokeUrl).toHaveBeenCalledExactlyOnceWith("blob:private-backup");
    expect(screen.queryByText("fake-backup")).not.toBeInTheDocument();
    download.mockRestore();
  });

  it("does not claim a failed download succeeded or display returned content", async () => {
    m.fetch.mockResolvedValue({ ok: false, blob: vi.fn() });
    render(<CommandCard command={preview({ browser: "export", status: "awaiting_browser" })} onDecision={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Download backup" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The backup could not be downloaded.");
    expect(m.createUrl).not.toHaveBeenCalled();
    expect(screen.queryByText("Backup downloaded.")).not.toBeInTheDocument();
  });

  it("embeds the existing push control and never labels approval as browser completion", async () => {
    const subscribe = vi.fn(async () => ({ toJSON: () => ({ endpoint: "https://fake.test", keys: { p256dh: "fake", auth: "fake" } }) }));
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => null, subscribe } }) } });
    vi.stubGlobal("PushManager", class {});
    vi.stubGlobal("Notification", { requestPermission: async () => "granted" });
    m.savePush.mockResolvedValue({ ok: true });
    render(<CommandCard command={preview({ browser: "push", operation: "savePushSubscriptionAction", status: "awaiting_browser", result: { text: "Push completed." } })} onDecision={vi.fn()} />);
    expect(screen.getByText("Ready for browser action")).toBeInTheDocument();
    expect(screen.queryByText("Push completed.")).not.toBeInTheDocument();
    const toggle = await screen.findByRole("switch");
    await waitFor(() => expect(toggle).toBeEnabled());
    fireEvent.click(toggle);
    await waitFor(() => expect(m.savePush).toHaveBeenCalledExactlyOnceWith({ endpoint: "https://fake.test", keys: { p256dh: "fake", auth: "fake" } }));
    expect(screen.getByRole("switch")).toBeChecked();
  });
});

describe("ephemeral sensitive results", () => {
  it("starts masked and reveals or copies only through explicit controls", async () => {
    render(<SensitiveResult value="fake-sensitive-result" onClose={vi.fn()} />);
    expect(screen.queryByText("fake-sensitive-result")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reveal password" }));
    expect(screen.getByText("fake-sensitive-result")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Copy password" }));
    await waitFor(() => expect(m.copy).toHaveBeenCalledExactlyOnceWith("fake-sensitive-result"));
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.queryByText("fake-sensitive-result")).not.toBeInTheDocument();
  });

  it("clears the result after 30 seconds even when a parent does not rerender", async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    render(<SensitiveResult value="fake-sensitive-result" onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Reveal password" }));
    await act(async () => vi.advanceTimersByTime(30_000));
    expect(screen.queryByText("fake-sensitive-result")).not.toBeInTheDocument();
    expect(close).toHaveBeenCalledExactlyOnceWith();
  });

  it("cancels its timer on unmount and lets the user clear early", () => {
    vi.useFakeTimers();
    const close = vi.fn();
    const { unmount } = render(<SensitiveResult value="fake-sensitive-result" onClose={close} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear password" }));
    expect(screen.queryByRole("button", { name: "Reveal password" })).not.toBeInTheDocument();
    expect(close).toHaveBeenCalledTimes(1);
    unmount();
    act(() => vi.advanceTimersByTime(30_000));
    expect(close).toHaveBeenCalledTimes(1);
  });
});

it("hosts the XLSX upload control inside a reviewed Assistant command", () => {
  render(<CommandCard command={preview({ operation: "importTasksFromXlsx", title: "Import tasks from XLSX", status: "awaiting_browser", browser: "xlsx", fields: { projectId: "aaaaaaaaaaaaaaaaaaaaaaaa" } })} conversationId="bbbbbbbbbbbbbbbbbbbbbbbb" onDecision={vi.fn()} />);
  expect(screen.getByLabelText("Task workbook (.xlsx)")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Download backup" })).not.toBeInTheDocument();
});
