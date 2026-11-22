import { describe, it, expect, vi } from "vitest";
import { guardDiscard } from "./discard";

describe("guardDiscard (BUG-15)", () => {
  it("asks before closing a form with input, and stays open on No", () => {
    const close = vi.fn();
    guardDiscard(true, close, () => false)(false);
    expect(close).not.toHaveBeenCalled();
    guardDiscard(true, close, () => true)(false);
    expect(close).toHaveBeenCalledWith(false);
  });
  it("closes an empty form without asking", () => {
    const close = vi.fn();
    const ask = vi.fn();
    guardDiscard(false, close, ask)(false);
    expect(ask).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(false);
  });
});
