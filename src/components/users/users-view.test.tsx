import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const a = vi.hoisted(() => ({ setActive: vi.fn(), reveal: vi.fn(), forceLogout: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/app/actions/users", () => ({
  createUserAction: vi.fn(), generatePasswordAction: vi.fn(), resetPasswordAction: vi.fn(), unlockAction: vi.fn(), updateUserAction: vi.fn(),
  forceLogoutAction: a.forceLogout, revealPasswordAction: a.reveal, setActiveAction: a.setActive,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));

import { UsersView } from "./users-view";

const user = { id: "u1", name: "test user2", username: "testuser2", roles: ["member"], isActive: true, capacityHoursPerDay: 8, lockedUntil: null, createdAt: "2026-11-21T00:00:00Z", locked: false, remainingHours: 0, projects: [] };
const admin = { ...user, id: "a1", name: "Team Lead", username: "admin", roles: ["admin"] };

beforeEach(() => vi.clearAllMocks());

describe("Team & logins", () => {
  it("offers an exclusive Product Manager role when creating an account", async () => {
    render(<UsersView users={[admin, user]} me="a1" />);
    await userEvent.click(screen.getByRole("button", { name: "Add person" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "Product Manager (read-only)" }));
    expect(screen.getByRole("checkbox", { name: "Product Manager (read-only)" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Developer / member" })).not.toBeChecked();
    await userEvent.click(screen.getByRole("checkbox", { name: "QA tester" }));
    expect(screen.getByRole("checkbox", { name: "Product Manager (read-only)" })).not.toBeChecked();
  });
  it("shows team details without account mutations or password controls in read-only mode", () => {
    render(<UsersView users={[admin, user]} me="pm" readOnly />);
    expect(screen.getByRole("link", { name: "test user2" })).toHaveAttribute("href", "/users/u1");
    expect(screen.getByText("testuser2")).toBeInTheDocument();
    for (const name of ["Add person", "Copy username", "Reveal password", "Copy password", "Change password", "Actions for test user2"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
  });
  it("exposes Change password only on the signed-in admin's own card", () => {
    const view = render(<UsersView users={[admin]} me="a1" />);
    expect(screen.getByRole("button", { name: "Change password" })).toBeInTheDocument();
    view.unmount();
    render(<UsersView users={[admin, user]} me="another-admin" />);
    expect(screen.queryByRole("button", { name: "Change password" })).not.toBeInTheDocument();
  });
  it("BUG-09 asks before deactivating, and does nothing on Cancel", async () => {
    a.setActive.mockResolvedValue({ ok: true });
    render(<UsersView users={[user]} me="a1" />);
    await userEvent.click(screen.getByRole("button", { name: "Actions for test user2" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Deactivate/ }));
    expect(await screen.findByText("Deactivate test user2?")).toBeInTheDocument();
    expect(a.setActive).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(a.setActive).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Actions for test user2" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Deactivate/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Deactivate" }));
    expect(a.setActive).toHaveBeenCalledWith("u1", false);
  });

  it("BUG-32 the admin's name isn't a dead link", () => {
    render(<UsersView users={[admin]} me="a1" />);
    expect(screen.queryByRole("link", { name: "Team Lead" })).toBeNull();
    expect(screen.getByText("Team Lead")).toBeInTheDocument();
  });

  it("BUG-49 a revealed password hides again after 30 s", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    a.reveal.mockResolvedValue({ ok: true, data: "s3cret-pass" });
    render(<UsersView users={[user]} me="a1" />);
    await userEvent.click(screen.getByRole("button", { name: "Reveal password" }));
    expect(await screen.findByText("s3cret-pass")).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(30_000); });
    expect(screen.queryByText("s3cret-pass")).toBeNull();
    vi.useRealTimers();
  });
});
