import { beforeEach, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ThemeProvider } from "./theme-provider";
import { ThemeSelector } from "./theme-selector";

beforeEach(() => {
  localStorage.clear();
  document.documentElement.className = "";
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() })));
});

it("offers checked Light, Dark and System choices and applies explicit overrides", async () => {
  render(<ThemeProvider><ThemeSelector /></ThemeProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Change theme" }));
  expect(screen.getByRole("menuitemradio", { name: "System" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
  await waitFor(() => expect(document.documentElement).toHaveClass("light"));
  expect(localStorage.getItem("theme")).toBe("light");
  await userEvent.click(screen.getByRole("button", { name: "Change theme" }));
  expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  await userEvent.click(screen.getByRole("menuitemradio", { name: "Dark" }));
  await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
  expect(localStorage.getItem("theme")).toBe("dark");
  await userEvent.click(screen.getByRole("button", { name: "Change theme" }));
  await userEvent.click(screen.getByRole("menuitemradio", { name: "System" }));
  expect(localStorage.getItem("theme")).toBe("system");
  expect(document.documentElement).toHaveClass("dark");
});

it("restores a saved light preference across remount despite a dark system preference", async () => {
  localStorage.setItem("theme", "light");
  const view = render(<ThemeProvider><ThemeSelector /></ThemeProvider>);
  await waitFor(() => expect(document.documentElement).toHaveClass("light"));
  view.unmount();
  render(<ThemeProvider><ThemeSelector /></ThemeProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Change theme" }));
  expect(screen.getByRole("menuitemradio", { name: "Light" })).toHaveAttribute("aria-checked", "true");
  expect(document.documentElement).toHaveClass("light");
});
