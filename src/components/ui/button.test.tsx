import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Play } from "lucide-react";
import { Button } from "./button";

describe("Button loading state", () => {
  it("shows a spinner, keeps the label, and blocks clicks while loading", async () => {
    const onClick = vi.fn();
    render(<Button loading onClick={onClick}><Play />Start</Button>);
    const b = screen.getByRole("button", { name: /start/i });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute("aria-busy", "true");
    expect(b.querySelector("[data-slot=spinner]")).not.toBeNull();
    await userEvent.click(b);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("replaces the leading icon with the spinner so the width doesn't jump", () => {
    render(<Button loading><Play data-testid="icon" />Start</Button>);
    expect(screen.queryByTestId("icon")).toBeNull();
  });

  it("icon-only buttons show just the spinner", () => {
    render(<Button loading aria-label="Reveal password"><Play data-testid="icon" /></Button>);
    const b = screen.getByRole("button", { name: "Reveal password" });
    expect(screen.queryByTestId("icon")).toBeNull();
    expect(b.querySelector("[data-slot=spinner]")).not.toBeNull();
  });

  it("behaves normally when not loading", () => {
    render(<Button><Play data-testid="icon" />Start</Button>);
    const b = screen.getByRole("button", { name: /start/i });
    expect(b).toBeEnabled();
    expect(b).not.toHaveAttribute("aria-busy");
    expect(screen.getByTestId("icon")).toBeInTheDocument();
  });
});
