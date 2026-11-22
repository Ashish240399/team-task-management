import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./clipboard";

const setClipboard = (v: unknown) => Object.defineProperty(navigator, "clipboard", { value: v, configurable: true });

describe("copyText (BUG-45)", () => {
  afterEach(() => setClipboard(undefined));
  it("reports success only when the write succeeds", async () => {
    setClipboard({ writeText: vi.fn().mockResolvedValue(undefined) });
    expect(await copyText("x")).toBe(true);
  });
  it("reports failure when the browser blocks the write", async () => {
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("NotAllowedError")) });
    expect(await copyText("x")).toBe(false);
  });
  it("reports failure when there is no clipboard API", async () => {
    setClipboard(undefined);
    expect(await copyText("x")).toBe(false);
  });
});
