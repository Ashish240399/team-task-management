import { expect, it, vi } from "vitest";
import { redirectToLogin } from "./session-navigation";
it("preserves the current destination when authentication ends", () => {
  const replace = vi.fn();
  redirectToLogin({ location: { href: "https://teamtrack.example/projects?status=active#main", replace } });
  const url = new URL(replace.mock.calls[0][0]);
  expect(url.pathname).toBe("/login");
  expect(url.searchParams.get("next")).toBe("/projects?status=active#main");
});
it("does not redirect the login page back to itself", () => {
  const replace = vi.fn();
  redirectToLogin({ location: { href: "https://teamtrack.example/login?next=%2Fprojects", replace } });
  expect(replace).not.toHaveBeenCalled();
});
