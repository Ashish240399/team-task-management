import { describe, it, expect } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useBusy } from "./use-busy";

const deferred = () => {
  let resolve!: (v: string) => void;
  const promise = new Promise<string>((r) => (resolve = r));
  return { promise, resolve };
};

describe("useBusy", () => {
  it("marks only the running key as busy, then clears it", async () => {
    const { result } = renderHook(() => useBusy());
    const d = deferred();
    let out: Promise<string | undefined>;
    act(() => {
      out = result.current.run("start:1", () => d.promise);
    });
    expect(result.current.isBusy("start:1")).toBe(true);
    expect(result.current.isBusy("start:2")).toBe(false);
    expect(result.current.busy).toBe(true);
    await act(async () => {
      d.resolve("ok");
      expect(await out).toBe("ok");
    });
    expect(result.current.isBusy("start:1")).toBe(false);
    expect(result.current.busy).toBe(false);
  });

  it("ignores a second run while one is in flight (no double submits)", async () => {
    const { result } = renderHook(() => useBusy());
    const d = deferred();
    let calls = 0;
    act(() => {
      result.current.run("a", () => { calls++; return d.promise; });
      result.current.run("a", () => { calls++; return d.promise; });
    });
    expect(calls).toBe(1);
    await act(async () => d.resolve("x"));
    await waitFor(() => expect(result.current.busy).toBe(false));
  });

  it("clears busy even when the action throws", async () => {
    const { result } = renderHook(() => useBusy());
    await act(async () => {
      await result.current.run("x", async () => { throw new Error("boom"); }).catch(() => {});
    });
    expect(result.current.busy).toBe(false);
  });
});
