import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const login = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/auth", () => ({ loginAction: login }));
import { LoginForm } from "./login-form";

describe("LoginForm", () => {
  it("offers the theme selector before sign-in", () => {
    render(<LoginForm />);
    expect(screen.getByRole("button", { name: "Change theme" })).toBeInTheDocument();
  });
  it("BUG-35 Sign in is enabled and says what's missing", async () => {
    render(<LoginForm />);
    const btn = screen.getByRole("button", { name: "Sign in" });
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(screen.getByText("Enter your username and password.")).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it("BUG-60 passes the original destination to sign-in", async () => {
    login.mockResolvedValue(undefined);
    render(<LoginForm next="/approvals" />);
    await userEvent.type(screen.getByLabelText("Username"), "testuser2");
    await userEvent.type(screen.getByLabelText("Password"), "pw-123456");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(login).toHaveBeenCalledWith(expect.objectContaining({ username: "testuser2", next: "/approvals" }));
  });
});

describe("LoginForm accessibility (BUG-34)", () => {
  it("explains the daily expiry without an obsolete duration choice", () => {
    render(<LoginForm />);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.getByText(/7:00 AM IST/)).toBeInTheDocument();
  });
});
