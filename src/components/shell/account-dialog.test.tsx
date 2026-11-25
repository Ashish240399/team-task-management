import { beforeEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
const m = vi.hoisted(() => ({ save: vi.fn(), close: vi.fn(), refresh: vi.fn(), success: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: { success: m.success, error: vi.fn() } }));
vi.mock("@/app/actions/users", () => ({ changeOwnCredentialsAction: m.save }));
vi.mock("@/components/work/work-provider", () => ({ ResponsiveDialog: ({ title, children }: { title: string; children: React.ReactNode }) => <div role="dialog" aria-label={title}>{children}</div> }));
import { AccountDialog } from "./account-dialog";
beforeEach(() => { vi.clearAllMocks(); m.save.mockResolvedValue({ ok: true }); });
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });

it("offers a password-only form with masked fields and no username change", () => {
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  expect(screen.getByRole("dialog", { name: "Change password" })).toBeInTheDocument();
  expect(screen.queryByLabelText("Username")).not.toBeInTheDocument();
  for (const label of ["Current password", "New password", "Confirm new password"]) expect(screen.getByLabelText(label, { exact: true })).toHaveAttribute("type", "password");
});
it.each([
  ["", "long-new-password", "long-new-password", /Enter your current password/],
  ["existing", "short", "short", /at least 8/],
  ["existing", "long-new-password", "another-password", /do not match/],
])("blocks invalid password input before submitting", async (current, next, confirmation, error) => {
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  fill("Current password", current); fill("New password", next); fill("Confirm new password", confirmation);
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(screen.getByRole("alert")).toHaveTextContent(error); expect(m.save).not.toHaveBeenCalled();
});
it("keeps server validation errors visible without closing the dialog", async () => {
  m.save.mockResolvedValue({ ok: false, error: "Your current password is wrong." });
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  fill("Current password", "incorrect"); fill("New password", "long-new-password"); fill("Confirm new password", "long-new-password");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Your current password is wrong."); expect(m.close).not.toHaveBeenCalled();
});
it("shows a retry message if the network fails without exposing the exception", async () => {
  m.save.mockRejectedValue(new Error("private transport details"));
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  fill("Current password", "existing-password"); fill("New password", "long-new-password"); fill("Confirm new password", "long-new-password");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't save your login details. Please try again.");
  expect(screen.queryByText(/private transport/)).not.toBeInTheDocument(); expect(m.close).not.toHaveBeenCalled();
});
it("saves a confirmed new password and refreshes account details on success", async () => {
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  fill("Current password", "existing-password"); fill("New password", "long-new-password"); fill("Confirm new password", "long-new-password");
  await userEvent.click(screen.getByRole("button", { name: "Change password" }));
  await waitFor(() => expect(m.close).toHaveBeenCalledOnce());
  expect(m.save).toHaveBeenCalledExactlyOnceWith({ username: "admin", currentPassword: "existing-password", newPassword: "long-new-password" });
  expect(m.refresh).toHaveBeenCalledOnce(); expect(m.success).toHaveBeenCalledWith("Password changed");
});
it("can still save only a username through My login", async () => {
  render(<AccountDialog username="admin" onClose={m.close} />);
  fill("Username", "team.lead"); fill("Current password", "existing-password");
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(m.save).toHaveBeenCalledWith({ username: "team.lead", currentPassword: "existing-password", newPassword: undefined });
});
it("blocks duplicate submissions and editing while a save is pending", async () => {
  let finish!: (value: { ok: true }) => void;
  m.save.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  render(<AccountDialog username="admin" mode="password" onClose={m.close} />);
  fill("Current password", "existing-password"); fill("New password", "long-new-password"); fill("Confirm new password", "long-new-password");
  const button = screen.getByRole("button", { name: "Change password" });
  await userEvent.click(button);
  expect(button).toBeDisabled(); expect(screen.getByLabelText("New password", { exact: true })).toBeDisabled();
  await userEvent.click(button); expect(m.save).toHaveBeenCalledOnce();
  finish({ ok: true }); await waitFor(() => expect(m.close).toHaveBeenCalledOnce());
});
