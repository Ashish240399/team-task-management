import { describe, it, expect } from "vitest";
import { remainderAfterFirstSubtask } from "./subtasks";

describe("remainderAfterFirstSubtask (BUG-02)", () => {
  it("keeps the unallocated part of the task's estimate", () => {
    expect(remainderAfterFirstSubtask(300, 10)).toBe(290);
    expect(remainderAfterFirstSubtask(3.5, 1.25)).toBe(2.25);
  });
  it("is zero when the subtask covers or exceeds the estimate", () => {
    expect(remainderAfterFirstSubtask(10, 10)).toBe(0);
    expect(remainderAfterFirstSubtask(5, 8)).toBe(0);
    expect(remainderAfterFirstSubtask(0, 2)).toBe(0);
  });
});
