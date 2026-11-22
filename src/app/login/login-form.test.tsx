import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const login = vi.hoisted(() => vi.fn());
vi.mock("@/app/actions/auth", () => ({ loginAction: login }));
import { LoginForm } from "./login-form";

describe("LoginForm", () => {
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
  it("announces Keep me signed in as one named checkbox", () => {
    render(<LoginForm />);
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes).toHaveLength(1);
    expect(screen.getByRole("checkbox", { name: /Keep me signed in/ })).toBeInTheDocument();
  });
});
